"""Collection health: the silent-group thresholds and the failure alert's problems (`PHASE_5.md`
points 9 B and 10 A; DECISIONS.md #78 W5b, #471). Pure: records in, problems out; nothing written.
The bot sends what this finds (`telegram/bot.py`); the digest lists it (`telegram/digest.py`).

**Silent groups (point 9 B).** A group's alert threshold, in counted runs (successful runs in which
it returned zero rows, `GroupWatermark.consecutive_failures`; the quiet hours run nothing and count
nothing): its longest silence in the stored posts (the gap between two consecutive `posted_at`,
outside the quiet hours) in intervals, times `SILENCE_FACTOR`, never below `MIN_SILENT_RUNS`. A
group is *suspect* from half its threshold (the digest names it) and *silent* at it (an alert).

**Problems (point 10 A)**, each with a key: one alert per episode, again only when it clears and
comes back (the bot keeps the keys).
- `failed_runs`: the newest `MAX_FAILED` finished runs all failed;
- `facebook_paused` in its place when each of them reached Apify (#539, `schedule.facebook_pause`):
  the scheduler starts no scheduled Facebook run until a "run now" succeeds (#541). One alert for
  the pause, in Ron's words (`PAUSED_LINE`): its key stays while it holds; no `no_run` while it
  holds; and `run_now_failed:<run_id>`, one alert per "run now" that failed while the pause
  already held (#541), with its reason;
- `no_run`: no run started for two intervals of active time (the scheduler dead or stuck), or
  `stuck:<run_id>`: a record `running` for longer than `STUCK_AFTER`;
- `pending`: a canonical post pending classification for more than `PENDING_AFTER`;
- `silent:<group_id>`: a group at its threshold.

**Two sources (`PHASE_6.md` §6.6; DECISIONS.md #530):** `failed_runs` and `no_run` read Facebook's
runs only. Yad2's own: `yad2_failed`, its newest finished run failed (a block or any failure), one
problem until a Yad2 run succeeds; `yad2_no_run`, no Yad2 run started for two of its intervals of
its own active time, only while Yad2 is on. No "no run" is judged while a run is in progress (one at
a time, #140: the other source waits for it); `stuck` reads the newest run of either source.
"""

import math
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from tlv_hunter.contracts.group_watermark import GroupWatermark
from tlv_hunter.contracts.run_record import RunRecord
from tlv_hunter.schedule import PAUSE_AFTER, PAUSED_LINE, Rhythm, active_time, facebook_pause

MIN_SILENT_RUNS = 48  # about a day of active hours at 30 minutes
SILENCE_FACTOR = 1.5
MAX_FAILED = PAUSE_AFTER
STUCK_AFTER = timedelta(minutes=90)  # a run's deadline (5 min) and its photos (30 min), and more
PENDING_AFTER = timedelta(hours=2)
LONGEST_GAPS = 5  # the longest raw gaps measured in active time


@dataclass(frozen=True)
class Problem:
    key: str
    text: str


@dataclass(frozen=True)
class GroupSilence:
    group_id: str
    runs: int
    threshold: int
    name: str | None = None
    """The group's name from the config, when it has one."""

    @property
    def label(self) -> str:
        """What Ron reads: the name, else the id."""
        return self.name or self.group_id

    @property
    def silent(self) -> bool:
        return self.runs >= self.threshold

    @property
    def suspect(self) -> bool:
        return self.runs * 2 >= self.threshold


def silent_threshold(posted: Iterable[datetime], rhythm: Rhythm, zone: ZoneInfo) -> int:
    """Point 9 B for one group, from its stored publications."""
    times = sorted(posted)
    gaps = sorted((b - a, a, b) for a, b in zip(times, times[1:], strict=False))
    longest = max(
        (active_time(a, b, rhythm, zone) for _, a, b in gaps[-LONGEST_GAPS:]),
        default=timedelta(0),
    )
    runs = math.ceil(longest / rhythm.interval * SILENCE_FACTOR)
    return max(MIN_SILENT_RUNS, runs)


