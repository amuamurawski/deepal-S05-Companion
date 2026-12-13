"""One canonical custom date range: local calendar dates in the Home Assistant zone.

The frontend sends two calendar days (``YYYY-MM-DD``). Both are inclusive. The resolver returns the
inclusive start (the beginning of the From day) and the exclusive end (the beginning of the day after
To), as epoch seconds, so every consumer queries the same window. Calendar arithmetic is done in the
configured zone, never with fixed 24-hour steps, so DST changes, leap days, month and year boundaries
and same-day ranges all resolve correctly.
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

# One year of calendar days: the application's own limit, kept here so every consumer shares it. Home Assistant's
# `history/history_during_period` has no server-side day limit (its recorder keeps `purge_keep_days`, 10 by default,
# so older days are usually gone anyway); the limit exists because the chart, the two period reads
# (charging_dashboard, expenses_get) and the calendars are bounded together and stay predictable. A range is refused
# above it, never shortened.
MAX_DAYS = 366


class RangeError(ValueError):
    """A custom range the backend refuses. The message is a fallback; the card validates first."""


def _day(value):
    if not isinstance(value, str) or len(value) != 10:
        raise RangeError("Select both dates.")
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise RangeError("Select both dates.") from None


def resolve(from_value, to_value, time_zone, now=None):
    """Resolve two inclusive calendar days into one half-open epoch-seconds window."""
    try:
        zone = ZoneInfo(time_zone) if isinstance(time_zone, str) and time_zone else None
    except (KeyError, ValueError):
        zone = None
    if zone is None:
        raise RangeError("The Home Assistant time zone is not available.")
    first, last = _day(from_value), _day(to_value)
    if last < first:
        raise RangeError("The end date is before the start date.")
    today = (now.astimezone(zone) if isinstance(now, datetime) else (now or datetime.now(zone))).date()
    if first > today or last > today:
        raise RangeError("Future dates are not available.")
    days = (last - first).days + 1
    if days > MAX_DAYS:
        raise RangeError("The date range is too long.")
    start = datetime.combine(first, time.min, zone)
    end = datetime.combine(last + timedelta(days=1), time.min, zone)
    return {
        "from": first.isoformat(),
        "to": last.isoformat(),
        "start": int(start.timestamp()),
        "end": int(end.timestamp()),
        "days": days,
    }
