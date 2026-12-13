"""Every Python test module sees the same Home Assistant doubles, alone and in a combined run (DR-11).

The check is real rather than assumed: fresh interpreters import the modules that used to replace each other
in several orders, then the driver reports whether `now`, `utcnow`, `as_local`, `parse_datetime` or
POLICY_CONTROL went missing. A second class proves the guard itself (additive stub, restore).
"""
import subprocess
import sys
import unittest
from pathlib import Path

from ha_fixtures import install_defaults, restore, snapshot, stub

TESTS = Path(__file__).resolve().parent

ORDERINGS = [
    ("test_api", "test_lifecycle", "test_notifications", "test_preconditioning"),
    ("test_preconditioning", "test_notifications", "test_lifecycle", "test_api"),
    ("test_notifications", "test_api", "test_preconditioning", "test_lifecycle"),
    ("test_lifecycle", "test_api"),
]

DRIVER = """
import importlib
for name in {order!r}:
    importlib.import_module(name)
from homeassistant.util import dt
from homeassistant.auth.permissions import const
missing = [key for key in ("now", "utcnow", "as_local", "parse_datetime") if not hasattr(dt, key)]
if not hasattr(const, "POLICY_CONTROL"):
    missing.append("POLICY_CONTROL")
print("MISSING:" + ",".join(missing))
"""


class CombinedRuns(unittest.TestCase):
    def test_every_import_order_keeps_the_shared_surface(self):
        for order in ORDERINGS:
            with self.subTest(order=order):
                found = subprocess.run([sys.executable, "-c", DRIVER.format(order=order)], cwd=str(TESTS),
                                       capture_output=True, text=True, timeout=180)
                self.assertEqual(found.returncode, 0, found.stderr[-3000:])
                self.assertEqual(found.stdout.strip().splitlines()[-1], "MISSING:",
                                 "an import order removed a helper: " + found.stdout)


class GuardItself(unittest.TestCase):
    def test_stub_keeps_an_attribute_another_module_set(self):
        install_defaults()
        dt = stub("homeassistant.util.dt", parse_datetime=lambda text: text)
        self.assertTrue(callable(dt.now))
        self.assertTrue(callable(dt.utcnow))

    def test_restore_puts_the_doubles_back(self):
        install_defaults()
        saved = snapshot()
        try:
            stub("homeassistant.util.dt", now=None)
            self.assertIsNone(sys.modules["homeassistant.util.dt"].now)
        finally:
            restore(saved)
        self.assertTrue(callable(sys.modules["homeassistant.util.dt"].now))


if __name__ == "__main__":
    unittest.main()