def silences(
    watermarks: Sequence[GroupWatermark],
    posted_by_group: Mapping[str, Sequence[datetime]],
    rhythm: Rhythm,
    zone: ZoneInfo,
    names: Mapping[str, str] | None = None,
) -> list[GroupSilence]:
    return [
        GroupSilence(
            group_id=record.group_id,
            runs=record.consecutive_failures,
            threshold=silent_threshold(posted_by_group.get(record.group_id, ()), rhythm, zone),
            name=(names or {}).get(record.group_id),
        )
        for record in sorted(watermarks, key=lambda r: r.group_id)
    ]


def problems(
    runs: Sequence[RunRecord],
    rhythm: Rhythm,
    zone: ZoneInfo,
    now: datetime,
    pending_since: Iterable[datetime],
    groups: Sequence[GroupSilence],
    yad2: Rhythm | None = None,
    facebook_runs: Sequence[RunRecord] | None = None,
) -> list[Problem]:
    """`runs` newest first, both sources. `yad2` is Yad2's rhythm, `None` while Yad2 is off.
    `facebook_runs`, Facebook's newest runs read on their own (so Yad2's runs during a pause do not
    push them out of `runs`); `None`: Facebook's among `runs`. What stands now, each with its
    episode's key."""
    found: list[Problem] = []
    facebook = (
        list(facebook_runs)
        if facebook_runs is not None
        else [run for run in runs if run.source == "facebook"]
    )
    finished = [run for run in facebook if run.status != "running"]
    newest = finished[:MAX_FAILED]
    pause = facebook_pause(facebook)
    if pause is not None:
        found.append(
            Problem(
                "facebook_paused",
                f"{PAUSED_LINE} ({MAX_FAILED} ריצות ברצף נכשלו אחרי שהגיעו ל-Apify. "
                f"האחרונה: {pause.failure_kind or ''})",
            )
        )
        # The newest finished run, a "run now" that failed while the pause already held.
        if pause.trigger == "manual" and facebook_pause(finished[1:]) is not None:
            found.append(
                Problem(
                    f"run_now_failed:{pause.run_id}",
                    f"ההרצה הידנית נכשלה: {pause.failure_kind or ''}. {PAUSED_LINE}",
                )
            )
    elif len(newest) == MAX_FAILED and all(run.status == "failed" for run in newest):
        found.append(
            Problem(
                "failed_runs",
                f"{MAX_FAILED} ריצות איסוף אחרונות נכשלו. האחרונה: {newest[0].failure_kind or ''}",
            )
        )
    yad2_runs = [run for run in runs if run.source == "yad2"]
    yad2_finished = next((run for run in yad2_runs if run.status != "running"), None)
    if yad2_finished is not None and yad2_finished.status == "failed":
        found.append(
            Problem("yad2_failed", f"ריצת האיסוף של יד2 נכשלה: {yad2_finished.failure_kind or ''}")
        )
    if runs:
        last = runs[0]
        if last.status == "running":
            if now - last.started_at > STUCK_AFTER:
                minutes = int((now - last.started_at).total_seconds() // 60)
                found.append(Problem(f"stuck:{last.run_id}", f"ריצת איסוף רצה כבר {minutes} דקות."))
        else:
            if pause is None and facebook and _overdue(facebook[0], rhythm, zone, now):
                found.append(
                    Problem("no_run", "לא התחילה ריצת איסוף כבר שני מרווחים: המתזמן לא רץ?")
                )
            if yad2 is not None and yad2_runs and _overdue(yad2_runs[0], yad2, zone, now):
                found.append(
                    Problem("yad2_no_run", "לא התחילה ריצת יד2 כבר שני מרווחים: המתזמן לא רץ?")
                )
    waiting = [moment for moment in pending_since if now - moment > PENDING_AFTER]
    if waiting:
        found.append(
            Problem(
                "pending",
                f"{len(waiting)} מודעות ממתינות לסיווג יותר משעתיים: הסיווג נכשל?",
            )
        )
    for group in groups:
        if group.silent:
            found.append(
                Problem(
                    f"silent:{group.group_id}",
                    f"הקבוצה {group.label} לא החזירה אף פוסט ב-{group.runs} ריצות "
                    f"(הסף {group.threshold}).",
                )
            )
    return found


def _overdue(last: RunRecord, rhythm: Rhythm, zone: ZoneInfo, now: datetime) -> bool:
    return active_time(last.started_at, now, rhythm, zone) > 2 * rhythm.interval
