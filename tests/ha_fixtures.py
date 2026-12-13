"""One set of Home Assistant doubles for the Python tests (DR-11).

Each test module used to install its own `homeassistant` modules. A module imported later could replace the
module object of an earlier one and remove `now`, `utcnow`, `as_local` or a permission constant, so a test
passed alone and failed in a combined run. Every installer now uses `stub()`: it reuses the module that
already exists and only sets the attributes it names. `install_defaults()` adds the small surface that every
module may rely on, whatever the import order.

`snapshot()` and `restore()` are for a test that changes a global on purpose: take the snapshot in setUp and
restore it in tearDown, or add `restore(saved)` to the cleanup list.

Nothing here imports Home Assistant. The tests never run against a real Home Assistant instance.
"""
from __future__ import annotations

import sys
import types
from datetime import datetime, timezone

CREATED = []  # names this helper created, oldest first


def stub(name, **values):
    """The module `name` in sys.modules, with these attributes set.

    Additive: a module that already exists is reused and an attribute that another module set stays, unless
    this call names it. A later module therefore cannot remove a helper an earlier module needs.
    """
    module = sys.modules.get(name)
    if module is None:
        module = types.ModuleType(name)
        module.__path__ = []
        sys.modules[name] = module
        CREATED.append(name)
    for key, value in values.items():
        setattr(module, key, value)
    return module


def defaults(name, **values):
    """A module with these attributes, set only where they are missing.

    `install_defaults()` uses this so a double that a module installed first (for example a recorder of
    registered WebSocket commands) is never replaced by the generic default.
    """
    module = stub(name)
    for key, value in values.items():
        if not hasattr(module, key):
            setattr(module, key, value)
    return module


def _now():
    return datetime.now(timezone.utc)


def _parse(text):
    return datetime.fromisoformat(str(text).replace("Z", "+00:00"))


def install_defaults():
    """The Home Assistant surface shared by the Python tests. Idempotent and independent of import order."""
    defaults("homeassistant")
    defaults("homeassistant.auth")
    defaults("homeassistant.auth.permissions")
    defaults("homeassistant.auth.permissions.const", POLICY_READ="read", POLICY_CONTROL="control")
    defaults("homeassistant.core", callback=lambda fn: fn)
    defaults("homeassistant.helpers")
    defaults("homeassistant.helpers.entity_registry",
             async_get=lambda hass: getattr(hass, "registry", None),
             async_entries_for_device=lambda registry, device_id, include_disabled_entities=False: [
                 entry for entry in getattr(registry, "entities", {}).values()
                 if getattr(entry, "device_id", None) == device_id])
    defaults("homeassistant.helpers.dispatcher",
             async_dispatcher_connect=lambda *args: (lambda: None), async_dispatcher_send=lambda *args: None)
    defaults("homeassistant.helpers.event", async_track_state_change_event=lambda *args: (lambda: None),
             async_call_later=lambda *args: (lambda: None), async_track_time_interval=lambda *args: (lambda: None))
    defaults("homeassistant.components")
    defaults("homeassistant.components.websocket_api", async_register_command=lambda hass, fn: None)
    defaults("homeassistant.util")
    dt = defaults("homeassistant.util.dt", now=_now, utcnow=_now, as_local=lambda value: value, parse_datetime=_parse)
    util = sys.modules["homeassistant.util"]
    if getattr(util, "dt", None) is None:
        util.dt = dt
    else:
        dt = util.dt
    return dt


def snapshot():
    """sys.modules, the number of modules this helper created, and the attributes of every Home Assistant double."""
    return (dict(sys.modules), len(CREATED),
            {name: dict(module.__dict__) for name, module in sys.modules.items() if name.startswith("homeassistant")})


def restore(saved):
    """Put the doubles back exactly: drop the ones added after the snapshot and reset the attributes of the rest.

    Only `homeassistant*` modules are touched, so a module the standard library imports during the test is kept.
    """
    modules, created, attributes = saved
    for name in [name for name in sys.modules if name not in modules and name.startswith("homeassistant")]:
        del sys.modules[name]
    del CREATED[created:]
    sys.modules.update(modules)
    for name, values in attributes.items():
        module = sys.modules.get(name)
        if module is not None:
            module.__dict__.update(values)
