"""The scheduler (DECISIONS.md #454, #61; `PHASE_5.md` points 1, 6, 8): the settings read from the
store at every pass (the first row written from the `.env`), the rolling rhythm, "run now", run_once
then classify_pending then settle_costs serially (#140), retention once a night inside the quiet
hours (a dry run unless `RETENTION_APPLY=yes`), 3 failed collections logged, a stop that lets the
running command finish, and the log in `measure_day.sh`'s form. A fake run store, runner, clock and
stop: no process starts, nothing sleeps. The fake `run_once` writes its run's record, as the real
one does.
"""

import io
from collections.abc import Callable, Sequence
from datetime import UTC, datetime, timedelta
from itertools import pairwise
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from tests.conftest import CONFIG_ROOT, SQLITE_FILENAME
from tests.test_gate_g import run_record, settings
from tlv_hunter.contracts.run_record import RunRecord, RunSource
from tlv_hunter.contracts.schedule_settings import ScheduleSettings
from tlv_hunter.jobs import scheduler
from tlv_hunter.jobs.scheduler import (
    CLASSIFY_CAP,
    Refused,
    Scheduler,
    read_settings,
    retention_applies,
)
from tlv_hunter.state.runs import SqliteRunStore
from tlv_hunter.store.base import StaleRecordError

ZONE = ZoneInfo("Asia/Jerusalem")


def israel(day: int, hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 10, day, hour, minute, tzinfo=ZONE).astimezone(UTC)


class FakeRuns:
    """Gate G's store in memory: the runs newest first, the one settings row."""

    def __init__(self, stored: ScheduleSettings | None = None) -> None:
        self.runs: list[RunRecord] = []
        self.stored = stored

    def recent_runs(
        self, limit: int | None = None, *, source: RunSource | None = None
    ) -> list[RunRecord]:
        runs = [run for run in self.runs if source is None or run.source == source]
        return runs[:limit] if limit is not None else runs

    def get_settings(self) -> ScheduleSettings | None:
        return self.stored

    def save_settings(
        self, record: ScheduleSettings, *, expected: ScheduleSettings | None
    ) -> ScheduleSettings:
        if self.stored != expected:
            raise StaleRecordError("schedule")
        self.stored = record
        return record


class World:
    """A clock that a wait and each command move on, a stop that a test sets after so many
    commands, the commands run, and the run records the fake `run_once` writes."""

    def __init__(self, start: datetime, runs: FakeRuns, *, command_minutes: float = 3) -> None:
        self.now = start
        self.runs = runs
        self.ran: list[tuple[str, tuple[str, ...], datetime]] = []
        self.codes: dict[str, list[int]] = {}
        self.stop_after: int | None = None
        self.stop_during: str | None = None
        self.on_run: Callable[[int], None] | None = None
        self.minutes = command_minutes
        self.stopped = False
        self.until: datetime | None = None  # a wait reaching it stops the world
        self.reached_apify = True  # a failed fake run_once has an Apify run id (#539)
        self.on_wait: Callable[[datetime], None] | None = None  # e.g. the admin presses run now

    def clock(self) -> datetime:
        return self.now

    def is_set(self) -> bool:
        return self.stopped

    def wait(self, timeout: float | None = None) -> bool:
        if self.stopped:
            return True
        self.now += timedelta(seconds=timeout or 0)
        if self.on_wait is not None:
            self.on_wait(self.now)
        if self.until is not None and self.now >= self.until:
            self.stopped = True
        return False

    def runner(self, name: str, args: Sequence[str], write: Callable[[str], None]) -> int:
        started = self.now
        self.ran.append((name, tuple(args), started))
        write(f'{{"msg": "{name} says hello"}}')
        if self.stop_during == name:
            self.stopped = True  # SIGTERM arrives while the command runs: it still finishes
        self.now += timedelta(minutes=self.minutes)
        codes = self.codes.get(name)
        code = codes.pop(0) if codes else 0
        if name == "run_once":
            self.runs.runs.insert(
                0,
                run_record(
                    run_id=f"run{len(self.ran)}",
                    trigger=args[1],
                    started_at=started,
                    finished_at=self.now,
                    status="succeeded" if code == 0 else "failed",
                    failure_kind=None if code == 0 else "boom",
                    apify_run_id="AbCdEf" if code == 0 or self.reached_apify else None,
                ),
            )
            if self.on_run is not None:
                self.on_run(len(self.started("run_once")))
        if name == "run_yad2":
            self.runs.runs.insert(
                0,
                run_record(
                    run_id=f"yad2run{len(self.ran)}",
                    source="yad2",
                    trigger=args[1],
                    started_at=started,
                    finished_at=self.now,
                    status="succeeded" if code == 0 else "failed",
                    failure_kind=None if code == 0 else "blocked: boom",
                    window_since=None,
                    apify_run_id=None,
                    charged_events=None,
                ),
            )
        if self.stop_after is not None and len(self.ran) >= self.stop_after:
            self.stopped = True
        return code

    def started(self, name: str) -> list[datetime]:
        return [at for command, _, at in self.ran if command == name]


