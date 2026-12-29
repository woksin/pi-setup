"""A recorded process group whose id was reused is not the recorded phase; anything unproven still guards."""
from contextlib import nullcontext, redirect_stderr, redirect_stdout
from datetime import datetime
import io
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import pi_phase

MONTH = 30 * 86400
RECORDED = 1_800_000_000


def lstart(moment):
    return time.strftime("%a %b %d %H:%M:%S %Y", time.gmtime(moment))


class RecordedGroups(unittest.TestCase):
    def live(self, info, listing):
        with patch.object(pi_phase.subprocess, "run", return_value=SimpleNamespace(stdout=listing)):
            return pi_phase.live_lease_groups(info, pi_phase.live_groups(1))

    def test_only_a_leader_proven_younger_than_the_record_is_reused(self):
        own = dict(pgid=50, started=RECORDED)
        nested = dict(started=RECORDED - MONTH, nestedGroups=[50], nestedStarted={"50": RECORDED})
        cases = (
            ("reused", own, f"50 50 Ss {lstart(RECORDED + 60)}", False),
            ("own leader", own, f"50 50 Ss {lstart(RECORDED - 1)}", True),
            ("within clock resolution", own, f"50 50 Ss {lstart(RECORDED + 2)}", True),
            ("leader gone, young member", own, f"51 50 S {lstart(RECORDED + 60)}", True),
            ("zombie leader, young member", own, f"50 50 Z {lstart(RECORDED + 60)}\n51 50 S {lstart(RECORDED + 60)}", True),
            ("no start time from ps", own, "50 50 Ss", True),
            ("unreadable start time from ps", own, "50 50 Ss yesterday", True),
            ("no recorded time", dict(pgid=50), f"50 50 Ss {lstart(RECORDED + 60)}", True),
            ("unusable recorded time", dict(pgid=50, started="then"), f"50 50 Ss {lstart(RECORDED + 60)}", True),
            ("nested, younger than its parent", nested, f"50 50 Ss {lstart(RECORDED)}", True),
            ("nested, reused", nested, f"50 50 Ss {lstart(RECORDED + 60)}", False),
            ("nested, recorded by an older version", dict(nested, nestedStarted=None),
             f"50 50 Ss {lstart(RECORDED + 60)}", True),
            ("group gone", own, f"60 60 Ss {lstart(RECORDED)}", False),
        )
        for case, info, listing, alive in cases:
            with self.subTest(case=case):
                self.assertEqual(self.live(info, listing), {50} if alive else set())

    def test_failed_probe_keeps_every_group(self):
        with patch.object(pi_phase.subprocess, "run", side_effect=subprocess.TimeoutExpired("ps", 1)):
            self.assertEqual(pi_phase.live_lease_groups(dict(pgid=50, started=0, nestedGroups=[60]),
                                                        pi_phase.live_groups(1)), {50, 60})

    @unittest.skipUnless(hasattr(time, "tzset"), "needs tzset")
    def test_repeated_daylight_saving_hour_is_not_a_reused_id(self):
        from zoneinfo import ZoneInfo

        def ps(command, env, **_):
            zone = ZoneInfo("UTC" if env.get("TZ") == "UTC0" else "Europe/Oslo")
            text = datetime.fromtimestamp(started, zone).strftime("%a %b %d %H:%M:%S %Y")
            return SimpleNamespace(stdout=text if "lstart=" in command else f"50 50 Ss {text}")

        self.addCleanup(time.tzset)
        with patch.dict(os.environ, TZ="Europe/Oslo"):
            time.tzset()
            for started in (1792888200, 1792888200 + 3600):  # 02:30 local time, twice, on 2026-10-25.
                with self.subTest(started=started), patch.object(pi_phase.subprocess, "run", side_effect=ps):
                    self.assertFalse(pi_phase.process_started_after(50, started))
                    self.assertTrue(pi_phase.process_started_after(50, started - 60))
                    self.assertEqual(pi_phase.live_lease_groups(dict(pgid=50, started=started),
                                                                pi_phase.live_groups(1)), {50})


class WorktreeClaim(unittest.TestCase):
    def test_orphan_group_blocks_claim_until_absent_or_proven_reused(self):
        own = dict(pgid=50, started=RECORDED)
        younger = lstart(RECORDED + 60)
        leader = f"50 50 Ss {younger}"
        zombie = f"50 50 Z {younger}"
        member = f"51 50 S {younger}"
        cases = [
            ("failed snapshot", own, None, False),
            ("missing leader", own, member, False),
            ("zombie leader", own, f"{zombie}\n{member}", False),
            ("no live member", own, zombie, True),
            ("reused", own, leader, True),
        ]
        for moment, claimed in ((float("-inf"), False), (float("inf"), False), (float("nan"), False),
                                (-10**400, True)):
            nested = dict(nestedGroups=[50], nestedStarted={"50": moment})
            cases.append((f"nested time: {moment!r}", nested, leader, claimed))

        for case, groups, listing, claimed in cases:
            def ps(command, **kwargs):
                if "-p" in command:
                    return SimpleNamespace(stdout=younger)
                if listing is None:
                    raise subprocess.TimeoutExpired(command, kwargs["timeout"])
                return SimpleNamespace(stdout=listing)

            with self.subTest(case=case), tempfile.TemporaryDirectory() as tmp, \
                    patch.object(pi_phase.os, "kill", side_effect=ProcessLookupError), \
                    patch.object(pi_phase.os, "killpg"), \
                    patch.object(pi_phase.subprocess, "run", side_effect=ps) as probe, \
                    redirect_stderr(io.StringIO()):
                state = Path(tmp)
                args = SimpleNamespace(kind="build", policy="direct", label="new")
                admission = pi_phase.WorktreeAdmission(state, args, "new")
                admission.root = str(state)
                admission.path, admission.info_path, admission.key = pi_phase.worktree_paths(state, admission.root)
                pi_phase.save(admission.info_path, dict(pid=70, token="old", **groups))
                lease = admission.claim()
                try:
                    self.assertEqual(lease is not None, claimed)
                    probe.assert_called_once()
                finally:
                    if lease is not None:
                        lease.close(safe=False)


