"""Reduce one W2 serial correction sweep to an anonymous CSV table, including incomplete offers."""
from __future__ import annotations

import argparse
import csv
import json
import math
import re
import sys
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

WIDTHS = (1, 8, 64)
PHASES = ("accepted", "selected")
SURFACES = {"page": ("anonymous", "zh-Hant", "POST /v1/pages:read"),
            "detail": ("signed", "en", "GET /v1/subjects/:id")}
ROLES = ("global", "inherited", "pinned")
FOOTPRINT = ("revisions", "work", "publications", "localHeads", "events", "workflows", "frontier", "witnesses")
EFFECTS = ("behind", "pending", "maintenance", "failed")
STEPS = ("added", "setup_drain", "proposal", "accept", "list", "adopt", "drain")
ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]")
TOL = 0.001  # milliseconds, only for reconciling paired floating-point clocks


def role(ordinal):
    return "global" if ordinal == 0 else "pinned" if ordinal % 4 == 2 else "inherited"


def pins(width):
    return sum(role(i) == "pinned" for i in range(1, width + 1))


def schedule():
    yield ("plan",)
    for width in WIDTHS:
        yield ("setup", width)
        yield ("review", width)
        for phase in PHASES:
            if phase == "selected":
                yield ("adopt", width)
            for ordinal in range(width+1):
                surfaces = ("detail", "page") if ordinal % 2 else ("page", "detail")
                for surface in surfaces:
                    yield ("read", width, phase, ordinal, surface)
        yield ("complete", width)
    yield ("passed",)


ORDER = {key: n for n, key in enumerate(schedule())}


def number(value):
    return type(value) in (int, float) and math.isfinite(value) and value >= 0


def count(value):
    return type(value) is int and value >= 0


def cost(row):
    return (isinstance(row, dict) and number(row.get("ms")) and count(row.get("sql"))
            and number(row.get("cpuMs")))


def counts(row, keys):
    return isinstance(row, dict) and all(count(row.get(key)) for key in keys)


def valid_effects(row):
    return counts(row, EFFECTS) and all(row[k] == 0 for k in ("behind", "pending", "failed"))


def signature(row):
    """Reconstruct the position from the fixture's fixed labels, never from a URL or object ID."""
    event = row.get("event")
    if event in ("passed", "plan"):
        return (event,)
    width = row.get("width")
    if not count(width) or width not in WIDTHS:
        return None
    if event in ("setup", "review", "adopt", "complete"):
        return (event, width)
    ordinal = row.get("ordinal")
    if (event in ("read", "failed") and count(ordinal) and ordinal <= width and row.get("phase") in PHASES
            and isinstance(row.get("surface"), str) and row["surface"] in SURFACES):
        return ("read", width, row["phase"], ordinal, row["surface"])
    return None


def raw_events(path):
    if path.is_dir():
        path = path / "run.log"
    if not path.is_file():
        return
    with path.open(encoding="utf-8", errors="replace") as source:
        for line in source:
            line = ANSI.sub("", line).strip()
            prefix, found, body = line.partition("character-reach ")
            if not found:
                if not line.startswith("{"):
                    continue
                body = line
            try:
                row = json.loads(body)
            except (ValueError, RecursionError):
                if found or '"event"' in body:
                    yield None
                continue
            if not isinstance(row, dict):
                if found:
                    yield None
                continue
            if found or row.get("event") in ("plan", "setup", "review", "read", "failed", "adopt", "complete", "passed"):
                yield row


def valid_control(key, row):
    if key == ("plan",):
        return (row.get("widths") == list(WIDTHS) and row.get("surfaces") == ["anonymous page", "signed detail"]
                and row.get("sweeps") == 2)
    if key == ("passed",):
        return True
    kind, w = key
    if kind == "review":
        return (all(cost(row.get(k)) for k in ("proposal", "accept", "list"))
                and counts(row.get("before"), FOOTPRINT) and row["before"]["publications"] == w)
    if kind == "adopt":
        return cost(row)
    if (not count(row.get("pins")) or row["pins"] != pins(w)
            or not valid_effects(row.get("effects")) or not cost(row.get("drain"))):
        return False
    if kind == "setup":
        return cost(row.get("added"))
    return (count(row.get("changed")) and row["changed"] == 1+w-pins(w)
            and counts(row.get("after"), FOOTPRINT) and number(row.get("sinceAckMs")))


