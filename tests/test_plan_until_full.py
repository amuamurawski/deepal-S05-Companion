"""Charge plan: Until full reading, requested-vs-reported comparison and the one permission rule for changing the plan.
Everything is mocked; nothing is sent to a vehicle."""
import asyncio
import sys
import types
import unittest
from pathlib import Path
from types import ModuleType, SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_plan_health import plan_health  # noqa: E402  (the module with its Home Assistant stubs)

PLAN = {"id": "7", "active": True, "start": "23:00", "end": "07:00", "placeholder": False, "source": "home_assistant", "index": 0, "followed": True}
NOEND = {**PLAN, "end": ""}


def describe(switch="on", start="23:00", end="07:00", full=None, plans=None, supported=False):
    return plan_health.describe_plan(switch, start, end, full, plans, supported)


class DescribePlan(unittest.TestCase):
    def test_disabled_plan(self):
        self.assertEqual(describe("off", "23:00", "07:00")["kind"], "disabled")
        self.assertEqual(describe("off", "23:00", None, "on", None, True)["kind"], "disabled")

    def test_fixed_and_overnight_windows(self):
        self.assertEqual(describe(start="01:00", end="05:00")["kind"], "fixed")
        view = describe(start="23:00", end="07:00")
        self.assertEqual((view["kind"], view["start"], view["end"]), ("overnight", "23:00", "07:00"))

    def test_until_full_from_the_switch_never_invents_an_end(self):
        view = describe("on", "23:00", "07:00", "on", None, True)
        self.assertEqual((view["kind"], view["until_full"], view["until_full_source"], view["end"]), ("until_full", True, "switch", None))
        self.assertTrue(view["full_supported"] and view["full_available"])

    def test_switch_off_means_a_fixed_plan_even_when_the_car_list_is_missing(self):
        view = describe("on", "23:00", "07:00", "off", None, True)
        self.assertEqual((view["kind"], view["until_full"]), ("overnight", False))

    def test_start_without_end_on_a_car_without_the_capability_is_not_until_full(self):
        view = describe("on", "23:00", None, None, [NOEND], False)
        self.assertEqual((view["kind"], view["until_full"], view["end"], view["full_supported"]), ("start_only", None, None, False))

    def test_unavailable_switch_falls_back_to_the_car_plan_list(self):
        view = describe("on", "23:00", None, "unavailable", [NOEND], True)
        self.assertEqual((view["kind"], view["until_full"], view["until_full_source"], view["full_available"]), ("until_full", True, "car", False))
        view = describe("on", "23:00", None, "unavailable", [PLAN], True)
        self.assertEqual((view["kind"], view["until_full"]), ("overnight", False))

    def test_unknown_when_nothing_is_reported(self):
        view = describe(None, None, None, None, None, False)
        self.assertEqual((view["kind"], view["enabled"], view["until_full"]), ("unknown", None, None))

    def test_the_car_plan_list_wins_over_a_stale_time_entity(self):
        view = describe("on", "01:00", "02:00", None, [PLAN], False)
        self.assertEqual((view["start"], view["end"]), ("23:00", "07:00"))

    def test_no_battery_percentage_is_involved(self):
        self.assertFalse({"limit", "percent", "target"} & set(describe("on", "23:00", None, "on", None, True)))


class Registry(unittest.TestCase):
    def test_the_full_switch_is_found_by_unique_id_in_any_language(self):
        entries = [SimpleNamespace(device_id="d", platform="deepal", entity_id="switch.s05_zeitplan_bis_voll", unique_id="deepal_car_charge_schedule_full"),
                   SimpleNamespace(device_id="d", platform="deepal", entity_id="switch.s05_zeitplan", unique_id="deepal_car_charge_schedule"),
                   SimpleNamespace(device_id="other", platform="deepal", entity_id="switch.other_charge_schedule_full", unique_id="deepal_x_charge_schedule_full")]
        registry = SimpleNamespace(entities=SimpleNamespace(values=lambda: entries))
        with patch.object(plan_health, "er", SimpleNamespace(async_get=lambda hass: registry)):
            found = plan_health.plan_entities(object(), "d")
        self.assertEqual(found, {"switch": "switch.s05_zeitplan", "full": "switch.s05_zeitplan_bis_voll"})

    def test_a_car_without_the_switch_has_no_full_entity(self):
        entries = [SimpleNamespace(device_id="d", platform="deepal", entity_id="switch.s05_x", unique_id="deepal_car_charge_schedule")]
        with patch.object(plan_health, "er", SimpleNamespace(async_get=lambda hass: SimpleNamespace(entities=SimpleNamespace(values=lambda: entries)))):
            self.assertNotIn("full", plan_health.plan_entities(object(), "d"))

    def test_the_logical_id_maps_to_the_real_translation_key(self):
        const = importlib_util_load("const")
        self.assertEqual(const.translation_key_of("switch.charge_schedule_to_full"), "charge_schedule_full")


