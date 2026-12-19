"""A charge that happens while the car is silent is recorded with its level gain and a data gap.

On 2026-12-17 the car stopped reporting at 79 % (last values: 0 A, cable in) and came back seven hours later at
100 %. The heartbeat kept feeding the last values, so the engine held the session as a pause and closed it at the
pause time: three minutes, 79 -> 100 %. The battery rising during a pause is the evidence the charge was unseen.
"""
import importlib
import sys
import types
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
package = types.ModuleType("companion_silent")
package.__path__ = [str(ROOT / "custom_components" / "deepal_companion")]
sys.modules["companion_silent"] = package
charging = importlib.import_module("companion_silent.charging")
ChargingEngine, GAP = charging.ChargingEngine, charging.GAP

T0 = 1_797_492_900
NO_SPIKE_GUARD = 101  # the real setting lets a 79 -> 100 jump through; the guard is tested elsewhere


def beats(start, stop, level, charging_now, plugged, step=300):
    return [(t, level, charging_now, plugged) for t in range(start, stop, step)]


def replay(events):
    engine, last = ChargingEngine(), None
    for t, level, charging_now, plugged in events:
        for row in engine.feed(T0 + t, level, charging_now, 18.4, jump=NO_SPIKE_GUARD, plugged=plugged):
            last = row
    return engine, last


class SilentCharge(unittest.TestCase):
    def test_a_charge_during_a_long_silence_keeps_its_gain_and_is_marked_as_a_gap(self):
        silent = beats(0, 26_600, 79, False, True)
        events = [(60, 79, True, True), (180, 79, False, True)] + silent + [(26_700, 100, False, True), (26_760, 100, False, False)]
        _engine, row = replay(events)
        self.assertEqual((row["from"], row["to"]), (79, 100))
        self.assertAlmostEqual(row["kwh"], 3.864)
        self.assertTrue(row["gap"], "the silent hours are a discontinuity")
        self.assertGreaterEqual((row["e"] - row["s"]) / 1000, 26_700 - 60, "the session reaches the first reading that shows the gain")
        self.assertLess(row["active_ms"], 5 * 60_000, "only the time actually seen charging counts as charging time")
        self.assertFalse(row["live"])

    def test_a_solar_pause_that_resumes_is_not_a_gap(self):
        events = [(0, 50, True, True), (600, 52, False, True)] + beats(900, 7_200, 52, False, True) + [(7_200, 52, True, True), (7_500, 60, True, True), (7_800, 60, False, False)]
        _engine, row = replay(events)
        self.assertFalse(row["gap"])
        self.assertEqual((row["from"], row["to"]), (50, 60))

    def test_one_point_of_lag_just_after_a_stop_is_not_a_gap(self):
        _engine, row = replay([(0, 50, True, True), (600, 52, False, True), (720, 53, False, True), (900, 53, False, False)])
        self.assertFalse(row["gap"])
        self.assertEqual(row["to"], 53)

    def test_a_long_pause_with_the_same_level_is_not_a_gap(self):
        _engine, row = replay([(0, 50, True, True), (600, 52, False, True)] + beats(900, 10_800, 52, False, True) + [(10_800, 52, False, False)])
        self.assertFalse(row["gap"])

    def test_a_normal_charge_is_untouched(self):
        events = [(t, 50 + t // 300, True, True) for t in range(0, 3_000, 300)] + [(3_000, 60, False, False)]
        _engine, row = replay(events)
        self.assertFalse(row["gap"])
        self.assertEqual((row["from"], row["to"]), (50, 60))

    def test_a_silence_without_any_gain_stays_as_it_was(self):
        _engine, row = replay([(0, 50, True, True), (300, 52, False, True)] + beats(600, 20_000, 52, False, True) + [(20_000, 52, False, False)])
        self.assertFalse(row["gap"])
        self.assertEqual(row["to"], 52)


if __name__ == "__main__":
    unittest.main()