def valid_read(key, row, last):
    _, w, phase, ordinal, surface = key
    pinned = role(ordinal) == "pinned"
    if row.get("pinned") is not pinned:
        return False
    if row["event"] == "failed":
        return (type(row.get("issued")) is bool and type(row.get("completed")) is bool
                and (row["issued"] or not row["completed"]))
    return (cost(row) and number(row.get("startMs")) and number(row.get("observedMs"))
            and row.get("changed") is (phase == "selected" and not pinned)
            and row["startMs"] + TOL >= last
            and abs(row["observedMs"] - row["startMs"] - row["ms"]) <= TOL)


@dataclass
class Visit:
    width: int
    phase: str
    ordinal: int
    surface: str
    state: str
    recorded: bool
    result: dict | None = None

    @property
    def selection(self):
        return role(self.ordinal)


def footprint_ok(before, after):
    return (after["revisions"] == before["revisions"] + 1 and after["events"] == before["events"] + 1
            and all(after[k] == before[k] for k in ("work", "publications", "localHeads")))


class Sweep:
    def __init__(self, path, budget, never_started):
        self.budget = budget
        self.controls, self.visits, self.problems = {}, [], Counter()
        self.never_started = never_started
        self.source_exists = (path / "run.log" if path.is_dir() else path).is_file()
        self.seen = {}
        last = -1
        failure = None
        for event in raw_events(path):
            if never_started:
                raise ValueError("A confirmed non-start cannot contain fixture output")
            key = signature(event) if event else None
            if key is None:
                self.problems["malformed"] += 1
                continue
            if key in self.seen or ORDER[key] <= last or failure is not None:
                raise ValueError("Duplicate, reordered or concatenated W2 output. Supply one attempt only.")
            last = ORDER[key]
            if event["event"] == "failed":
                failure = last
            self.seen[key] = event
        ends = Counter()
        for key, index in ORDER.items():
            event = self.seen.get(key)
            if key[0] != "read":
                if event is not None and valid_control(key, event):
                    self.controls[key] = event
                    if key[0] == "review":
                        # The measured list starts after the acceptance acknowledgement.
                        ends[key[1], "accepted"] = event["list"]["ms"]
                elif event is not None:
                    self.problems["invalid_controls"] += 1
                continue
            _, w, phase, ordinal, surface = key
            state = "unknown"
            if event is None:
                if never_started or (failure is not None and index > failure):
                    state = "unissued"
            elif not valid_read(key, event, ends[w, phase]):
                state = "invalid"
                self.problems["invalid_reads"] += 1
            elif event["event"] == "failed":
                state = "unissued" if not event["issued"] else "failed" if event["completed"] else "unfinished"
            else:
                ends[w, phase] = event["observedMs"]
                state = "late" if event["ms"] > budget else "timely"
            self.visits.append(Visit(w, phase, ordinal, surface, state, event is not None,
                                     event if state in ("late", "timely") else None))
        for width in WIDTHS:
            before = self.control("review", width).get("before")
            complete = self.control("complete", width)
            if before and complete and not footprint_ok(before, complete["after"]):
                self.problems["bad_footprints"] += 1
            if complete and complete["sinceAckMs"] + TOL < ends[width, "selected"] + complete["drain"]["ms"]:
                self.problems["bad_ack_clocks"] += 1
        self.verified = (not self.problems and len(self.seen) == len(ORDER)
                         and all(v.result is not None for v in self.visits))

    def control(self, label, width):
        return self.controls.get((label, width), {})


def value(x):
    return round(x, 3) if x is not None else None