def importlib_util_load(name):
    import importlib.util
    path = Path(__file__).resolve().parents[1] / "custom_components/deepal_companion" / (name + ".py")
    spec = importlib.util.spec_from_file_location("dcplan_const_probe", path)
    module = importlib.util.module_from_spec(spec)
    try:
        spec.loader.exec_module(module)
    except ImportError:
        raise unittest.SkipTest("const.py needs Home Assistant")
    return module


class RequestedVsReported(unittest.TestCase):
    def rows(self, schedule, full=None, age=600):
        now = 10_000
        out = [{"time": now - age, "event": "service", "service": "deepal.set_charge_schedule", "data": schedule}]
        if full is not None:
            out.append({"time": now - age + 1, "event": "service", "service": "switch.turn_on" if full else "switch.turn_off", "entities": ["switch.full"], "data": {}})
        return sorted(out, key=lambda r: r["time"], reverse=True), now

    def test_requested_until_full_but_car_reports_an_end(self):
        rows, now = self.rows({"start_time": "23:00", "end_time": "07:00", "enabled": True}, full=True)
        asked = plan_health.requested_plan(rows, {"full": "switch.full"})
        self.assertEqual((asked["until_full"], asked["start"]), (True, "23:00"))
        reported = describe("on", "23:00", "07:00", "off", None, True)
        self.assertEqual(plan_health.compare_requested(asked, reported, now), ["until_full"])

    def test_matching_report_and_young_request_are_not_differences(self):
        rows, now = self.rows({"start_time": "23:00", "end_time": "07:00", "enabled": True})
        asked = plan_health.requested_plan(rows, {})
        self.assertEqual(plan_health.compare_requested(asked, describe(start="23:00", end="07:00"), now), [])
        rows, now = self.rows({"start_time": "22:00", "end_time": "07:00", "enabled": True}, age=30)
        self.assertEqual(plan_health.compare_requested(plan_health.requested_plan(rows, {}), describe(), now), [])

    def test_enabled_start_and_end_differences(self):
        rows, now = self.rows({"start_time": "22:00", "end_time": "06:00", "enabled": False})
        asked = plan_health.requested_plan(rows, {})
        self.assertEqual(plan_health.compare_requested(asked, describe("on", "23:00", "07:00"), now), ["enabled", "start", "end"])

    def test_nothing_requested(self):
        self.assertIsNone(plan_health.requested_plan([], {}))
        self.assertEqual(plan_health.compare_requested(None, describe(), 1), [])


class Health(unittest.TestCase):
    def test_until_full_switch_disagreeing_with_the_car_list_is_a_warning(self):
        plans = [PLAN]
        info = {"plans": plans, "switch": "on", "facts": plan_health.analyse(plans, "on"),
                "plan": describe("on", "23:00", "07:00", "on", plans, True)}
        row = plan_health.plan_checks(info)[0]
        self.assertEqual(row["status"], "warning")
        self.assertIn("Until full", str(row["detail"]))

    def test_agreeing_until_full_is_ok(self):
        plans = [NOEND]
        info = {"plans": plans, "switch": "on", "facts": plan_health.analyse(plans, "on"), "plan": describe("on", "23:00", None, "on", plans, True)}
        row = plan_health.plan_checks(info)[0]
        self.assertEqual(row["status"], "ok")
        self.assertIn("until full", str(row["detail"]))