def run(
    world: World,
    tmp_path: Path,
    *,
    retention_apply: bool = False,
    first: ScheduleSettings | None = None,
) -> str:
    out = io.StringIO()
    Scheduler(
        world.runs,
        first or settings(),
        tmp_path / "measure",
        retention_apply=retention_apply,
        runner=world.runner,
        clock=world.clock,
        stdout=out,
        zone=ZONE,
    ).run(world)
    return out.getvalue()


# --- settings ---


def test_the_first_settings_default_to_30_minutes_and_00_00_to_07_00() -> None:
    first = read_settings({}, israel(18, 10))
    assert (first.interval_minutes, first.quiet_from, first.quiet_until) == (30, "00:00", "07:00")
    assert first.updated_by is None and first.run_now_requested_at is None
    environ = {"RUN_INTERVAL_MINUTES": "60", "QUIET_FROM": "23:30", "QUIET_UNTIL": "6:00"}
    other = read_settings(environ, israel(18, 10))
    assert (other.interval_minutes, other.quiet_from, other.quiet_until) == (60, "23:30", "06:00")


@pytest.mark.parametrize(
    "environ",
    [
        {"RUN_INTERVAL_MINUTES": "half"},
        {"RUN_INTERVAL_MINUTES": "2"},
        {"RUN_INTERVAL_MINUTES": "2000"},
        {"QUIET_FROM": "7am"},
        {"QUIET_UNTIL": "25:00"},
    ],
)
def test_a_wrong_setting_is_refused(environ: dict[str, str]) -> None:
    with pytest.raises(Refused):
        read_settings(environ, israel(18, 10))


def test_retention_applies_only_when_set_to_yes() -> None:
    assert retention_applies({}) is False
    assert retention_applies({"RETENTION_APPLY": "no"}) is False
    assert retention_applies({"RETENTION_APPLY": "YES"}) is True
    with pytest.raises(Refused):
        retention_applies({"RETENTION_APPLY": "maybe"})


def store_at(repo_root: Path) -> Path:
    database = repo_root / "data" / "store" / SQLITE_FILENAME
    database.parent.mkdir(parents=True)
    SqliteRunStore(database)
    return database


def test_main_refuses_arguments_wrong_settings_and_no_store(tmp_path: Path) -> None:
    out = io.StringIO()
    assert scheduler.main(["--now"], stdout=out) == 1 and "no arguments" in out.getvalue()
    out = io.StringIO()
    assert scheduler.main([], environ={"QUIET_FROM": "x"}, stdout=out) == 1
    assert out.getvalue() == "refused: QUIET_FROM must be HH:MM, got 'x'\n"
    out = io.StringIO()
    code = scheduler.main([], environ={}, config_root=CONFIG_ROOT, repo_root=tmp_path, stdout=out)
    assert code == 1 and out.getvalue().startswith("refused: no store at")


