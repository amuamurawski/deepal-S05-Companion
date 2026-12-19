"""The backend answers the browser tests show. Each case below is run through the real backend code and compared with the JSON
fixture the browser tests load, so a browser test never works out a deadline or a total by itself.

After a deliberate backend change: WRITE_FIXTURES=1 python -m unittest discover -s tests -p test_ui_contracts.py"""
import asyncio
import importlib
import json
import os
import types
import unittest
from datetime import date, datetime, timezone
from pathlib import Path
from unittest.mock import patch

import test_maintenance as maint
from test_lifecycle import integration  # noqa: F401 - installs the Home Assistant doubles and loads the runtime package

runtime_module = importlib.import_module("companion_lifecycle.runtime")
pricing = importlib.import_module("companion_lifecycle.pricing")
refuel = importlib.import_module("companion_lifecycle.refuel")
FIXTURES = Path(__file__).resolve().parent / "fixtures"


def ms(year, month, day, hour=0):
    return int(datetime(year, month, day, hour, tzinfo=timezone.utc).timestamp() * 1000)


def charge(month, day, cost, energy=None, free=None, estimated=False, year=2026):
    start = ms(year, month, day, 10)
    return {"s": start, "e": start + 3600000, "live": False, "kwh": energy,
            "pricing": {"cost": cost, "energy": energy, "free": cost == 0 if free is None else free, "cost_estimated": estimated}}


def fill(month, day, total, currency="EUR"):
    return {"id": f"r{month}-{day}", "t": ms(2026, month, day, 9), "litres": 30, "total": total, "currency": currency, "status": "recorded", "deleted": None}


JAN, FEB, MAR = ms(2026, 1, 1), ms(2026, 2, 1), ms(2026, 3, 1)
MIXED = [charge(1, 3, 2.5), charge(1, 4, 1)]
MARKS = [charge(1, 2, 2, 6, estimated=True), charge(1, 3, 1, 6), charge(1, 9, 4, 6), charge(1, 16, 0, 6, True), charge(1, 23, None, 6),
         charge(1, 24, 3, 6, estimated=True), charge(1, 30, 0, 6, False)]
FREE = [charge(1, 3, 0, 12.4), charge(1, 9, 0, 7.6)]
END = ms(2026, 12, 1)