class FakeUser:
    def __init__(self, admin, allowed):
        self.is_admin = admin
        self.permissions = SimpleNamespace(check_entity=lambda entity, rule: allowed(entity) if callable(allowed) else allowed)


class FakeServices:
    def __init__(self):
        self.calls = []

    async def async_call(self, domain, service, data, blocking=False, context=None):
        self.calls.append((domain, service, data))


def make_hass(states):
    return SimpleNamespace(services=FakeServices(), states=SimpleNamespace(get=lambda entity: states.get(entity)))


ENTITIES = {"switch": "switch.plan", "start": "time.start", "end": "time.end", "full": "switch.full"}
OK_STATES = {"switch.plan": SimpleNamespace(state="on", attributes={}), "time.start": SimpleNamespace(state="23:00:00", attributes={}),
             "time.end": SimpleNamespace(state="07:00:00", attributes={}), "switch.full": SimpleNamespace(state="off", attributes={})}
DATA = {"start_time": "23:00", "end_time": "07:00", "enabled": True}


def run_set(user, data=None, states=None, entities=None):
    hass = make_hass(states if states is not None else OK_STATES)
    info = {"entities": ENTITIES if entities is None else entities}
    with patch.object(plan_health, "plan_info", return_value=info):
        try:
            result = asyncio.run(plan_health.set_plan(hass, object(), user, dict(DATA if data is None else data)))
        except Exception as error:  # noqa: BLE001 - the tests look at the error type
            return error, hass.services.calls
    return result, hass.services.calls