def quantiles(label, samples, offered):
    """Nearest rank over the original cohort. Leave unreached ranks blank."""
    xs = sorted(samples)
    return {f"{label}_p{p}": value(xs[i-1]) if 0 < i <= len(xs) else None
            for p in (50, 95, 99) for i in (math.ceil(p*offered/100),)}


def prices(rows):
    counts_by_state = Counter(v.state for v in rows)
    good = [v.result for v in rows if v.result is not None]
    n = len(rows)
    out = dict(offered=n, missing_events=sum(not v.recorded for v in rows),
               issued=len(good)+counts_by_state["unfinished"]+counts_by_state["failed"],
               completed=len(good)+counts_by_state["failed"],
               unknown=counts_by_state["unknown"], invalid=counts_by_state["invalid"],
               unissued=counts_by_state["unissued"], unfinished=counts_by_state["unfinished"],
               failed=counts_by_state["failed"], timely=counts_by_state["timely"], late=counts_by_state["late"],
               correct=len(good), changed_reads=sum(r["changed"] for r in good),
               measured_sql=sum(r["sql"] for r in good) if good else None,
               measured_cpu_ms=value(sum(r["cpuMs"] for r in good)) if good else None,
               measured_ms=value(sum(r["ms"] for r in good)) if good else None)
    for k, label in (("ms", "service_ms"), ("startMs", "start_since_ack_ms"),
                     ("observedMs", "end_since_ack_ms"), ("cpuMs", "cpu_ms"), ("sql", "sql")):
        out.update(quantiles(label, (r[k] for r in good), n))
    return out


def scope(sweep, width=None, phase=None, surface=None, selection=None):
    return [v for v in sweep.visits if (not width or v.width == width) and (not phase or v.phase == phase)
            and (not surface or v.surface == surface) and (not selection or v.selection == selection)]


def audit(sweep):
    yield dict(source_present=int(sweep.source_exists), confirmed_not_started=int(sweep.never_started),
               events=len(sweep.seen), expected_events=len(ORDER), plan=int(("plan",) in sweep.controls),
               passed_marker=int(("passed",) in sweep.controls), controls=len(sweep.controls),
               failed_markers=sum(r["event"] == "failed" for r in sweep.seen.values()),
               **{k: sweep.problems[k] for k in ("malformed", "invalid_controls", "invalid_reads",
                                               "bad_footprints", "bad_ack_clocks")},
               **prices(sweep.visits))


def groups(sweep):
    for width in (*WIDTHS, None):
        for phase in PHASES:
            for surface, (viewer, language, route) in SURFACES.items():
                for selection in (*ROLES, None):
                    yield dict(width=width or "all", phase=phase, surface=surface, viewer=viewer, language=language,
                               route=route, selection=selection or "all",
                               **prices(scope(sweep, width, phase, surface, selection)))


def addresses(sweep):
    for v in sweep.visits:
        row = v.result or {}
        viewer, language, route = SURFACES[v.surface]
        yield dict(width=v.width, phase=v.phase, ordinal=v.ordinal, selection=v.selection, surface=v.surface,
                   viewer=viewer, language=language, route=route, recorded=int(v.recorded), state=v.state,
                   changed=row.get("changed"),
                   service_ms=value(row.get("ms")), start_since_ack_ms=value(row.get("startMs")),
                   end_since_ack_ms=value(row.get("observedMs")), sql=row.get("sql"), cpu_ms=value(row.get("cpuMs")))


def reach(sweep):
    for width in WIDTHS:
        for phase in PHASES:
            for selection in (*ROLES, "changes", None):
                members = [i for i in range(width+1) if (selection is None or role(i) == selection
                           or (selection == "changes" and role(i) != "pinned"))]
                rows = [v for v in scope(sweep, width, phase) if v.ordinal in members]
                first, both = [], []
                for i in members:
                    clocks = [v.result["observedMs"] for v in rows if v.ordinal == i and v.result is not None]
                    if clocks:
                        first.append(min(clocks))
                    if len(clocks) == 2:
                        both.append(max(clocks))
                n = len(members)
                yield dict(width=width, phase=phase, selection=selection or "all", views=n, addresses=2*n,
                           one_or_more_views=len(first), dual_verified_views=len(both),
                           first_observed_ms=value(min(first)) if first else None,
                           last_observed_ms=value(max(v.result["observedMs"] for v in rows if v.result)) if first else None,
                           every_view_once_ms=value(max(first)) if n and len(first) == n else None,
                           every_address_ms=value(max(both)) if n and len(both) == n else None,
                           **quantiles("earliest_surface_ms", first, n), **quantiles("both_surfaces_ms", both, n))


