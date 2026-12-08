""".NET diagnostic endpoints are reclaimed only after their owning identity is gone."""
import os
from pathlib import Path
import socket
import tempfile
import time
import unittest
from unittest.mock import patch

from test_pi_cleanup import cleanup

PID = 12345
KEY = 1700000000  # Tue Nov 14 22:13:20 UTC 2023
SOCKET = f'dotnet-diagnostic-{PID}-{KEY}-socket'
PIPES = tuple(f'clr-debug-pipe-{PID}-{KEY}-{end}' for end in ('in', 'out'))


class DotnetTmpTests(unittest.TestCase):
    def setUp(self):
        # A short root leaves room for the endpoint basename in sockaddr_un.sun_path.
        temp = tempfile.TemporaryDirectory(dir='/tmp')
        self.addCleanup(temp.cleanup)
        home = Path(temp.name).resolve()
        self.root = home / 'T'
        self.root.mkdir()
        self.clones = home / 'clones'
        self.clones.mkdir()
        logs = home / 'logs'
        self.enter(patch.dict(os.environ, HOME=str(home)))
        self.enter(patch.multiple(cleanup, TMP_ROOTS=(str(self.root),), TMP_CLONE_ROOTS=(),
                                  LOG_DIR=str(logs), LOG_FILE=str(logs / 'pi-cleanup.log')))
        self.enter(patch.object(cleanup.sys, 'platform', 'darwin'))
        self.kill = self.enter(patch.object(cleanup.os, 'kill', side_effect=ProcessLookupError))
        self.probe = self.enter(patch.object(cleanup, 'run', return_value=(1, '', '')))
        self.ctx = cleanup.Ctx(cleanup.parse_args(['--only', 'caches']))
        self.ctx.snap = None

    def enter(self, patcher):
        value = patcher.start()
        self.addCleanup(patcher.stop)
        return value

    def make(self, name=SOCKET, *, root=None, kind=None, age=3 * 3600):
        path = (self.root if root is None else root) / name
        kind = kind or ('socket' if name.endswith('-socket') else 'fifo')
        if kind == 'socket':
            with socket.socket(socket.AF_UNIX) as endpoint:
                endpoint.bind(str(path))
        elif kind == 'fifo':
            os.mkfifo(path)
        elif kind == 'file':
            path.touch()
        elif kind == 'symlink':
            path.symlink_to(self.root)
        elif kind == 'dir':
            path.mkdir()
        when = time.time() - age
        os.utime(path, (when, when), follow_symlinks=False)
        return path

    def plan(self):
        return {row['tmp_path']: row for row in cleanup.plan_tmp(self.ctx)}

    def row(self, path):
        return self.plan()[str(path)]

    def ps(self, second):
        return 0, f'{PID} Tue Nov 14 22:13:{second:02} 2023\n', ''

    def test_dead_pid_endpoints_removed_without_snapshot_or_subprocess(self):
        paths = [self.make(name) for name in (SOCKET, *PIPES)]
        with patch.object(cleanup, 'take_snapshot', side_effect=cleanup.SnapshotError):
            rows = list(self.plan().values())
            self.assertEqual(len(rows), len(paths))
            self.assertTrue(all(row['action'] == 'run' and row['size'] == 0 for row in rows))
            cleanup.apply_caches(self.ctx, {'items': rows})
        self.assertTrue(all(row['result'] == 'removed' for row in rows))
        self.assertTrue(all(not path.exists() for path in paths))
        self.probe.assert_not_called()

    def test_matching_start_time_blocks_even_with_small_clock_difference(self):
        path = self.make()
        self.kill.side_effect = None
        for second in (15, 20, 25):
            with self.subTest(second=second):
                self.probe.return_value = self.ps(second)
                row = self.row(path)
                self.assertEqual((row['action'], row['reason']), ('skip', 'owner alive'))

    def test_reused_pid_is_eligible_but_start_time_is_checked_again_on_apply(self):
        path = self.make()
        self.kill.side_effect = None
        for second, reason in ((20, 'owner alive'), (None, 'owner unknown'), (26, None)):
            with self.subTest(second=second):
                self.probe.side_effect = [self.ps(26), self.ps(second) if second is not None else (1, '', '')]
                row = self.row(path)
                self.assertEqual(row['action'], 'run')
                cleanup.apply_tmp(self.ctx, row)
                if reason:
                    self.assertEqual((row['action'], row['reason']), ('skip', reason))
                    self.assertTrue(path.exists())
                else:
                    self.assertEqual(row['result'], 'removed')
                    self.assertFalse(path.exists())

    def test_unknown_start_time_is_not_proof_even_if_process_is_inaccessible(self):
        path = self.make()
        for kill_error, ps_result in ((None, (0, f'{PID} invalid date\n', '')),
                                      (PermissionError, (1, '', 'permission denied')),
                                      (None, (0, self.ps(20)[1] * 2, ''))):
            with self.subTest(kill_error=kill_error, ps_result=ps_result):
                self.kill.side_effect = kill_error
                self.probe.return_value = ps_result
                row = self.row(path)
                self.assertEqual((row['action'], row['reason']), ('skip', 'owner unknown'))

    def test_ineligible_type_age_uid_retention_or_location(self):
        for file_type in ('file', 'symlink', 'dir', 'fifo'):
            with self.subTest(file_type=file_type):
                path = self.make(kind=file_type)
                self.assertEqual(self.row(path)['action'], 'skip')
                if file_type == 'dir':
                    path.rmdir()
                else:
                    path.unlink()
        young = self.make(age=3600)
        self.assertEqual(self.row(young)['reason'], 'younger than 2 hours')
        young.unlink()
        old = self.make()
        with patch.object(cleanup.os, 'getuid', return_value=os.getuid() + 1):
            self.assertEqual(self.row(old)['action'], 'skip')
        fake_retention = {str(self.root): 'retained', str(old): 'retained'}
        with patch.object(cleanup, 'retained_reason', side_effect=fake_retention.get):
            self.assertEqual(self.row(old)['action'], 'skip')
        old.unlink()
        clone = self.make(root=self.clones)
        with patch.object(cleanup, 'TMP_CLONE_ROOTS', (str(self.clones),)):
            self.assertEqual(self.row(clone)['action'], 'skip')
        nested_dir = self.root / 'nested'
        nested_dir.mkdir()
        nested = self.make(root=nested_dir)
        unrecognized = self.make(PIPES[0] + '.other')
        self.assertFalse({str(nested), str(unrecognized)} & self.plan().keys())
        self.kill.assert_not_called()

    def test_new_retention_prevents_removal(self):
        path = self.make()
        row = self.row(path)
        self.assertEqual(row['action'], 'run')
        with patch.object(cleanup, 'retained_reason', side_effect={str(path): 'retained'}.get):
            cleanup.apply_tmp(self.ctx, row)
        self.assertEqual(row['action'], 'skip')
        self.assertTrue(path.exists())

    def test_invalid_pid_is_never_passed_to_kill(self):
        for pid in (0, 2**31):
            with self.subTest(pid=pid):
                path = self.make(f'dotnet-diagnostic-{pid}-{KEY}-socket')
                row = self.row(path)
                self.assertEqual((row['action'], row['reason']), ('skip', 'owner unknown'))
        self.kill.assert_not_called()

    def test_identity_or_type_change_prevents_removal(self):
        for change in ('inode', 'mtime', 'type'):
            with self.subTest(change=change):
                path = self.make()
                row = self.row(path)
                if change == 'mtime':
                    os.utime(path, (time.time() - 4 * 3600,) * 2)
                else:
                    old = path.stat()
                    path.rename(self.root / 'original')
                    self.make(kind='file' if change == 'type' else 'socket')
                    os.utime(path, ns=(old.st_atime_ns, old.st_mtime_ns))
                    (self.root / 'original').unlink()
                cleanup.apply_tmp(self.ctx, row)
                self.assertEqual(row['action'], 'skip')
                self.assertTrue(path.exists())
                path.unlink()

    def test_non_darwin_never_assumes_epoch_key(self):
        path = self.make()
        with patch.object(cleanup.sys, 'platform', 'linux'):
            row = self.row(path)
            self.assertEqual((row['action'], row['reason']), ('skip', 'owner unknown'))
        self.kill.assert_not_called()


if __name__ == '__main__':
    unittest.main()