class Permissions(unittest.TestCase):
    """Matrix: administrator, authorized non-admin, unauthorized non-admin, direct request, missing and unavailable entities."""

    def setUp(self):
        names = ("homeassistant", "homeassistant.auth", "homeassistant.auth.permissions", "homeassistant.auth.permissions.const")
        self._saved = {name: sys.modules.get(name) for name in names}
        for name in names:
            sys.modules[name] = sys.modules.get(name) or ModuleType(name)
        sys.modules["homeassistant.auth.permissions.const"].POLICY_CONTROL = "control"

    def tearDown(self):
        for name, old in self._saved.items():
            if old is None:
                sys.modules.pop(name, None)
            else:
                sys.modules[name] = old

    def test_administrator_saves_until_full_without_the_schedule_service(self):
        result, calls = run_set(FakeUser(True, True), {**DATA, "until_full": True})
        self.assertEqual(result, {"ok": True})
        self.assertEqual(calls, [("switch", "turn_on", {"entity_id": "switch.full"})])

    def test_authorized_non_admin_is_allowed_exactly_like_an_administrator(self):
        result, calls = run_set(FakeUser(False, True))
        self.assertEqual(result, {"ok": True})
        self.assertEqual(calls, [("deepal", "set_charge_schedule", {"start_time": "23:00", "end_time": "07:00", "enabled": True})])

    def test_unauthorized_non_admin_sends_nothing(self):
        error, calls = run_set(FakeUser(False, False))
        self.assertIsInstance(error, PermissionError)
        self.assertEqual(calls, [])

    def test_missing_permission_on_one_entity_only_is_refused(self):
        error, calls = run_set(FakeUser(False, lambda entity: entity != "time.end"))
        self.assertIsInstance(error, PermissionError)
        self.assertEqual(calls, [])

    def test_until_full_needs_permission_on_the_full_switch_too(self):
        error, calls = run_set(FakeUser(False, lambda entity: entity != "switch.full"), {**DATA, "until_full": False})
        self.assertIsInstance(error, PermissionError)
        self.assertEqual(calls, [])

    def test_missing_entities_and_unsupported_until_full(self):
        for entities in ({}, {"switch": "switch.plan"}):
            error, calls = run_set(FakeUser(True, True), entities=entities)
            self.assertIsInstance(error, ValueError)
            self.assertEqual(calls, [])
        error, calls = run_set(FakeUser(True, True), {**DATA, "until_full": True}, entities={k: v for k, v in ENTITIES.items() if k != "full"})
        self.assertIsInstance(error, ValueError)
        self.assertEqual(calls, [])

    def test_unavailable_entity_and_locked_plan_send_nothing(self):
        states = {**OK_STATES, "time.end": SimpleNamespace(state="unavailable", attributes={})}
        error, calls = run_set(FakeUser(True, True), states=states)
        self.assertIsInstance(error, ValueError)
        self.assertEqual(calls, [])
        locked = {**OK_STATES, "switch.plan": SimpleNamespace(state="on", attributes={"controllable": False})}
        error, calls = run_set(FakeUser(True, True), states=locked)
        self.assertIsInstance(error, ValueError)
        self.assertEqual(calls, [])

    def test_invalid_input_sends_nothing(self):
        # The minimum is 5 minutes: 4 is invalid, 5 is valid (see test_charge_plan_policy.py).
        for data in ({**DATA, "start_time": "25:00"}, {**DATA, "end_time": "23:04"}, {**DATA, "enabled": "yes"}, {**DATA, "until_full": "x"}):
            error, calls = run_set(FakeUser(True, True), data)
            self.assertIsInstance(error, ValueError, data)
            self.assertEqual(calls, [])

    def _no_end(self, data, entities=None, module=True, fail=False, reply=()):
        """Run a no-end save on an EV (no Until full switch) with a stand-in for Deepal Alternative's schedule function."""
        sent, logged = [], []

        async def fake_set(coordinator, vehicle, start, end, enabled, tz, **kw):
            sent.append((vehicle.car_id, start, end, enabled, tz))
            if fail:
                raise RuntimeError("the car refused the plan")
            return reply
        names = ("custom_components", "custom_components.deepal", "custom_components.deepal.charge_schedule")
        saved = {name: sys.modules.get(name) for name in names}
        for name in names:
            sys.modules[name] = ModuleType(name)
        if module:
            sys.modules[names[2]].async_set_charge_schedule = fake_set
            sys.modules[names[2]].ha_gmt_offset = lambda hass: "GMT+01:00"
        else:
            sys.modules.pop(names[2])
        ev = {k: v for k, v in ENTITIES.items() if k != "full"} if entities is None else entities
        coordinator = SimpleNamespace(vehicles=[SimpleNamespace(car_id="other"), SimpleNamespace(car_id="car")])
        info = {"entities": ev, "coordinator": coordinator, "car_id": "car"}
        runtime = SimpleNamespace(plan_log=SimpleNamespace(add=lambda event, **f: logged.append((event, f))))
        hass = make_hass(OK_STATES)
        try:
            with patch.object(plan_health, "plan_info", return_value=info):
                try:
                    result = asyncio.run(plan_health.set_plan(hass, runtime, FakeUser(True, True), data))
                except Exception as error:  # noqa: BLE001 - the tests look at the error type
                    result = error
        finally:
            for name, old in saved.items():
                if old is None:
                    sys.modules.pop(name, None)
                else:
                    sys.modules[name] = old
        return result, hass.services.calls, sent, logged

    def test_ev_saves_a_plan_with_only_a_start_time(self):
        result, calls, sent, logged = self._no_end({"start_time": "00:10", "enabled": True, "no_end": True})
        self.assertEqual(result, {"ok": True})
        self.assertEqual(calls, [])
        self.assertEqual(sent, [("car", "0010", None, True, "GMT+01:00")])
        self.assertEqual(logged, [("service", {"service": "deepal.set_charge_schedule", "entities": [], "data": {"enabled": True, "start_time": "00:10", "end_time": "", "result": "accepted"}})])

    def test_ev_log_keeps_the_strategy_deepal_reports(self):
        result, _calls, _sent, logged = self._no_end({"start_time": "00:10", "enabled": True, "no_end": True}, reply=("add-plan", "GMT+01:00"))
        self.assertEqual(result, {"ok": True})
        self.assertEqual(logged[0][1]["data"], {"enabled": True, "start_time": "00:10", "end_time": "", "result": "accepted",
                                               "strategy": "add-plan", "time_zone": "GMT+01:00"})

    def test_ev_failed_save_is_logged_as_failed_and_raised(self):
        result, _calls, sent, logged = self._no_end({"start_time": "00:10", "enabled": True, "no_end": True}, fail=True)
        self.assertIsInstance(result, RuntimeError)
        self.assertEqual(len(sent), 1)
        self.assertEqual([(event, fields["data"]["result"]) for event, fields in logged], [("service", "failed")])
        self.assertIn("the car refused the plan", logged[0][1]["data"]["error"])

    def test_ev_no_end_ignores_an_end_time_that_is_too_close(self):
        result, calls, sent, _ = self._no_end({"start_time": "00:10", "end_time": "00:20", "enabled": True, "no_end": True})
        self.assertEqual((result, calls, len(sent)), ({"ok": True}, [], 1))

    def test_ev_switching_an_endless_plan_off_uses_the_schedule_service(self):
        result, calls, sent, _ = self._no_end({"start_time": "23:00", "enabled": False, "no_end": True})
        self.assertEqual(result, {"ok": True})
        self.assertEqual(calls, [("deepal", "set_charge_schedule", {"start_time": "23:00", "end_time": "07:00", "enabled": False})])
        self.assertEqual(sent, [])

    def test_no_end_is_refused_on_a_car_with_the_until_full_switch(self):
        result, calls, sent, _ = self._no_end({"start_time": "23:00", "enabled": True, "no_end": True}, entities=ENTITIES)
        self.assertIsInstance(result, ValueError)
        self.assertEqual(str(result), "This car uses the Until full switch instead.")
        self.assertEqual((calls, sent), ([], []))

    def test_no_end_needs_a_start_time_and_a_deepal_that_supports_it(self):
        result, calls, sent, _ = self._no_end({"start_time": "", "enabled": True, "no_end": True})
        self.assertIsInstance(result, ValueError)
        self.assertEqual((calls, sent), ([], []))
        result, calls, sent, _ = self._no_end({"start_time": "23:00", "enabled": True, "no_end": True}, module=False)
        self.assertIsInstance(result, ValueError)
        self.assertIn("Deepal Alternative", str(result))

    def test_plan_access_reports_the_rule_for_the_buttons(self):
        info = {"entities": ENTITIES}
        with patch.object(plan_health, "plan_info", return_value=info):
            self.assertTrue(plan_health.plan_access(object(), FakeUser(False, True))["can_control"])
            denied = plan_health.plan_access(object(), FakeUser(False, False))
            self.assertEqual((denied["can_control"], denied["reason"], denied["admin"]), (False, "permission", False))
        with patch.object(plan_health, "plan_info", return_value=None):
            self.assertIsNone(plan_health.plan_access(object(), FakeUser(True, True))["can_control"])
        with patch.object(plan_health, "plan_info", return_value={"entities": {"switch": "switch.plan"}}):
            self.assertEqual(plan_health.plan_access(object(), FakeUser(True, True))["reason"], "entities")


