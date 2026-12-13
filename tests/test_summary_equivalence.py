"""The SQL summary equals the canonical full-history reading it replaced (DR-08 follow-up).

`reference()` decodes every visible session, as `summary()` did before the optimisation. Each case compares
the two results, so a change to the SQL can never silently change a number the card shows.
"""
import importlib
import sys
import tempfile
import threading
import types
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
package = types.ModuleType("companion_summary")
package.__path__ = [str(ROOT / "custom_components" / "deepal_companion")]
sys.modules["companion_summary"] = package
Database = importlib.import_module("companion_summary.database").Database

NOW = int(__import__("time").time())  # seconds; inside the summary window


def session(ident, start, kwh=None, live=False, held=False, **extra):
    row = {"id": ident, "s": start * 1000, "e": (start + 3600) * 1000, "from": 40, "to": 60,
           "kwh": kwh, "capacity": 50, "live": live, "dc": False, "gap": False}
    if held:
        row["held"] = True
    row.update(extra)
    return row


def reference(db, vehicle):
    """The canonical reading: decode every visible row, count the completed ones, sum their energy."""
    rows = db.sessions(vehicle)
    live = [row for row in rows if row.get("live")]
    completed = [row for row in rows if not row.get("live")]
    return {
        "sessions": len(completed),
        "active": next((row for row in live if not row.get("held")), None),
        "held": next((row for row in live if row.get("held")), None),
        "battery_kwh": round(sum(float(row.get("kwh") or 0) for row in completed), 4),
    }


class SummaryEquivalence(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.db = Database(str(Path(self.folder.name) / "archive.db"))
        self.db.initialize()
        self.db.ensure_vehicle("car", "Car", {"prefix": "s05", "battery_entity": "sensor.battery"})

    def tearDown(self):
        self.folder.cleanup()

    def same(self, vehicle="car"):
        """summary() and the canonical reading agree, field by field (live rows by id)."""
        got, want = self.db.summary(vehicle), reference(self.db, vehicle)
        self.assertEqual(got["sessions"], want["sessions"])
        self.assertEqual(got["battery_kwh"], want["battery_kwh"])
        for key in ("active", "held"):
            self.assertEqual((got[key] or {}).get("id"), (want[key] or {}).get("id"), key)
        return got

    def test_empty_database(self):
        self.assertEqual(self.same(), {"sessions": 0, "active": None, "held": None, "battery_kwh": 0})

    def test_completed_sessions_are_counted_and_summed(self):
        self.db.save_session("car", session("a", NOW - 5000, 12.5))
        self.db.save_session("car", session("b", NOW - 4000, 7.5))
        self.assertEqual(self.same()["sessions"], 2)
        self.assertEqual(self.same()["battery_kwh"], 20.0)

    def test_active_and_held_sessions_are_reported_and_not_counted(self):
        self.db.save_session("car", session("done", NOW - 9000, 5.0))
        self.db.save_session("car", session("open", NOW - 600, live=True))
        self.db.save_session("car", session("paused", NOW - 300, live=True, held=True))
        got = self.same()
        self.assertEqual((got["active"] or {}).get("id"), "open")
        self.assertEqual((got["held"] or {}).get("id"), "paused")
        self.assertEqual(got["sessions"], 1)

    def test_a_deleted_session_leaves_the_summary_and_returns_with_restore(self):
        self.db.save_session("car", session("a", NOW - 5000, 10.0))
        self.db.save_session("car", session("b", NOW - 4000, 4.0))
        self.db.delete_session("car", "a", now=NOW - 10)
        self.assertEqual(self.same()["sessions"], 1)
        self.assertEqual(self.same()["battery_kwh"], 4.0)
        self.db.restore_session("car", "a")
        self.assertEqual(self.same()["sessions"], 2)
        self.assertEqual(self.same()["battery_kwh"], 14.0)

    def test_missing_energy_counts_as_zero_but_keeps_the_session(self):
        self.db.save_session("car", session("a", NOW - 5000, None))
        self.db.save_session("car", session("b", NOW - 4000, 3.0))
        got = self.same()
        self.assertEqual(got["sessions"], 2)
        self.assertEqual(got["battery_kwh"], 3.0)

    def test_measured_estimated_and_unpriced_sessions_are_all_counted(self):
        self.db.save_session("car", session("measured", NOW - 5000, 9.0, origin="live",
                                            pricing={"cost": 2.25, "estimated": False}))
        self.db.save_session("car", session("estimated", NOW - 4000, 6.0, origin="recorder",
                                            pricing={"cost": 1.5, "estimated": True}))
        self.db.save_session("car", session("unpriced", NOW - 3000, 2.0, pricing={"cost": None}))
        got = self.same()
        self.assertEqual(got["sessions"], 3)
        self.assertEqual(got["battery_kwh"], 17.0)

    def test_vehicles_never_share_a_summary(self):
        for other in ("one", "two"):
            self.db.ensure_vehicle(other, other, {"prefix": other, "battery_entity": "sensor.battery"})
        self.db.save_session("one", session("a", NOW - 5000, 10.0))
        self.db.save_session("two", session("b", NOW - 4000, 2.0))
        self.assertEqual(self.same("one")["battery_kwh"], 10.0)
        self.assertEqual(self.same("two")["battery_kwh"], 2.0)
        self.assertEqual(self.db.summary("three")["sessions"], 0)

    def test_archived_and_legacy_records(self):
        # Archived: an old record inside the window. Legacy: a row with no origin and no pricing key.
        self.db.save_session("car", session("archive", NOW - 30 * 86400, 11.0, origin="recorder"))
        self.db.save_session("car", {"id": "legacy", "s": (NOW - 40 * 86400) * 1000,
                                     "e": (NOW - 40 * 86400 + 3600) * 1000, "live": False, "kwh": 4.5})
        got = self.same()
        self.assertEqual(got["sessions"], 2)
        self.assertEqual(got["battery_kwh"], 15.5)

    def test_a_concurrent_writer_keeps_the_summary_consistent(self):
        self.db.save_session("car", session("a", NOW - 5000, 5.0))
        errors = []

        def write(index):
            try:
                self.db.save_session("car", session("w%d" % index, NOW - 4000 + index, 1.0))
            except Exception as error:  # noqa: BLE001 - the assertion below reports it
                errors.append(error)

        workers = [threading.Thread(target=write, args=(index,)) for index in range(20)]
        for worker in workers:
            worker.start()
        for _ in range(10):
            got = self.db.summary("car")
            self.assertGreaterEqual(got["sessions"], 1)
            self.assertGreaterEqual(got["battery_kwh"], 5.0)
        for worker in workers:
            worker.join()
        self.assertFalse(errors)
        self.assertEqual(self.same()["sessions"], 21)


if __name__ == "__main__":
    unittest.main()
