"""A clock step in either direction never invents energy or a negative time (DR-09).

The engine keeps the data and marks the discontinuity. The split is deliberate: after the clock moved, the
time between two readings is not known, so charging time and energy for that part are not confirmed.
"""
import importlib
import sys
import types
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
package = types.ModuleType("companion_clock")
package.__path__ = [str(ROOT / "custom_components" / "deepal_companion")]
sys.modules["companion_clock"] = package
ChargingEngine = importlib.import_module("companion_clock.charging").ChargingEngine

T0 = 1_700_000_000


def feed_all(times, levels=(40, 45, 50)):
    engine = ChargingEngine()
    changed = []
    for index, now in enumerate(times):
        changed.extend(engine.feed(now, levels[index % len(levels)], True, 50.0))
    return engine, changed


class ClockSteps(unittest.TestCase):
    def test_a_backwards_step_never_gives_a_negative_time_or_energy(self):
        _engine, changed = feed_all([T0, T0 + 60, T0 - 33 * 60, T0 + 120])
        self.assertTrue(changed, "the discontinuity closes the first session")
        for row in changed:
            self.assertGreaterEqual(row["e"], row["s"], "no session can end before it starts")
            if row.get("kwh") is not None:
                self.assertGreaterEqual(row["kwh"], 0)

    def test_the_charge_is_split_and_marked_as_a_gap(self):
        engine, changed = feed_all([T0, T0 + 60, T0 - 33 * 60, T0 + 120])
        gapped = [row for row in changed if row.get("gap")]
        self.assertTrue(gapped, "a clock jump larger than the reading gap is a discontinuity")
        self.assertIsNotNone(engine.state.get("session"), "a new charge starts from the later reading")
        self.assertFalse(engine.state["session"].get("gap"), "the new session starts clean")

    def test_a_small_step_does_not_split_the_charge(self):
        engine, changed = feed_all([T0, T0 + 60, T0 + 30])
        self.assertFalse([row for row in changed if row.get("gap")], "a small step is not a discontinuity")
        self.assertIsNotNone(engine.state["session"])
        self.assertGreaterEqual(engine.state["session"]["kwh"] or 0, 0)

    def test_a_forward_jump_uses_the_same_safe_rule(self):
        _engine, changed = feed_all([T0, T0 + 60, T0 + 3600])
        for row in changed:
            self.assertGreaterEqual(row["e"], row["s"])
            self.assertGreaterEqual(row.get("kwh") or 0, 0)


if __name__ == "__main__":
    unittest.main()
