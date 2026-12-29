"""cpu_budget (#81 step 6): per-pool unit costs, load guard, observe vs enforce, config."""
from contextlib import redirect_stdout
import io
import os
import subprocess
import sys
import time
import unittest
from unittest.mock import patch

import pi_phase
from test_queue_order import Harness


class CpuBudgetTests(Harness):
    def budget(self, mode="enforce", cpus=4, load=0.0, msbuild=3, **settings):
        config = pi_phase.cpu_budget_config(dict(mode=mode, **settings))
        return pi_phase.CpuBudget(config, msbuild, cpus=cpus, loadavg=lambda: (load, 0, 0))

    def hold(self, name):
        self.state.mkdir(exist_ok=True)
        fd = pi_phase.lock_file(self.state / name)
        self.assertIsNotNone(fd)
        self.addCleanup(os.close, fd)

    def claim(self, budget, policy="queued", kind="build", scan=None):
        self.state.mkdir(exist_ok=True)
        if policy == "direct":
            candidates = [[self.state / "direct-abc.lock"]]
        else:
            candidates = pi_phase.slot_paths(self.state, kind, 4, 1, ("repo", "1", "sha"))
        held = pi_phase.claim(self.state, candidates, time.monotonic() + 2, lambda: False, scan=scan, cpu=budget)
        if held:
            self.addCleanup(lambda: [os.close(fd) for _, fd in held])
        return held

    def test_config_defaults_and_validation(self):
        self.assertEqual(pi_phase.config(self.config).options["cpu_budget"], dict(mode="off"))
        full = pi_phase.cpu_budget_config(dict(mode="observe"))
        self.assertEqual((full["max_units"], full["max_load_per_core"]), ("auto", 4.0))
        self.assertEqual(full["costs"], dict(heavy="msbuild", fast=1, direct=1, integration=2))
        partial = pi_phase.cpu_budget_config(dict(mode="enforce", costs=dict(direct=3)))
        self.assertEqual(partial["costs"], dict(heavy="msbuild", fast=1, direct=3, integration=2))
        for bad in (False, dict(mode="x"), dict(mode="enforce", max_units=0), dict(mode="enforce", max_units="many"),
                    dict(mode="enforce", costs=dict(fast="msbuild")), dict(mode="enforce", costs=dict(ci=1)),
                    dict(mode="enforce", max_load_per_core=0), dict(mode="enforce", costs=[1])):
            warnings = []
            self.assertEqual(pi_phase.cpu_budget_config(bad, warnings.append), dict(mode="off"), bad)
            self.assertTrue(warnings)

    def test_unit_resolution(self):
        auto = self.budget(cpus=8)
        self.assertEqual((auto.max_units, auto.costs["heavy"]), (12, 3))
        self.assertEqual(self.budget(msbuild=0).costs["heavy"], 2)
        self.assertEqual(self.budget(msbuild="auto").costs["heavy"], 2)

    def test_units_count_live_leases_only(self):
        budget = self.budget()
        self.state.mkdir(exist_ok=True)
        self.hold("heavy-0.lock")
        self.hold("fast-0.lock")
        self.hold("integration-0.lock")
        self.hold("ci-x.lock")  # never counted
        (self.state / "heavy-1.lock").touch()  # stale: lock free, no metadata
        (self.state / "direct-dead.lock").touch()
        prior = {path: pi_phase.metadata(path.with_suffix(".json")) for path in self.state.glob("*.lock")}
        self.assertEqual(budget.running_units(self.state, {}, prior, set()), 3 + 1 + 2)

    def test_heavy_plus_fast_block_integration_until_fast_releases(self):
        budget = self.budget(max_units=8)
        self.hold("heavy-0.lock")  # 3 units
        fast = pi_phase.lock_file(self.state / "fast-0.lock")  # 1 unit
        try:
            scan = {}
            self.assertIsNone(self.claim(budget, kind="integration", scan=scan))  # needs another 3 + 2
            self.assertEqual(scan["reason"], "cpu")
            self.assertIn("4+5/8", scan["hold"])
        finally:
            pi_phase.unlock(fast)
        self.assertTrue(self.claim(budget, kind="integration"))

    def queued(self, budget, token, kind="build", scan=None, fast=0):
        limits = pi_phase.PhaseConfig(4, 1, dict(fast_lane=dict(slots=fast)) if fast else {})
        held = pi_phase.claim(self.state, pi_phase.slot_paths(self.state, kind, 4, 1, ()), time.monotonic() + 2,
                              lambda: False, token, limits, scan=scan, cpu=budget)
        if held:
            self.addCleanup(lambda: [os.close(fd) for _, fd in held])
        return held

    def test_later_phases_cannot_take_the_units_an_aged_integration_waits_for(self):
        budget = self.budget(max_units=8)
        self.hold("heavy-0.lock")
        ending = pi_phase.lock_file(self.state / "heavy-1.lock")
        try:
            self.ranked("container", 100, age_after=0, kind="integration")
            self.ranked("later", 1)
            scan = {}
            self.assertIsNone(self.queued(budget, "container", "integration", scan))
            self.assertEqual(scan["reason"], "cpu")
        finally:
            pi_phase.unlock(ending)
        scan = {}
        self.assertIsNone(self.queued(budget, "later", scan=scan))
        self.assertEqual((scan["reason"], scan["hold"]),
                         ("order", "cpu budget 3+3/8 units, 5 reserved for an earlier phase"))
        self.assertTrue(self.queued(budget, "container", "integration"))

    def test_only_an_aged_waiter_in_enforce_mode_reserves_units(self):
        root = self.state.parent
        for mode, age_after in (("enforce", 600), ("observe", 0)):
            with self.subTest(mode=mode, age_after=age_after):
                self.state = root / f"state-{mode}"
                self.hold("heavy-0.lock")
                self.ranked("container", 1, age_after=age_after, kind="integration")
                self.ranked("later", 100)
                self.assertTrue(self.queued(self.budget(mode=mode, max_units=8), "later"))

    def test_the_fast_lane_neither_waits_for_nor_takes_the_reservation(self):
        budget = self.budget(max_units=8)
        self.hold("heavy-0.lock")
        self.hold("heavy-1.lock")
        self.ranked("old-fast", 1, age_after=0, fast=True)
        self.ranked("container", 100, age_after=0, kind="integration")
        self.ranked("fast", 1, fast=True)
        self.ranked("later", 1)
        self.assertTrue(self.queued(budget, "fast", fast=3))
        budget.max_units = 11  # 3 + 3 + 1 running: a build fits, but not next to the 5 of the integration phase.
        self.assertIsNone(self.queued(budget, "later", fast=3))

    def test_units_an_orphan_group_keeps_are_not_waited_for(self):
        self.state.mkdir(exist_ok=True)
        owner = subprocess.Popen([sys.executable, "-c", "import time;time.sleep(30)"], start_new_session=True)
        self.addCleanup(owner.wait)
        self.addCleanup(owner.kill)
        (self.state / "direct-orphan.lock").touch()
        pi_phase.save(self.state / "direct-orphan.json", dict(pgid=owner.pid, token="orphan", workers=4))
        self.ranked("container", 100, age_after=0, kind="integration")
        self.ranked("later", 1)
        self.assertTrue(self.queued(self.budget(max_units=8), "later"))

    def test_a_phase_started_by_a_running_phase_does_not_wait_for_the_reservation(self):
        self.hold("heavy-0.lock")
        pi_phase.save(self.state / "heavy-0.json", dict(token="outer"))
        self.ranked("container", 100, age_after=0, kind="integration")
        self.ranked("inner", 1)
        for holder, starts in (("ended", False), ("outer", True)):
            with self.subTest(holder=holder), patch.dict(os.environ, {pi_phase.HOLDER_ENV: holder}):
                self.assertEqual(bool(self.queued(self.budget(max_units=8), "inner")), starts)

    def test_the_reservation_uses_the_worker_count_the_earlier_phase_recorded(self):
        self.hold("fast-0.lock")
        self.ranked("wide", 100, age_after=0, workers=6)
        self.ranked("later", 1)
        scan = {}
        self.assertIsNone(self.queued(self.budget(max_units=8), "later", scan=scan))
        self.assertIn("6 reserved", scan["hold"])

    def test_idle_over_ceiling_is_rejected_without_starting_or_requeueing(self):
        self.configure(cpu_budget=dict(mode="enforce", max_units=2, costs=dict(heavy=3)),
                       memory_guard=dict(mode="off"), container_test_detection="off")
        output = io.StringIO()
        with patch.object(pi_phase.os, "getloadavg", return_value=(0, 0, 0)), redirect_stdout(output):
            code = pi_phase.main(["run", "--kind", "build", "--policy", "queued", "--timeout", "1",
                                  "--label", "over-ceiling", "--queue-timeout", "60", "--", "should-not-execute"],
                                 state=str(self.state), configuration=str(self.config))
        self.assertEqual(code, 75)
        self.assertIn("needs 3 units", output.getvalue())
        self.assertIn("max 2", output.getvalue())
        record = self.ledger_records()[-1]
        self.assertIsNone(record["startedAt"])
        self.assertEqual(record["outcome"], "rejected")

    def test_direct_takes_part_in_enforce_mode_only(self):
        self.hold("heavy-0.lock")
        scan = {}
        self.assertIsNone(self.claim(self.budget(max_units=3), policy="direct", scan=scan))
        self.assertEqual(scan["reason"], "cpu")
        observed = {}
        self.assertTrue(self.claim(self.budget(mode="observe", max_units=3), policy="direct", scan=observed))
        self.assertEqual(observed["wouldHold"], "cpu:4/3")
        self.assertNotIn("reason", observed)

    def test_load_guard_uses_the_injected_load_average(self):
        self.hold("heavy-0.lock")
        scan = {}
        self.assertIsNone(self.claim(self.budget(max_units=99, cpus=4, load=17.0), policy="direct", scan=scan))
        self.assertEqual(scan["reason"], "cpu")
        self.assertTrue(self.claim(self.budget(max_units=99, cpus=4, load=15.0), policy="direct"))
        with patch.object(pi_phase.os, "getloadavg", side_effect=OSError):
            broken = pi_phase.CpuBudget(pi_phase.cpu_budget_config(dict(mode="enforce")), 3, cpus=4)
            self.assertIsNone(broken.load_per_core())

    def test_load_alone_never_holds_an_idle_host(self):
        self.assertTrue(self.claim(self.budget(max_units=1, load=99.0), policy="direct"))

    def test_ci_is_never_held(self):
        self.hold("heavy-0.lock")
        budget = self.budget(max_units=1, load=99.0)
        self.assertTrue(self.claim(budget, kind="ci"))

    def test_observe_never_holds(self):
        self.hold("heavy-0.lock")
        scan = {}
        self.assertTrue(self.claim(self.budget(mode="observe", max_units=1), scan=scan))
        self.assertTrue(scan["wouldHold"].startswith("cpu:"))

    def test_without_the_key_claim_is_unchanged(self):
        self.hold("heavy-0.lock")
        scan = {}
        self.assertTrue(self.claim(None, policy="direct", scan=scan))
        self.assertNotIn("wouldHold", scan)

    def test_load_is_sampled_outside_the_coordinator_lock(self):
        def load():
            coordinator = pi_phase.lock_file(self.state / "coordinator.lock")
            self.assertIsNotNone(coordinator)
            pi_phase.unlock(coordinator)
            return (0.0, 0, 0)
        budget = pi_phase.CpuBudget(pi_phase.cpu_budget_config(dict(mode="enforce")), 3, cpus=4, loadavg=load)
        self.assertTrue(self.claim(budget))


if __name__ == "__main__":
    unittest.main()