def test_main_writes_the_first_row_from_the_env_and_runs_until_stopped(tmp_path: Path) -> None:
    database = store_at(tmp_path)
    world = World(israel(18, 10, 7), FakeRuns())
    world.stopped = True
    out = io.StringIO()
    code = scheduler.main(
        [],
        environ={"RUN_INTERVAL_MINUTES": "45"},
        config_root=CONFIG_ROOT,
        repo_root=tmp_path,
        runner=world.runner,
        clock=world.clock,
        stdout=out,
        stop=world,
    )
    assert code == 0 and (tmp_path / "data" / "measure" / "scheduler.2026-10-18.log").is_file()
    stored = SqliteRunStore(database).get_settings()
    assert stored is not None and stored.interval_minutes == 45 and stored.updated_by is None
    assert "retention dry run only" in out.getvalue()


# --- the rolling rhythm (#61) ---


def test_each_run_is_run_once_then_classify_pending_then_settle_costs_serially(
    tmp_path: Path,
) -> None:
    world = World(israel(18, 10, 7), FakeRuns(settings()))
    world.stop_after = 6
    run(world, tmp_path)
    assert [(name, args) for name, args, _ in world.ran] == [
        ("run_once", ("--trigger", "scheduled")),
        ("classify_pending", ("--cap", CLASSIFY_CAP)),
        ("settle_costs", ()),
    ] * 2
    # No record: the first run starts at once; the next one interval after its start.
    assert world.started("run_once") == [israel(18, 10, 7), israel(18, 10, 37)]
    times = [at for _, _, at in world.ran]
    assert all(later - earlier >= timedelta(minutes=3) for earlier, later in pairwise(times))


def test_the_next_run_follows_the_stored_records_after_a_restart(tmp_path: Path) -> None:
    runs = FakeRuns(settings())
    runs.runs = [run_record(started_at=israel(18, 10, 0), finished_at=israel(18, 10, 3))]
    world = World(israel(18, 10, 7), runs)
    world.stop_after = 3
    run(world, tmp_path)
    assert world.started("run_once") == [israel(18, 10, 30)]


def test_a_run_that_lasts_past_the_interval_is_followed_at_once(tmp_path: Path) -> None:
    world = World(israel(18, 10, 7), FakeRuns(settings()), command_minutes=12)
    world.stop_after = 6
    run(world, tmp_path)
    assert world.started("run_once") == [israel(18, 10, 7), israel(18, 10, 43)]


def test_a_new_interval_applies_at_the_next_pass(tmp_path: Path) -> None:
    runs = FakeRuns(settings())
    world = World(israel(18, 10, 7), runs)

    def change(count: int) -> None:
        if count == 1:
            runs.stored = settings(interval_minutes=60)

    world.on_run = change
    world.stop_after = 6
    run(world, tmp_path)
    assert world.started("run_once") == [israel(18, 10, 7), israel(18, 11, 7)]


def test_no_run_in_the_quiet_hours_and_retention_once_a_night(tmp_path: Path) -> None:
    runs = FakeRuns(settings())
    runs.runs = [run_record(started_at=israel(18, 23, 40), finished_at=israel(18, 23, 43))]
    world = World(israel(18, 23, 45), runs)
    world.stop_after = 4
    out = run(world, tmp_path)
    assert [name for name, _, _ in world.ran] == [
        "retention",
        "run_once",
        "classify_pending",
        "settle_costs",
    ]
    assert world.ran[0][1] == ()  # a dry run
    assert world.started("retention") == [israel(19, 0, 0)]
    assert world.started("run_once") == [israel(19, 7, 0)]
    assert out.count("===== quiet hours from") == 1


def test_retention_applies_when_ron_set_it(tmp_path: Path) -> None:
    world = World(israel(19, 2, 0), FakeRuns(settings()))
    world.stop_after = 1
    out = run(world, tmp_path, retention_apply=True)
    assert world.ran[0][:2] == ("retention", ("--apply",))
    assert "retention APPLIES" in out


# --- run now (#61) ---


def test_run_now_starts_a_manual_run_at_once_even_in_the_quiet_hours_and_once(
    tmp_path: Path,
) -> None:
    asked = israel(19, 2, 0)
    runs = FakeRuns(settings(run_now_requested_at=asked))
    world = World(asked + timedelta(seconds=30), runs)
    world.stop_after = 4
    out = run(world, tmp_path)
    assert [(name, args) for name, args, _ in world.ran][:3] == [
        ("run_once", ("--trigger", "manual")),
        ("classify_pending", ("--cap", CLASSIFY_CAP)),
        ("settle_costs", ()),
    ]
    assert world.ran[3][0] == "retention"  # then the night goes on: no second manual run
    assert "===== run now, asked" in out