class LeaseConsumers(unittest.TestCase):
    """Every reader of a lease gives the same answer for a real process group."""

    def setUp(self):
        owned = tempfile.TemporaryDirectory()
        self.addCleanup(owned.cleanup)
        self.state = Path(owned.name) / "state"
        self.state.mkdir()
        self.config = Path(owned.name) / "config.json"
        self.config.write_text('{"heavy_slots": 1, "integration_slots": 1}')
        self.path = self.state / "heavy-0.lock"
        self.path.touch()
        self.group = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"], start_new_session=True)
        self.addCleanup(self.group.wait)
        self.addCleanup(self.group.kill)

    def readers(self):
        info = pi_phase.metadata(self.path.with_suffix(".json"))
        out = io.StringIO()
        with redirect_stdout(out), redirect_stderr(out), patch.object(pi_phase, "worktree_status"):
            pi_phase.status(self.state, self.config)
        observed = pi_phase.observe_high(self.state)
        bounded = pi_phase.observe_high(self.state, time.monotonic() + 5)
        answers = {
            "status": "orphan-group" in out.getvalue(),
            "budget and burst": bool(pi_phase.lease_running(self.path, {self.path: info}, pi_phase.live_groups(2))),
            "high count": pi_phase.high_count(self.state, observed) == 1,
            "bounded high count": pi_phase.high_count(self.state, bounded) == 1,
            "inline high count": pi_phase.high_count(self.state) == 1,
            "test attribution": pi_phase.begin_test_attribution(self.state, "other") is None,
        }
        held = pi_phase.claim(self.state, [[self.path]], time.monotonic() + 5, lambda: False)
        for _, fd in held or []:
            os.close(fd)
        return dict(answers, slot=not held)

    def test_reused_group_is_released_and_a_real_orphan_is_kept(self):
        now = time.time()
        pgid = self.group.pid
        for case, record, kept in (
                ("reused", dict(pgid=pgid, started=now - 3600), False),  # Too young for status to reap.
                ("orphan", dict(pgid=pgid, started=now), True),
                ("nested orphan", dict(started=now - 3600, nestedGroups=[pgid], nestedStarted={str(pgid): now}), True)):
            with self.subTest(case=case):
                pi_phase.save(self.path.with_suffix(".json"), dict(
                    record, token="t", kind="test", label="l", cwd="/x", priority="high"))
                answers = self.readers()
                self.assertEqual(answers, dict.fromkeys(answers, kept))

    def test_status_reaps_an_old_lease_only_when_its_group_id_was_reused(self):
        record = self.path.with_suffix(".json")
        old = dict(token="t", kind="test", label="l", cwd="/x", started=time.time() - MONTH)
        for case, groups, kept in (
                ("reused", dict(pgid=self.group.pid), False),
                ("nested orphan", dict(nestedGroups=[self.group.pid], nestedStarted={str(self.group.pid): time.time()}), True),
                ("nested, recorded by an older version", dict(nestedGroups=[self.group.pid]), True)):
            with self.subTest(case=case), patch.object(pi_phase, "worktree_status"), \
                    redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                pi_phase.save(record, dict(old, **groups))
                pi_phase.status(self.state, self.config)
                self.assertEqual(record.exists(), kept)

    def test_old_direct_lease_gives_its_budget_unit_back_only_when_its_group_id_was_reused(self):
        self.config.write_text('{"cpu_budget": {"mode": "enforce", "max_units": 8}}')
        lock = self.state / f"direct-{'a' * 32}.lock"
        record = lock.with_suffix(".json")
        for case, started, failed, kept in (
                ("reused", time.time() - MONTH, False, False),
                ("reused, but the probe failed", time.time() - MONTH, True, True),
                ("real orphan", time.time(), False, True)):
            with self.subTest(case=case):
                lock.touch()
                pi_phase.save(record, dict(token="a" * 32, kind="test", label="l", cwd="/x", policy="direct",
                                           pgid=self.group.pid, started=started))
                out = io.StringIO()
                probe = patch.object(pi_phase, "live_groups", return_value=None) if failed else nullcontext()
                with probe, redirect_stdout(out), redirect_stderr(out), patch.object(pi_phase, "worktree_status"):
                    pi_phase.status(self.state, self.config)
                self.assertIn(f"host budget: enforce {int(kept)}/8 units", out.getvalue())
                self.assertEqual("orphan-group" in out.getvalue(), kept)
                self.assertEqual((lock.exists(), record.exists()), (kept, kept))

    def test_nested_registration_records_when_the_group_joined(self):
        holder = dict(token="a" * 32, slots=[self.path.name])
        record = self.path.with_suffix(".json")
        pi_phase.save(record, dict(token=holder["token"], started=time.time() - 3600))
        self.assertTrue(pi_phase.nested_group(self.state, holder, self.group.pid))
        self.assertEqual(pi_phase.live_lease_groups(pi_phase.metadata(record), pi_phase.live_groups(2)), {self.group.pid})
        self.assertTrue(pi_phase.nested_group(self.state, holder, self.group.pid, True))
        self.assertEqual(pi_phase.metadata(record)["nestedStarted"], {})


if __name__ == "__main__":
    unittest.main()
