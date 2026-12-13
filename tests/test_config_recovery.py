"""A damaged stored config never blocks the vehicle page (DR-12).

The damaged row is read as an empty object, the page loads with defaults, the result says the config was
damaged, and the raw text stays in the archive for an export. A later save replaces the damaged value.
"""
import importlib
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
package = types.ModuleType("companion_config")
package.__path__ = [str(ROOT / "custom_components" / "deepal_companion")]
sys.modules["companion_config"] = package
Database = importlib.import_module("companion_config.database").Database


class DamagedConfig(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.db = Database(str(Path(self.folder.name) / "archive.db"))
        self.db.initialize()
        self.db.ensure_vehicle("car", "My car", {"prefix": "s05", "battery_entity": "sensor.battery"})
        self.view = self.db.config("car")["view_id"]

    def tearDown(self):
        self.folder.cleanup()

    def damage(self, text="{not json"):
        with self.db.connect() as db:
            db.execute("UPDATE vehicles SET config=? WHERE id='car'", (text,))

    def raw(self):
        with self.db.connect() as db:
            return db.execute("SELECT config FROM vehicles WHERE id='car'").fetchone()["config"]

    def test_a_damaged_row_reads_as_defaults_and_is_reported(self):
        self.damage()
        config = self.db.config("car", self.view)
        self.assertTrue(config["config_damaged"])
        self.assertEqual(config["view_name"], "Mobile")
        self.assertIsInstance(config["config"], dict)
        self.assertEqual(self.raw(), "{not json", "a read never rewrites the stored row")

    def test_a_valid_config_has_no_flag(self):
        self.assertNotIn("config_damaged", self.db.config("car", self.view))

    def test_the_vehicle_list_survives_a_damaged_row(self):
        self.damage()
        listed = self.db.list_vehicles()
        self.assertEqual([item["id"] for item in listed], ["car"])
        self.assertEqual(listed[0]["config"], {})

    def test_a_save_repairs_the_row(self):
        self.damage()
        saved = self.db.patch_config("car", self.view, {"charge_target": 80})
        self.assertNotIn("config_damaged", saved)
        self.assertEqual(saved["config"]["charge_target"], 80)
        self.assertEqual(json.loads(self.raw())["charge_target"], 80)

    def test_sessions_are_not_affected(self):
        self.db.save_session("car", {"id": "a", "s": 1_700_000_000_000, "e": 1_700_003_600_000,
                                     "live": False, "kwh": 5.0})
        self.damage()
        self.assertEqual(self.db.summary("car")["sessions"], 1)
        self.assertEqual(len(self.db.sessions("car")), 1)

    def test_an_empty_or_non_object_row_is_also_damaged(self):
        for text in ("", "[]", "null", "42"):
            with self.subTest(text=text):
                self.damage(text)
                config = self.db.config("car", self.view)
                self.assertTrue(config["config_damaged"], text)
                self.assertIsInstance(config["config"], dict)


if __name__ == "__main__":
    unittest.main()