class FakeAlternative:
    """Deepal Alternative 1.9.2-b8 on an S05 PHEV, as far as these saves use it (switch.py, time.py, charge_schedule.py).
    "car" lists the plan commands that would reach the car: ("add", start, end) and ("delete",)."""

    def __init__(self, on, start, end, stale_disabled=False, fail=None):
        self.on, self.start, self.end, self.stale, self.fail = on, start, end, stale_disabled, fail
        self.calls, self.car = [], []

    def get(self, entity):
        value = {"switch.plan": "on" if self.on else "off", "switch.full": "on" if self.end is None else "off",
                 "time.start": self.start + ":00", "time.end": self.end + ":00" if self.end else "unknown"}.get(entity)
        return None if value is None else SimpleNamespace(state=value, attributes={})

    def _add(self, start, end):
        self.car.append(("add", start, end))
        self.on, self.start, self.end = True, start, end

    async def async_call(self, domain, service, data, blocking=False, context=None):
        self.calls.append((domain, service, data))
        if self.fail == (domain, service):
            raise RuntimeError("the car refused the plan")
        if (domain, service) == ("time", "set_value"):
            start = data["time"][:5]
            if self.on:
                self._add(start, self.end)
            elif self.stale:  # a disabled generated plan: it is deleted and the chosen start is not kept
                self.car.append(("delete",))
                self.stale = False
            else:  # nothing is sent; the start is only remembered
                self.start = start
        elif (domain, service) == ("switch", "turn_on"):  # the Until full switch
            self._add(self.start, None)
        else:
            self.on = data["enabled"]
            if data["enabled"]:
                self._add(data["start_time"], data["end_time"])
            else:
                self.car.append(("delete",))


