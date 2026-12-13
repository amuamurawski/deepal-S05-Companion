"""One charge-target policy, read the same way by every consumer (DR-13 / section 9).

The table covers what an older version stored, what a new save accepts, and what the API tells the card.
No Home Assistant instance is used.
"""
import sys
import unittest

import test_api  # installs the shared Home Assistant doubles, the package and the API module
from test_api import api

from companion_api_test import const

CASES = [
    # stored value, acts on, legacy, accepted by a new save
    (0, 0, False, True),
    (50, 50, False, True),
    (85, 85, False, True),
    (100, 100, False, True),
    (45, 45, True, False),
    (77, 77, True, False),
    (97, 97, True, False),
    (55, 55, False, True),
    (1, 1, True, False),
    (99, 99, True, False),
    (-1, 0, False, False),
    (101, 0, False, False),
    (99.5, 0, False, False),
    (True, 0, False, False),
    ("97", 0, False, False),
    (None, 0, False, False),
]


class ChargeTargetPolicy(unittest.TestCase):
    def test_the_shared_table(self):
        for stored, acts, legacy, accepted in CASES:
            with self.subTest(stored=stored):
                self.assertEqual(const.normalise_charge_target(stored), acts, "the limiter acts on this value")
                self.assertEqual(const.legacy_charge_target(stored), legacy)
                self.assertEqual(const.valid_charge_target(stored), accepted, "a new save accepts this value")

    def test_a_legacy_value_keeps_its_enforcement_and_100_is_full(self):
        # 97 must still stop a charger, and 100 must never stop one early: the two opposite mistakes.
        self.assertEqual(const.normalise_charge_target(97), 97)
        self.assertEqual(const.normalise_charge_target(100), 100)
        self.assertNotEqual(const.normalise_charge_target(100), const.normalise_charge_target(0))

    def test_the_api_reports_the_stored_value_and_the_legacy_flag(self):
        class Runtime:
            def capability(self):
                return {"has_fuel": False}

        for stored, acts, legacy, _accepted in CASES:
            with self.subTest(stored=stored):
                result = {"config": {"charge_target": stored}}
                api._add_capability(result, Runtime())
                self.assertEqual(result["config"]["constraints"], const.SETTING_CONSTRAINTS)
                self.assertEqual(result["config"]["charge_target_legacy"], legacy)
                # The API never rewrites the stored value in a read: an upgrade keeps the owner's number.
                self.assertEqual(result["config"]["charge_target"], stored)

    def test_new_saves_use_the_canonical_set_only(self):
        accepted = {value for value, _acts, _legacy, _ok in CASES if _ok}
        self.assertEqual(accepted, {0, 50, 55, 85, 100})
        self.assertEqual(const.SETTING_CONSTRAINTS["charge_target"],
                         {"min": 50, "max": 100, "step": 5, "off": 0})


if __name__ == "__main__":
    unittest.main()