def test_a_stale_or_already_followed_run_now_is_not_started(tmp_path: Path) -> None:
    asked = israel(18, 10, 0)
    runs = FakeRuns(settings(run_now_requested_at=asked))
    runs.runs = [
        run_record(trigger="scheduled", started_at=asked - timedelta(minutes=5), finished_at=asked)
    ]
    world = World(asked + timedelta(minutes=16), runs)  # older than 15 minutes
    world.stop_after = 1
    run(world, tmp_path)
    assert world.ran[0][1] == ("--trigger", "scheduled")
    runs = FakeRuns(settings(run_now_requested_at=asked))
    runs.runs = [
        run_record(
            trigger="manual",
            started_at=asked + timedelta(seconds=3),
            finished_at=asked + timedelta(minutes=1),
        )
    ]
    world = World(asked + timedelta(minutes=2), runs)
    world.stop_after = 1
    run(world, tmp_path)
    assert world.ran[0][1] == ("--trigger", "scheduled")
    assert world.ran[0][2] == asked + timedelta(minutes=30, seconds=3)


def test_a_manual_run_that_fails_does_not_reset_the_timer(tmp_path: Path) -> None:
    asked = israel(18, 10, 10)
    runs = FakeRuns(settings(run_now_requested_at=asked))
    runs.runs = [run_record(started_at=israel(18, 10, 0), finished_at=israel(18, 10, 3))]
    world = World(asked, runs)
    world.codes = {"run_once": [1, 0]}
    world.stop_after = 4
    run(world, tmp_path)
    assert world.started("run_once") == [asked, israel(18, 10, 30)]
    runs = FakeRuns(settings(run_now_requested_at=asked))
    runs.runs = [run_record(started_at=israel(18, 10, 0), finished_at=israel(18, 10, 3))]
    world = World(asked, runs)
    world.stop_after = 4
    run(world, tmp_path)
    assert world.started("run_once") == [asked, israel(18, 10, 40)]


# --- failures, stops, the log ---


def test_three_failed_collections_are_logged_and_it_goes_on(tmp_path: Path) -> None:
    """Failures that never reached Apify (an HTTP error on the start, #539) do not pause."""
    world = World(israel(18, 10, 7), FakeRuns(settings()))
    world.reached_apify = False
    world.codes = {"run_once": [1, 1, 1, 0]}
    world.stop_after = 12
    out = run(world, tmp_path)
    assert len(world.started("run_once")) == 4
    assert "===== collection failed (3 in a row)" in out
    assert "===== 3 failed collection runs in a row: the next run goes on" in out
    assert out.rstrip().splitlines()[-1].startswith("===== scheduler stopped")


def test_a_stop_lets_the_running_command_finish_and_starts_nothing_more(tmp_path: Path) -> None:
    world = World(israel(18, 10, 7), FakeRuns(settings()))
    world.stop_during = "run_once"
    out = run(world, tmp_path)
    assert [name for name, _, _ in world.ran] == ["run_once"]
    assert "--- run_once, exit 0, ended" in out
    assert out.rstrip().splitlines()[-1].startswith("===== scheduler stopped")


def test_a_stop_while_waiting_ends_at_once(tmp_path: Path) -> None:
    world = World(israel(18, 10, 7), FakeRuns(settings()))
    world.stopped = True
    out = run(world, tmp_path)
    assert world.ran == [] and "===== scheduler stopped" in out


def test_the_log_is_measure_days_form_on_stdout_and_in_the_days_file(tmp_path: Path) -> None:
    world = World(israel(18, 10, 7), FakeRuns(settings()))
    world.stop_after = 2
    out = run(world, tmp_path)
    log = (tmp_path / "measure" / "scheduler.2026-10-18.log").read_text(encoding="utf-8")
    assert log == out
    lines = out.splitlines()
    assert lines[0].startswith("===== scheduler started 2026-10-18 10:07:00 IDT; every 30 minutes")
    assert "quiet 00:00-07:00 Asia/Jerusalem; classify cap $0.05" in lines[0]
    assert lines[1] == "===== run 2026-10-18 10:07 IDT, due 10:07:00"
    assert lines[2] == "--- run_once, started 2026-10-18 10:07:00 IDT"
    assert lines[3] == '{"msg": "run_once says hello"}'
    assert lines[4] == "--- run_once, exit 0, ended 2026-10-18 10:10:00 IDT"
    assert lines[5] == "--- classify_pending, started 2026-10-18 10:10:00 IDT"