class SaveUntilFull(unittest.TestCase):
    """The exact Home Assistant calls of an Until full save: no schedule service, no end time, no fixed window."""
    TURN_ON = ("switch", "turn_on", {"entity_id": "switch.full"})
    SET_14 = ("time", "set_value", {"entity_id": "time.start", "time": "14:00:00"})
    PAYLOAD = {"start_time": "14:00", "end_time": "", "enabled": True, "until_full": True}  # what the card sends

    def save(self, fake, payload=None, expect_error=False):
        logged = []
        runtime = SimpleNamespace(plan_log=SimpleNamespace(add=lambda event, **f: logged.append(f)))
        hass = SimpleNamespace(services=fake, states=SimpleNamespace(get=fake.get))
        saved = {n: sys.modules.get(n) for n in ("homeassistant.auth.permissions.const",)}
        const = ModuleType("homeassistant.auth.permissions.const")
        const.POLICY_CONTROL = "control"
        sys.modules["homeassistant.auth.permissions.const"] = const
        try:
            with patch.object(plan_health, "plan_info", return_value={"entities": ENTITIES}):
                try:
                    result = asyncio.run(plan_health.set_plan(hass, runtime, FakeUser(True, True), dict(payload or self.PAYLOAD)))
                except RuntimeError as error:
                    self.assertTrue(expect_error)
                    result = error
        finally:
            for name, old in saved.items():
                if old is None:
                    sys.modules.pop(name, None)
                else:
                    sys.modules[name] = old
        return result, fake, logged

    def check(self, fake, calls, car):
        result, fake, logged = self.save(fake)
        self.assertEqual(result, {"ok": True})
        self.assertEqual(fake.calls, calls)
        self.assertEqual(fake.car, car)
        self.assertEqual((fake.on, fake.start, fake.end), (True, "14:00", None))
        self.assertEqual(logged[-1]["service"], "deepal_companion.plan_set")
        self.assertEqual(logged[-1]["data"], {**self.PAYLOAD, "result": "accepted"})

    def test_plan_on_and_already_until_full_with_a_new_start(self):
        self.check(FakeAlternative(True, "23:00", None), [self.SET_14], [("add", "14:00", None)])

    def test_plan_on_and_already_until_full_saved_again(self):
        self.check(FakeAlternative(True, "14:00", None), [self.TURN_ON], [("add", "14:00", None)])

    def test_plan_off_is_one_command_to_the_car(self):
        for end in (None, "07:00"):  # already Until full, and switching a fixed plan to Until full
            self.check(FakeAlternative(False, "23:00", end), [self.SET_14, self.TURN_ON], [("add", "14:00", None)])
        self.check(FakeAlternative(False, "14:00", None), [self.TURN_ON], [("add", "14:00", None)])

    def test_fixed_plan_on_becomes_until_full(self):
        self.check(FakeAlternative(True, "14:00", "22:00"), [self.TURN_ON], [("add", "14:00", None)])
        self.check(FakeAlternative(True, "23:00", "07:00"), [self.TURN_ON, self.SET_14],
                   [("add", "23:00", None), ("add", "14:00", None)])

    def test_a_start_that_did_not_stick_is_sent_again_and_no_end_is_ever_written(self):
        self.check(FakeAlternative(False, "23:00", None, stale_disabled=True), [self.SET_14, self.TURN_ON, self.SET_14],
                   [("delete",), ("add", "23:00", None), ("add", "14:00", None)])

    def test_a_failed_save_is_raised_and_logged_as_failed(self):
        result, fake, logged = self.save(FakeAlternative(False, "14:00", None, fail=("switch", "turn_on")), expect_error=True)
        self.assertIsInstance(result, RuntimeError)
        self.assertEqual((fake.on, fake.car), (False, []))
        self.assertEqual([row["data"]["result"] for row in logged], ["failed"])

    def test_fixed_and_disabling_saves_still_use_the_schedule_service(self):
        for payload, sent in (({"start_time": "23:00", "end_time": "07:00", "enabled": True, "until_full": False}, ("23:00", "07:00", True)),
                              ({"start_time": "14:00", "end_time": "", "enabled": False, "until_full": True}, ("14:00", "22:00", False))):
            result, fake, _ = self.save(FakeAlternative(True, "14:00", None), payload)
            self.assertEqual(result, {"ok": True})
            self.assertEqual(fake.calls, [("deepal", "set_charge_schedule", dict(zip(("start_time", "end_time", "enabled"), sent)))])


