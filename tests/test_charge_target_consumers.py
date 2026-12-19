"""One charge-target policy, read the same way by every consumer (DR-13 / section 9).

The table covers what an older version stored, what a new save accepts, and what the API tells the card.
No Home Assistant instance is used.
"""
import json
import pathlib
import shutil
import subprocess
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
    (97, 97, False, True),
    (55, 55, False, True),
    (1, 1, True, False),
    (99, 99, False, True),
    (90, 90, False, True),
    (95, 95, False, True),
    (96, 96, False, True),
    (98, 98, False, True),
    (91, 91, True, False),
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
        # A stored 77 must still stop a charger, and 100 must never stop one early: the two opposite mistakes.
        self.assertEqual(const.normalise_charge_target(77), 77)
        self.assertEqual(const.normalise_charge_target(97), 97)
        self.assertEqual(const.normalise_charge_target(100), 100)
        self.assertNotEqual(const.normalise_charge_target(100), const.normalise_charge_target(0))

    def test_the_top_of_the_range_takes_one_percent_steps(self):
        # 95 is the last 5 % step; from there every whole percent is a target, up to full.
        for value in (96, 97, 98, 99, 100):
            self.assertTrue(const.valid_charge_target(value), value)
        for value in (50, 55, 90, 95):
            self.assertTrue(const.valid_charge_target(value), value)
        for value in (51, 91, 94):
            self.assertFalse(const.valid_charge_target(value), value)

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
        self.assertEqual(accepted, {0, 50, 55, 85, 90, 95, 96, 97, 98, 99, 100})
        self.assertEqual(const.SETTING_CONSTRAINTS["charge_target"],
                         {"min": 50, "max": 100, "step": 5, "fine_from": 95, "fine_step": 1, "off": 0})


def accepted_set(policy):
    """The reference rule written out from the contract alone: Off, the standard steps below the fine boundary, every
    fine step from it up to the maximum. It is the same rule the backend and the frontend helpers must both follow."""
    return ({policy["off"]} | set(range(policy["min"], policy["fine_from"], policy["step"]))
            | set(range(policy["fine_from"], policy["max"] + 1, policy["fine_step"])))


INVALID = {"negative": -1, "over": 101, "fraction": 99.5, "text": "97", "none": None, "bool": True, "empty": "", "nan": "x"}
# A contract that differs from today's, to prove that the frontend reads its rules from the contract and not from copies.
FUTURE = {"min": 40, "max": 100, "step": 10, "fine_from": 90, "fine_step": 2, "off": 0}