def weekly(days):
    """One paid charge per week, counted back from END."""
    rows = []
    for index in range(days // 7):
        start = END - (index * 7 + 3) * 86400000
        rows.append({"s": start, "e": start + 3600000, "live": False, "kwh": 4, "pricing": {"cost": 1, "energy": 4, "free": False, "cost_estimated": False}})
    return rows


# name: (start, end, charges, refuellings or None for an electric car, odometer distance)
COSTS = {
    "per_km": (JAN, FEB, MIXED, [fill(1, 5, 50)], 500), "per_km_unpriced": (JAN, FEB, [charge(1, 3, 2.5), charge(1, 4, None)], None, 500),
    "per_km_estimated": (JAN, FEB, [charge(1, 3, 2, estimated=True)], None, 100), "per_km_free": (JAN, FEB, [charge(1, 3, 0)], None, 100),
    "per_km_short": (JAN, FEB, [charge(1, 3, 2.5)], None, 0.4), "per_km_standing": (JAN, FEB, [charge(1, 3, 2.5)], None, 0),
    "both": (JAN, FEB, [*MIXED, charge(1, 10, 0), charge(1, 30, None)], [fill(1, 5, 50)], None),
    "unpriced": (JAN, FEB, [charge(1, 3, None)], [fill(1, 5, None)], 100), "foreign": (JAN, FEB, [charge(1, 3, 2.5)], [fill(1, 5, 50, "GBP")], 100),
    "ev": (JAN, FEB, [charge(1, 3, 2.5)], None, None), "february": (FEB, MAR, [charge(2, 3, 1)], None, None), "empty": (JAN, FEB, [], None, 100),
    "marks_ev": (JAN, FEB, MARKS, None, None), "marks_phev": (JAN, FEB, MARKS, [fill(1, 2, 50, "GBP")], None),
    "free": (JAN, FEB, FREE, None, None), "free_and_fuel": (JAN, FEB, FREE, [fill(1, 5, 50)], None), "free_and_foreign_fuel": (JAN, FEB, FREE, [fill(1, 5, 50, "GBP")], None),
    "free_and_unpriced": (JAN, FEB, [charge(1, 3, 0), charge(1, 4, None)], None, None),
    **{f"days_{n}": (END - n * 86400000, END, weekly(n), None, None) for n in (30, 90, 180, 366)},
}


def cost_case(start, end, charges, fills, distance):
    async def rows():
        return charges
    car = types.SimpleNamespace(_summary_revision=0, _dashboard_cache=None, priced_sessions=rows, _in_dashboard_window=runtime_module.VehicleRuntime._in_dashboard_window)
    with patch.object(runtime_module.dt_util, "as_local", lambda value: value, create=True):
        dashboard = asyncio.run(runtime_module.VehicleRuntime.charging_dashboard(car, start / 1000, (end - 1) / 1000))
    expenses = pricing.expense_summary(dashboard["period"], dashboard["chart_rows"], fills or [], start, end - 1, timezone.utc, "EUR", fills is not None, distance)
    expenses.pop("days")  # the Costs tab does not read the daily list
    return {"start": start, "end": end, "charges": charges, "expenses": expenses,
            "fuel": None if fills is None else {"available": True, "currency": "EUR", "rows": fills, "summary": refuel.summarise(fills, "EUR")}}


# name: (hybrid, odometer, drive, today, first service baseline, item settings, service records)
NEW = {"mode": "new", "date": "2026-07-13", "km": 0, "completed": []}
MAINTENANCE = {
    "on_track": (True, 3226, "2wd", date(2026, 12, 14), NEW, {}, []),
    "due_soon": (True, 19400, "2wd", date(2026, 12, 14), NEW, {}, []),
    "overdue": (True, 20350, "2wd", date(2027, 8, 1), NEW, {}, []),
    "awd_electric": (False, 3226, "awd", date(2026, 12, 14), NEW, {}, []),
    "no_odometer": (False, None, "2wd", date(2026, 12, 14), NEW, {}, []),
    "after_a_service": (True, 14000, "2wd", date(2027, 5, 1), NEW, {"tyres": {"months": 6}, "handbrake": {"enabled": False}},
                        [{"id": "s1", "date": "2027-04-20", "km": 13500, "items": [{"id": "engine_oil", "action": "replaced"}, {"id": "engine_oil_filter", "action": "replaced"}]}]),
    "setup_required": (False, 3226, "2wd", date(2026, 12, 14), {"mode": None, "date": None, "km": None, "completed": []}, {}, []),
}


def maintenance_case(hybrid, odometer, drive, today, initial, items, records):
    mgr, runtime = maint.manager(fuel=hybrid, odo=odometer, drive=drive, today=today)
    if odometer is None:
        runtime.states.pop("sensor.odo")
    mgr.config = maint.m.clean_config({"initial": initial, "items": items})
    mgr.records = records
    return {"view": mgr.view(), "card": mgr.card()}


def build():
    note = "Written by tests/test_ui_contracts.py from the real backend code; never edit by hand."
    return {"cost_timeline_contract.json": {"note": note, **{name: cost_case(*case) for name, case in COSTS.items()}},
            "maintenance_contract.json": {"note": note, **{name: maintenance_case(*case) for name, case in MAINTENANCE.items()}}}


class ContractTests(unittest.TestCase):
    maxDiff = None

    def test_the_browser_fixtures_are_the_backend_answers(self):
        for name, content in build().items():
            path, content = FIXTURES / name, json.loads(json.dumps(content))
            if os.environ.get("WRITE_FIXTURES"):
                path.write_text(json.dumps(content, ensure_ascii=False, separators=(",", ":")).replace('},"', '},\n"') + "\n", encoding="utf-8", newline="\n")
            self.assertEqual(json.loads(path.read_text(encoding="utf-8")), content, name)

    def test_cost_per_km_is_only_given_for_a_complete_total(self):
        cases = {name: cost_case(*case)["expenses"]["total"] for name, case in COSTS.items()}
        self.assertAlmostEqual(cases["per_km"]["cost_per_km"], 53.5 / 500)
        self.assertEqual(cases["per_km_free"]["cost_per_km"], 0)  # a confirmed free period is a real zero
        for name in ("per_km_unpriced", "per_km_short", "per_km_standing", "unpriced", "foreign", "empty", "ev"):
            self.assertIsNone(cases[name]["cost_per_km"], name)
        self.assertIsNone(cases["foreign"]["amount"])


if __name__ == "__main__":
    unittest.main()
