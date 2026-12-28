import fcntl, importlib.machinery, importlib.util, json, os, subprocess, tempfile, unittest
from pathlib import Path
from unittest.mock import Mock, patch

P = os.path.join(os.path.dirname(os.path.abspath(__file__)), "disk-growth")
loader = importlib.machinery.SourceFileLoader("disk_growth", P)
dg = importlib.util.module_from_spec(importlib.util.spec_from_loader("disk_growth", loader))
loader.exec_module(dg)


class PostNotice(unittest.TestCase):
    def test_passive_broadcast_plus_l0_wake_and_no_all_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            dg.post_notice("disk is growing", [tmp], 1_800_000_000.0)
            names = sorted(os.listdir(tmp))
            self.assertEqual(len(names), 2, names)
            self.assertRegex(names[0], r"^BCAST-disk-growth-\d{4}\.md$")
            self.assertRegex(names[1], r"^PISETUP-to-L0-disk-growth-\d{4}\.md$")
            for name in names:
                with open(os.path.join(tmp, name)) as f:
                    self.assertEqual(f.read(), "disk is growing")


class LeaseAttribution(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.state = self.home / ".pi/agent/pi-phase/state"
        self.state.mkdir(parents=True)
        self.commands = Mock()

    def lease(self, label, **groups):
        path = self.state / f"direct-{label}.lock"
        path.touch()
        path.with_suffix(".json").write_text(json.dumps(dict(
            pid=os.getpid(), kind="test", label=label, cwd=str(self.home), started=880, **groups)))
        return path

    def phases(self):
        with patch.object(dg.time, "time", return_value=1000):
            return dg.phase_lines(self.commands, 180, str(self.home))

    def test_held_lock_or_live_group_counts_but_reused_pid_does_not(self):
        self.lease("reused", pgid=200)
        self.lease("orphan", pgid=300, nestedGroups=[400])
        self.lease("reused-group", pgid=500)
        self.lease("nested", nestedGroups=[600], nestedStarted={"600": 990})
        self.lease("nested-reused", nestedGroups=[500], nestedStarted={"500": 890})
        held = self.lease("held")
        with held.open("rb+") as lock, patch.object(dg.subprocess, "run") as ps:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            ps.return_value.stdout = ("200 200 Z\n400 400 S\n500 500 Ss Thu Jan  1 00:15:00 1970\n"
                                      "600 600 Ss Thu Jan  1 00:16:29 1970\n")
            self.assertEqual(self.phases(), ["- test held cwd=~ elapsed=120s",
                                             "- test nested cwd=~ elapsed=120s",
                                             "- test orphan cwd=~ elapsed=120s"])
        ps.assert_called_once()
        self.commands.run.assert_not_called()

    def test_nonfinite_nested_timestamps_do_not_exclude_a_live_group(self):
        listing = "500 500 Ss Thu Jan  1 00:15:00 1970\n"
        with patch.object(dg.subprocess, "run") as ps, patch.object(dg.time, "time", return_value=1000):
            ps.return_value.stdout = listing
            for moment, kept in ((float("-inf"), True), (float("inf"), True), (float("nan"), True),
                                 (-10**400, False)):
                with self.subTest(moment=moment):
                    self.lease("nested", nestedGroups=[500], nestedStarted={"500": moment})
                    expected = [("test", "nested", str(self.home), 120)] if kept else []
                    self.assertEqual(dg.lease_phases(str(self.home)), expected)

    def test_failed_group_probe_falls_back_to_pid(self):
        self.lease("unknown", pgid=300)
        with patch.object(dg.subprocess, "run", side_effect=subprocess.TimeoutExpired("ps", 2)):
            self.assertEqual(self.phases(), ["- test unknown cwd=~ elapsed=120s"])
        self.commands.run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