@unittest.skipUnless(shutil.which("node"), "node is needed to run the frontend helpers")
class FrontendFollowsTheBackendContract(unittest.TestCase):
    """D-02 / D-05 / D-07: the backend accepted set, and the frontend helpers for the whole 0-100 range."""

    @classmethod
    def setUpClass(cls):
        probe = pathlib.Path(__file__).with_name("charge_target_probe.cjs")
        payload = json.dumps({"contracts": [None, const.SETTING_CONSTRAINTS["charge_target"], FUTURE], "invalid": INVALID})
        run = subprocess.run(["node", str(probe)], input=payload, capture_output=True, text=True, timeout=60)
        if run.returncode:
            raise AssertionError(run.stderr)
        cls.answers = json.loads(run.stdout)["contracts"]

    def test_the_built_in_fallback_is_the_backend_contract(self):
        backend = const.SETTING_CONSTRAINTS["charge_target"]
        self.assertEqual(self.answers[0]["policy"], backend, "an older backend that sends no contract gets today's rules")
        self.assertEqual(self.answers[1]["policy"], backend)
        self.assertEqual(self.answers[0]["values"], self.answers[1]["values"])

    def test_the_backend_accepts_exactly_the_reference_set(self):
        reference = accepted_set(const.SETTING_CONSTRAINTS["charge_target"])
        self.assertEqual({v for v in range(0, 101) if const.valid_charge_target(v)}, reference)
        self.assertEqual({v for v in range(0, 101) if const.valid_charge_target(float(v))}, reference, "whole floats are whole numbers")
        for name, value in INVALID.items():
            self.assertFalse(const.valid_charge_target(value), name)
        for value in (0.5, 50.5, 95.5, -0.0001, 100.0001, float("nan"), float("inf")):
            self.assertFalse(const.valid_charge_target(value), value)

    def test_every_value_agrees_between_backend_and_frontend(self):
        for index, policy in ((1, const.SETTING_CONSTRAINTS["charge_target"]), (2, FUTURE)):
            accepted, answer = accepted_set(policy), self.answers[index]
            order = sorted(accepted)
            for v in range(0, 101):
                with self.subTest(policy=index, value=v):
                    got = answer["values"][str(v)]
                    self.assertEqual(got["valid"], v in accepted)
                    self.assertEqual(got["acts"], v, "a stored whole number acts as it is")
                    self.assertEqual(got["legacy"], 0 < v < 100 and v not in accepted)
                    self.assertIn(got["snap"], accepted, "a save is always an accepted value")
                    self.assertEqual(got["up"] in accepted, True)
                    self.assertEqual(got["down"] in accepted, True)
                    if v in accepted:
                        self.assertEqual(got["snap"] if v >= policy["min"] else 0, v if v >= policy["min"] else 0)
                        self.assertEqual(got["slider"], v if v else answer["offPos"], "an accepted value sits on itself, Off on the Off stop")
                        above = [a for a in order if a > v]
                        below = [a for a in order if a < v]
                        self.assertEqual(got["up"], above[0] if above else policy["max"], "the stepper goes to the next accepted value")
                        self.assertEqual(got["down"], below[-1] if below else 0, "and back to the previous one (Off below the lowest)")
                    else:
                        self.assertGreater(got["up"], v if v < policy["max"] else policy["max"] - 1)
                        self.assertTrue(policy["min"] <= got["slider"] <= policy["fine_from"] or v < policy["min"], "a legacy value starts on a standard step")
            if index == 1:
                # the backend and the frontend agree on the accepted set, value by value
                for v in range(0, 101):
                    self.assertEqual(answer["values"][str(v)]["valid"], const.valid_charge_target(v), v)
                    self.assertEqual(answer["values"][str(v)]["legacy"], const.legacy_charge_target(v), v)
                    self.assertEqual(answer["values"][str(v)]["acts"], const.normalise_charge_target(v), v)

    def test_invalid_values_are_never_accepted_or_acted_on(self):
        for index in (1, 2):
            for name in INVALID:
                with self.subTest(policy=index, name=name):
                    got = self.answers[index]["invalid"][name]
                    self.assertFalse(got["valid"])
                    self.assertFalse(got["legacy"])
                    self.assertEqual(got["acts"], 0, "an unusable stored value reads as Off")

    def test_the_slider_never_leaves_the_accepted_set(self):
        for index, policy in ((1, const.SETTING_CONSTRAINTS["charge_target"]), (2, FUTURE)):
            accepted = accepted_set(policy)
            for raw, snapped in self.answers[index]["snapRange"].items():
                with self.subTest(policy=index, position=raw):
                    self.assertIn(snapped, accepted)
                    if float(raw) < policy["min"] - policy["step"] / 2:
                        self.assertEqual(snapped, 0, "the Off stop and everything below it is Off")
            self.assertEqual(self.answers[index]["offPos"], policy["min"] - policy["step"])

    def test_the_boundary_is_crossed_in_both_directions(self):
        policy, got = const.SETTING_CONSTRAINTS["charge_target"], self.answers[1]["values"]
        self.assertEqual((got["94"]["snap"], got["95"]["up"], got["96"]["down"], got["100"]["up"], got["50"]["down"], got["49"]["up"]), (95, 96, 95, 100, 0, 50))
        self.assertEqual((got["0"]["up"], got["0"]["down"], got["0"]["slider"], self.answers[1]["offPos"]), (50, 0, 45, 45))
        self.assertEqual(policy["fine_from"], 95)


if __name__ == "__main__":
    unittest.main()