def operations(sweep, width):
    setup = sweep.control("setup", width)
    review = sweep.control("review", width)
    return dict(added=setup.get("added"), setup_drain=setup.get("drain"), proposal=review.get("proposal"),
                accept=review.get("accept"), list=review.get("list"), adopt=sweep.control("adopt", width) or None,
                drain=sweep.control("complete", width).get("drain"))


def costs(sweep):
    last = 0
    for width in WIDTHS:
        steps = operations(sweep, width)
        for key in STEPS:
            row = steps[key] or {}
            http = (3*(width-last + pins(width)-pins(last)) if key == "added"
                    else 0 if key in ("setup_drain", "drain") else 1)
            yield dict(width=width, stage=key, planned_http=http, measured=int(bool(row)),
                       sql=row.get("sql"), ms=value(row.get("ms")), cpu_ms=value(row.get("cpuMs")))
        for phase in PHASES:
            rows = scope(sweep, width, phase)
            priced = prices(rows)
            yield dict(width=width, stage=phase, planned_http=len(rows), measured=priced["correct"],
                       sql=priced["measured_sql"], ms=priced["measured_ms"], cpu_ms=priced["measured_cpu_ms"])
        last = width


def updates(sweep):
    last = 0
    for width in WIDTHS:
        before = sweep.control("review", width).get("before", {})
        complete = sweep.control("complete", width)
        after = complete.get("after", {})
        setup = sweep.control("setup", width)
        steps = operations(sweep, width)
        n = pins(width)
        h = width-n
        verified = Counter()
        views = scope(sweep, width)
        for i in range(width+1):
            if all(v.result is not None for v in views if v.ordinal == i):
                verified[role(i)] += 1
        selected = [v.result["observedMs"] for v in views if v.phase == "selected" and v.result]
        out = dict(width=width, added_realms=width-last, pins=n, added_pins=n-pins(last), inherited=h,
                   expected_changed=1+h, sweep_reported_changed=complete.get("changed"),
                   observed_changed_both_stages_both_surfaces=verified["global"]+verified["inherited"],
                   observed_pins_both_stages_both_surfaces=verified["pinned"],
                   observed_adopt=int(bool(steps["adopt"])),
                   footprint_ok=int(footprint_ok(before, after)) if before and after else None,
                   since_ack_ms=value(complete.get("sinceAckMs")),
                   drain_ms=value(complete.get("drain", {}).get("ms")),
                   last_selected_end_ms=value(max(selected)) if selected else None,
                   # Logical alias-selection slots per single resolution of each address.
                   resolved_slot_model=4*(1+2*h+n), local_global_slot_ceiling=4*(1+2*width))
        for group, labels in (("mutations", ("proposal", "accept", "adopt")),
                              ("editor", ("proposal", "accept", "list", "adopt"))):
            for attr, label in (("ms", "ms"), ("sql", "sql"), ("cpuMs", "cpu_ms")):
                out[group+"_"+label] = value(sum(steps[k][attr] for k in labels)) if all(steps[k] for k in labels) else None
        for field in FOOTPRINT:
            label = {"work": "work_revisions", "localHeads": "local_adoption_rows",
                     "frontier": "open_frontier", "witnesses": "unready_witnesses"}.get(field, field)
            out[label+"_before"] = before.get(field)
            out[label+"_after"] = after.get(field)
            out[label+"_delta"] = after[field]-before[field] if before and after else None
        for prefix, control in (("setup", setup), ("post", complete)):
            for field in EFFECTS:
                out[prefix+"_"+field] = control.get("effects", {}).get(field)
        yield out
        last = width