class EntityMapping(unittest.TestCase):
    """The time entity and its sensor share a unique id suffix; the time entity is the one to use and watch."""

    def found(self, entity_ids):
        entries = [SimpleNamespace(device_id="d", platform="deepal", entity_id=e, unique_id="deepal_c" + u) for e, u in entity_ids]
        with patch.object(plan_health, "er", SimpleNamespace(async_get=lambda hass: SimpleNamespace(entities=SimpleNamespace(values=lambda: entries)))):
            return plan_health.plan_entities(object(), "d")

    def test_time_wins_over_sensor_in_either_order_and_the_sensor_is_only_a_fallback(self):
        pair = [("sensor.a_start", "_charge_schedule_start"), ("time.a_start", "_charge_schedule_start")]
        self.assertEqual(self.found(pair), {"start": "time.a_start"})
        self.assertEqual(self.found(pair[::-1]), {"start": "time.a_start"})
        self.assertEqual(self.found(pair[:1]), {"start": "sensor.a_start"})

    def test_a_time_change_is_logged_once_with_its_value(self):
        log = plan_health.PlanLog(SimpleNamespace(hass=None, vehicle="car"))
        log.tracked = ("time.a_start",)
        log._service(SimpleNamespace(data={"domain": "time", "service": "set_value",
                                           "service_data": {"entity_id": "time.a_start", "time": "13:00:00"}}))
        self.assertEqual([(r["service"], r["data"]["time"]) for r in log.rows], [("time.set_value", "13:00:00")])


class SupersededRequests(unittest.TestCase):
    ENT = {"switch": "switch.plan", "full": "switch.full", "start": "time.start", "end": "time.end"}

    def asked(self, *later, save=True):
        rows = [{"time": 100, "event": "service", "service": "deepal_companion.plan_set",
                 "data": {"enabled": True, "start_time": "13:00", "end_time": "", "until_full": True}}] if save else []
        for i, (service, entity, data) in enumerate(later):
            rows.append({"time": 101 + i, "event": "service", "service": service, "entities": [entity], "data": data})
        return plan_health.requested_plan(rows[::-1], self.ENT)

    def differs(self, asked, *view):
        return plan_health.compare_requested(asked, describe(*view), 10_000)

    def test_a_later_switch_off_replaces_the_old_request(self):
        asked = self.asked(("switch.turn_off", "switch.plan", {}))
        self.assertEqual((asked["enabled"], asked["start"], asked["until_full"], asked["time"]), (False, None, None, 101))
        self.assertEqual(self.differs(asked, "off", "14:00", None, "on", None, True), [])

    def test_a_later_start_change_replaces_the_old_start(self):
        asked = self.asked(("time.set_value", "time.start", {"time": "14:00:00"}))
        self.assertEqual(asked["start"], "14:00")
        self.assertEqual(self.differs(asked, "on", "14:00", None, "on", None, True), [])

    def test_a_real_difference_is_still_reported(self):
        self.assertEqual(self.differs(self.asked(), "off", "14:00", None, "on", None, True), ["enabled", "start"])
        asked = self.asked(("switch.turn_off", "switch.plan", {}), ("switch.turn_on", "switch.plan", {}), save=False)
        self.assertEqual(self.differs(asked, "off", "14:00", None, "on", None, True), ["enabled"])

    def test_calls_for_other_entities_change_nothing(self):
        self.assertEqual(self.asked(("switch.turn_off", "switch.other", {}))["time"], 100)
        self.assertIsNone(self.asked(("switch.turn_off", "switch.other", {}), save=False))


if __name__ == "__main__":
    unittest.main()