def test_the_real_runner_streams_a_commands_output_and_returns_its_code(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    started: list[dict] = []

    class FakeProcess:
        def __init__(self, command: list[str], **options: object) -> None:
            started.append({"command": command, **options})
            self.stdout = io.StringIO("line one\nline two\n")

        def __enter__(self) -> "FakeProcess":
            return self

        def __exit__(self, *exc: object) -> None:
            pass

        def wait(self) -> int:
            return 2

    monkeypatch.setattr(scheduler.subprocess, "Popen", FakeProcess)
    lines: list[str] = []
    assert scheduler.subprocess_runner("classify_pending", ["--cap", "0.05"], lines.append) == 2
    assert lines == ["line one", "line two"]
    (call,) = started
    assert call["command"][1:] == ["-m", "tlv_hunter.jobs.classify_pending", "--cap", "0.05"]
    assert call["start_new_session"] is True  # a stop reaches the scheduler only


# --- Yad2 (PHASE_6.md §6.7; DECISIONS.md #527-#530) ---

YAD2_ON = {"yad2_interval_minutes": 60, "yad2_hours_from": "06:00", "yad2_hours_until": "23:00"}


def yad2_world(start: datetime, **changes) -> World:
    return World(start, FakeRuns(settings(**{**YAD2_ON, **changes})))


def commands(world: World) -> list[str]:
    return [name for name, _, _ in world.ran]


def test_with_yad2_off_no_yad2_run_ever_starts(tmp_path: Path) -> None:
    world = World(israel(18, 10), FakeRuns(settings()))
    world.stop_after = 12
    out = run(world, tmp_path)
    assert "run_yad2" not in commands(world)
    assert "yad2 off" in out


def test_facebook_goes_first_when_both_are_due_then_yad2(tmp_path: Path) -> None:
    """#528: no run yet of either: both due at once."""
    world = yad2_world(israel(18, 10))
    world.stop_after = 5
    run(world, tmp_path)
    assert commands(world) == [
        "run_once",
        "classify_pending",
        "settle_costs",
        "run_yad2",
        "classify_pending",
    ]
    assert world.ran[3][1] == ("--trigger", "scheduled")
    assert world.ran[4][1] == ("--cap", CLASSIFY_CAP)


def test_facebook_goes_first_every_time_both_are_due(tmp_path: Path) -> None:
    """Both at 60 minutes: each time both are due, Facebook's run starts first."""
    world = yad2_world(israel(18, 10), interval_minutes=60)
    world.stop_after = 15
    run(world, tmp_path)
    collections = [name for name in commands(world) if name in ("run_once", "run_yad2")]
    assert collections == ["run_once", "run_yad2"] * 3


def test_yad2_runs_every_interval_from_its_own_last_run(tmp_path: Path) -> None:
    world = yad2_world(israel(18, 10), interval_minutes=30)
    world.stop_after = 40
    run(world, tmp_path)
    starts = world.started("run_yad2")
    assert len(starts) >= 3
    for earlier, later in pairwise(starts):
        assert timedelta(minutes=60) <= later - earlier < timedelta(minutes=70)


def test_yad2_runs_from_06_00_inside_facebooks_quiet_hours_and_not_from_23_00(
    tmp_path: Path,
) -> None:
    world = yad2_world(israel(19, 5, 50))
    world.stop_after = 3  # retention, then the 06:00 Yad2 run and its classification
    run(world, tmp_path)
    assert commands(world) == ["retention", "run_yad2", "classify_pending"]
    assert world.started("run_yad2") == [israel(19, 6, 0)]

    late = yad2_world(israel(18, 23, 5))
    late.stop_after = 7  # Facebook at 23:05 and 23:35, then retention at midnight
    run(late, tmp_path)
    assert commands(late)[-1] == "retention"
    assert "run_yad2" not in commands(late)


def test_a_failed_yad2_run_is_logged_and_the_next_one_still_starts(tmp_path: Path) -> None:
    world = yad2_world(israel(18, 10))
    world.codes["run_yad2"] = [1, 0]
    world.stop_after = 12
    out = run(world, tmp_path)
    assert "yad2 run failed (1 in a row" in out
    assert len(world.started("run_yad2")) == 2


def test_a_change_of_yad2s_settings_is_logged_and_applies_at_the_next_pass(
    tmp_path: Path,
) -> None:
    runs = FakeRuns(settings())
    world = World(israel(18, 10), runs)

    def turn_on(count: int) -> None:
        if count == 1:
            runs.stored = settings(**YAD2_ON)

    world.on_run = turn_on
    world.stop_after = 5
    out = run(world, tmp_path)
    assert "===== yad2 every 60 minutes, starting 06:00-23:00" in out
    assert "run_yad2" in commands(world)


def test_the_yad2_run_starts_under_a_virtual_display(monkeypatch: pytest.MonkeyPatch) -> None:
    started: list[list[str]] = []

    class FakeProcess:
        def __init__(self, command: list[str], **options: object) -> None:
            started.append(command)
            self.stdout = io.StringIO("")

        def __enter__(self) -> "FakeProcess":
            return self

        def __exit__(self, *exc: object) -> None:
            pass

        def wait(self) -> int:
            return 0

    monkeypatch.setattr(scheduler.subprocess, "Popen", FakeProcess)
    scheduler.subprocess_runner("run_yad2", ["--trigger", "scheduled"], lambda line: None)
    scheduler.subprocess_runner("run_once", ["--trigger", "scheduled"], lambda line: None)
    yad2, facebook = started
    assert yad2[:4] == ["xvfb-run", "-a", "-s", "-screen 0 1920x1080x24"]
    assert yad2[5:] == ["-m", "tlv_hunter.jobs.run_yad2", "--trigger", "scheduled"]
    assert facebook[1:3] == ["-m", "tlv_hunter.jobs.run_once"]


# --- the pause (DECISIONS.md #539) ---


def charged_failure(n: int, at: datetime, *, reached_apify: bool = True) -> RunRecord:
    return run_record(
        run_id=f"failed{n}",
        started_at=at,
        finished_at=at + timedelta(minutes=2),
        status="failed",
        failure_kind="TypeError: '>=' not supported between instances of 'int' and 'NoneType'",
        apify_run_id=f"apify{n}" if reached_apify else None,
    )


def paused_runs(newest_at: datetime, **changes) -> FakeRuns:
    """Three failed runs that reached Apify, 30 minutes apart, the newest started at `newest_at`."""
    runs = FakeRuns(settings(**changes))
    runs.runs = [charged_failure(n, newest_at - timedelta(minutes=30 * n)) for n in range(3)]
    return runs


def test_three_failures_that_reached_apify_pause_facebooks_scheduled_runs(tmp_path: Path) -> None:
    world = World(israel(18, 10, 7), FakeRuns(settings()))
    world.codes = {"run_once": [1, 1, 1]}
    world.until = israel(18, 16, 0)
    out = run(world, tmp_path)
    assert world.started("run_once") == [israel(18, 10, 7), israel(18, 10, 37), israel(18, 11, 7)]
    assert commands(world).count("classify_pending") == 3  # each run's pass still went on
    assert out.count("===== Facebook paused: 3 runs in a row failed after reaching Apify") == 1
    assert "(the last run: boom)" in out


def test_failures_that_never_reached_apify_do_not_pause_the_servers_history(
    tmp_path: Path,
) -> None:
    """The server's history at the deploy: 72 charged failures (2026-11-26 to 28), then the plan's
    cap: every run failed on its start (HTTP 403, no Apify run id). The first slot runs."""
    start = israel(18, 10, 0)
    runs = FakeRuns(settings())
    newer = [charged_failure(100 + n, start - timedelta(minutes=30 * (n + 1)), reached_apify=False)
             for n in range(10)]  # fmt: skip
    older = [charged_failure(n, start - timedelta(days=1, minutes=30 * n)) for n in range(72)]
    runs.runs = newer + older
    world = World(start, runs)
    world.stop_after = 1
    out = run(world, tmp_path)
    assert world.ran[0][:2] == ("run_once", ("--trigger", "scheduled"))
    assert world.ran[0][2] == start
    assert "Facebook paused" not in out


def press_run_now(runs: FakeRuns, asked: datetime) -> Callable[[datetime], None]:
    def press(now: datetime) -> None:
        if now >= asked and runs.stored is not None and runs.stored.run_now_requested_at is None:
            runs.stored = settings(run_now_requested_at=asked)

    return press


def test_run_now_after_the_newest_failure_resumes_and_the_slots_follow(tmp_path: Path) -> None:
    runs = paused_runs(israel(18, 9, 0))  # the newest failure ended at 09:02
    world = World(israel(18, 9, 30), runs)
    asked = israel(18, 10, 0)
    world.on_wait = press_run_now(runs, asked)
    world.until = israel(18, 10, 50)
    out = run(world, tmp_path)
    collections = [args for name, args, _ in world.ran if name == "run_once"]
    assert collections == [("--trigger", "manual"), ("--trigger", "scheduled")]
    assert world.started("run_once") == [asked, israel(18, 10, 30)]
    assert out.count("===== Facebook paused") == 1
    assert "===== Facebook resumed" in out


def test_run_now_asked_before_the_newest_failure_ended_is_not_started(tmp_path: Path) -> None:
    newest = israel(18, 10, 0)  # ended at 10:02
    runs = paused_runs(newest, run_now_requested_at=israel(18, 10, 1))
    world = World(israel(18, 10, 3), runs)
    world.until = israel(18, 12, 0)
    out = run(world, tmp_path)
    assert "run_once" not in commands(world)
    assert "before the pause's last run ended: not started; Facebook stays paused" in out


def test_a_run_now_that_fails_after_reaching_apify_keeps_the_pause(tmp_path: Path) -> None:
    asked = israel(18, 10, 0)
    runs = paused_runs(israel(18, 9, 0), run_now_requested_at=asked)
    world = World(asked, runs)
    world.codes = {"run_once": [1]}
    world.until = israel(18, 14, 0)
    out = run(world, tmp_path)
    assert world.started("run_once") == [asked]
    assert out.count("===== Facebook paused") == 1  # logged after the failed run now
    assert "Facebook resumed" not in out


def test_the_pause_holds_facebook_only_yad2_and_retention_go_on(tmp_path: Path) -> None:
    runs = paused_runs(israel(18, 9, 0), **YAD2_ON)
    world = World(israel(18, 9, 30), runs)
    world.until = israel(19, 9, 0)
    run(world, tmp_path)
    assert "run_once" not in commands(world)
    assert len(world.started("run_yad2")) >= 15
    assert commands(world).count("retention") == 1


def press_run_now_at(runs: FakeRuns, *moments: datetime) -> Callable[[datetime], None]:
    """The admin presses "run now" at each moment, once."""
    left = list(moments)

    def press(now: datetime) -> None:
        if left and now >= left[0]:
            runs.stored = settings(run_now_requested_at=left.pop(0))

    return press


def test_a_run_now_that_fails_before_reaching_apify_keeps_the_pause_until_one_succeeds(
    tmp_path: Path,
) -> None:
    """#541: the 403 run now changes nothing; the next run now succeeds and the slots follow."""
    runs = paused_runs(israel(18, 9, 0))
    world = World(israel(18, 9, 30), runs)
    world.reached_apify = False
    world.codes = {"run_once": [1, 0]}
    first, second = israel(18, 10, 0), israel(18, 11, 0)
    world.on_wait = press_run_now_at(runs, first, second)
    world.until = israel(18, 11, 50)
    out = run(world, tmp_path)
    triggers = [args[1] for name, args, _ in world.ran if name == "run_once"]
    assert triggers == ["manual", "manual", "scheduled"]
    assert world.started("run_once") == [first, second, israel(18, 11, 30)]
    assert out.count("===== Facebook resumed") == 1