def exposure(sweep, args):
    for width in WIDTHS:
        n = pins(width)
        h = width-n
        global_share = 1/(1+width) if args.global_share is None else args.global_share
        inherited_share = (1-global_share)*h/width
        selected = scope(sweep, width, "selected")
        def weight(v):
            view = global_share if not v.ordinal else (1-global_share)/width
            return view*(args.page_share if v.surface == "page" else 1-args.page_share)
        def demand(field, affected=False):
            rated = [(v.result, weight(v)) for v in selected if (not affected or v.selection != "pinned") and weight(v)]
            if not sweep.verified or any(row is None for row, _ in rated):
                return None
            return args.read_rate*sum(share*row[field] for row, share in rated)
        def seconds(field, affected=False):
            total = demand(field, affected)
            return value(total/1000) if total is not None else None
        steps = operations(sweep, width)
        editor = [steps[key] for key in ("proposal", "accept", "list", "adopt")]
        def update(field, scale=1):
            return value(args.edit_rate*sum(x[field] for x in editor)/scale) if sweep.verified else None
        yield dict(width=width, reads_s=args.read_rate, corrections_s=args.edit_rate,
                   page_share=args.page_share, global_share=round(global_share, 6),
                   inherited_share=round(inherited_share, 6), affected_reads_s=value(args.read_rate*(global_share+inherited_share)),
                   pinned_reads_s=value(args.read_rate*(1-global_share-inherited_share)),
                   one_shared_selection_s=args.edit_rate,
                   hypothetical_changed_selections_s=value(args.edit_rate*(1+h)),
                   hypothetical_extra_destinations_s=value(args.edit_rate*h),
                   alias_slot_model_s=value(args.read_rate*(1+inherited_share)),
                   alias_slot_ceiling_s=value(args.read_rate*(2-global_share)),
                   read_sql_s=value(demand("sql")), read_process_cores=seconds("cpuMs"),
                   mean_in_flight_from_service=seconds("ms"),
                   editor_sql_s=update("sql"), editor_process_cores=update("cpuMs", 1000),
                   affected_arrivals_before_serial_observation=seconds("observedMs", True),
                   affected_arrivals_before_serial_start=seconds("startMs", True),
                   affected_arrivals_during_service=seconds("ms", True))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("receipt", type=Path, help="one console log, event JSONL, or directory containing run.log")
    parser.add_argument("table", choices=("audit", "visits", "addresses", "reach", "costs", "updates", "exposure"))
    parser.add_argument("--budget-ms", type=float, default=100.0, help="service-time diagnostic, never an acknowledgement deadline")
    parser.add_argument("--never-started", action="store_true", help="only with external evidence of zero dispatch")
    parser.add_argument("--read-rate", type=float, default=100.0)
    parser.add_argument("--edit-rate", type=float, default=1/60, help="modeled corrections per second")
    parser.add_argument("--page-share", type=float, default=0.5)
    parser.add_argument("--global-share", type=float, help="other visits split uniformly across Realms")
    args = parser.parse_args()
    if (not number(args.budget_ms) or not args.budget_ms or not number(args.read_rate) or not number(args.edit_rate)
            or not 0 <= args.page_share <= 1 or (args.global_share is not None and not 0 <= args.global_share <= 1)):
        parser.error("Expected a positive budget, nonnegative finite rates and shares in [0,1]")
    try:
        sweep = Sweep(args.receipt, args.budget_ms, args.never_started)
    except ValueError as error:
        parser.error(str(error))
    tables = {"audit": audit, "visits": groups, "addresses": addresses, "reach": reach, "costs": costs,
              "updates": updates, "exposure": lambda data: exposure(data, args)}
    common = dict(complete_fixture=int(sweep.verified), service_budget_ms=args.budget_ms)
    result = [{**common, **row} for row in tables[args.table](sweep)]
    output = csv.DictWriter(sys.stdout, fieldnames=list(result[0]), lineterminator="\n")
    output.writeheader()
    output.writerows(result)


if __name__ == "__main__":
    main()
