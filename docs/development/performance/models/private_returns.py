"""Fixed J5/J6/J7 Web schedules, including unsuccessful and missing receipts. No input text is exported."""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

# The native tests issue these in this order. Guest browser and independent owner times are separate.
AUTHOR = (
    "sign-in", "private-book", "chapter-save", "chapter-readback", "reopen-unslotted", "append",
    "publish-opening", "prepare", "review", "publish-reviewed", "guest-selected", "save-to-uncertain",
    "owner-after-loss", "explicit-retry-to-saved", "owner-after-retry", "retained-public-bytes",
    "guest-after-private-save", "withdraw-opening", "old-release-closed", "guest-after-withdrawal",
)
GUEST = {"selected": 10, "private-save": 16, "withdrawal": 19}
CELLS = (("desktop", False), ("desktop", True), ("phone", True), ("phone", False))
ARRIVALS = ("open-sign-in", "submit-sign-in", "hydrate-website", "next", "reply", "back")
MARKS = ("start", "start-page-app", "create-page", "read-fixture-account", "open-sign-in",
         "hydrate-sign-in", "fill-sign-in", "submit-sign-in", "await-callback", "hydrate-website",
         "confirm-signed-in-menu", "await-website-document", "signed", "first", "next", "next-loaded",
         "reply", "reply-visible", "back", "back-loaded", "returned")
SEGMENTS = (
    ("sign-in", "start", "signed"), ("auth-app", "start-page-app", "create-page"),
    ("create-and-lookup", "create-page", "open-sign-in"), ("open-to-signed", "open-sign-in", "signed"),
    ("open-to-first", "open-sign-in", "first"), ("open-to-form", "open-sign-in", "hydrate-sign-in"),
    ("auth-hydration", "hydrate-sign-in", "fill-sign-in"), ("fill", "fill-sign-in", "submit-sign-in"),
    ("submit-to-callback", "submit-sign-in", "hydrate-website"),
    ("web-hydration", "hydrate-website", "confirm-signed-in-menu"),
    ("inbox-after-sign-in", "signed", "first"), ("first-window", "start", "first"),
    ("next", "next", "next-loaded"), ("find-and-focus", "next-loaded", "reply"),
    ("reply", "reply", "reply-visible"), ("back-to-rows", "back", "back-loaded"),
    ("rows-to-position", "back-loaded", "returned"), ("back", "back", "returned"),
    ("sign-in-through-return", "start", "returned"),
)
TAGS = {"manuscript-visit", "manuscript-web-write", "manuscript-intercept", "manuscript-public",
        "manuscript-guest", "manuscript-cost", "j7-plan", "j7-fixture", "j7-ready", "j7-visit", "j7-ack", "j7-withdrawal"}
TITLE = ("Original Studio save, exact replay, selected public revision and withdrawal",
         "ordinary signed Inbox return while a guest searches")
PATTERN = re.compile(r"\b(manuscript-[a-z-]+|j7-[a-z-]+)\s+(?=\{)")
ANSI = re.compile(r"\x1b\[[0-9;]*m")


def number(v, minimum=0):
    return type(v) in (int, float) and minimum <= v <= 10**12 and math.isfinite(v)


def natural(v):
    return type(v) is int and 0 <= v <= 10**9


def http(v):
    return natural(v) and (v == 0 or 100 <= v <= 599)


def ms(v):
    return round(v, 3) if number(v) else None


def distribution(values, offered=None):
    # Same nearest-rank rule as a_pressure.quantiles. Only the offered ranks charge holes as +infinity.
    ordered = sorted(x for x in values if number(x))
    def ranks(n, prefix):
        return {f"{prefix}p{p}": ms(ordered[j - 1]) if 0 < (j := math.ceil(n * p / 100)) <= len(ordered)
                else None for p in (50, 95, 99)}
    return dict(timed=len(ordered), **ranks(len(ordered), "ms_"),
                **(ranks(offered, "offered_ms_") if offered is not None else {}))


def unique(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError("Duplicate receipt field")
        obj[key] = value
    return obj


def journey(index):
    return "J5" if index < 6 or 11 <= index < 15 else "J6"


def one(rows):
    return rows[0] if len(rows) == 1 else {}


def ledger(path):
    data, anomalies, terminal = defaultdict(list), Counter(), Counter()
    decode = json.JSONDecoder(object_pairs_hook=unique)
    # A pinned setup-only failure. Missing final visit lines alone cannot prove non-dispatch.
    evidence = ("POST /v1/spaces returned 404:", "native-notifications-fixture.ts:107:",
                "native-notifications-fixture.ts:191:", "inbox-return-timing.host.test.ts:323:")
    seen = Counter()
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for buf in source:
            digest.update(buf)
            line = buf.decode(errors="replace")
            if "returned 404" in line or "fixture.ts:" in line or "inbox-return-timing.host.test.ts:" in line:
                for i, token in enumerate(evidence):
                    seen[i] += line.count(token)
            if "manuscript-" not in line and "j7-" not in line and not any(k in line for k in TITLE):
                continue
            line = ANSI.sub("", line)
            for i, title in enumerate(TITLE):
                for status in ("pass", "fail", "skip"):
                    if f"({status}) {title}" in line:
                        terminal[i, status] += 1
            for match in PATTERN.finditer(line):
                tag = match[1]
                lane = int(tag.startswith("j7-"))
                try:
                    event, _ = decode.raw_decode(line, match.end())
                    if tag not in TAGS or type(event) is not dict:
                        raise ValueError
                    key = None
                    if tag == "manuscript-visit":
                        key = AUTHOR.index(event.get("step"))
                    if tag == "manuscript-guest":
                        key = GUEST[event["label"]]
                    if tag == "j7-visit":
                        key = event.get("ordinal")
                        if not natural(key) or key >= len(CELLS):
                            raise ValueError
                    data[tag, key].append(event)
                except (KeyError, TypeError, ValueError, RecursionError):
                    anomalies[lane] += 1
    return data, anomalies, terminal, all(seen[i] == 1 for i in range(len(evidence))), digest.digest()


def terminal_fields(data, bad, terminal, lane):
    duplicates = sum(max(0, len(records)-1) for (tag, _), records in data.items()
                     if int(tag.startswith("j7-")) == lane and tag != "manuscript-web-write")
    if lane == 0:
        duplicates += max(0, len(data["manuscript-web-write", None]) - 7)
    passes, failures, skipped = (terminal[lane, name] for name in ("pass", "fail", "skip"))
    return dict(host_pass=passes, host_fail=failures, host_skip=skipped, malformed=bad[lane],
                duplicate_receipts=duplicates,
                unique_host_pass=int(passes == 1 and failures == skipped == bad[lane] == duplicates == 0))


def author(out, arm, data, terminal):
    counts = {k: Counter() for k in ("J5", "J6")}
    okms = {}
    blocked = False
    for i, step in enumerate(AUTHOR):
        j = journey(i)
        rows = data["manuscript-visit", i]
        e = one(rows)
        valid = type(e.get("ok")) is bool and number(e.get("ms"))
        ok = valid and e["ok"] and not blocked
        failed = valid and not e["ok"] and not blocked
        state = ("correct" if ok else "failed" if failed else "invalid" if rows else
                 "unissued" if blocked else "unknown")
        counts[j][state] += 1
        if ok:
            okms[i] = e["ms"]
        out["steps"].append(dict(arm=arm, journey=j, position=i, action=step, planned=1, records=len(rows),
                                 outcome=state, elapsed_ms=ms(e.get("ms")), **distribution([okms.get(i)], 1)))
        blocked |= failed
    for j, c in counts.items():
        n = sum(c.values())
        out["offers"].append(dict(arm=arm, journey=j, planned=n, correct=c["correct"], failed=c["failed"],
                                  invalid=c["invalid"], unissued=c["unissued"], unknown=c["unknown"], **terminal))

    def clock(j, name, values, planned=1):
        out["clocks"].append(dict(arm=arm, journey=j, clock=name, planned=planned, **distribution(values, planned)))
    guest_ok = True
    for label, i in GUEST.items():
        duration = one(data["manuscript-guest", i]).get("navigationMs")
        valid = i in okms and number(duration) and duration <= okms[i]
        guest_ok &= valid
        clock("J6", "navigation-" + label, [duration if valid else None])
    lost = one(data["manuscript-intercept", None]).get("completedFetchMs")
    clock("J5", "discarded-completed-fetch", [lost])
    public = one(data["manuscript-public", None]).get("afterReviewedStatusMs")
    clock("J6", "reviewed-status-to-public-bytes", [public])
    for j, label, a, b in (
        ("J5", "save-and-owner-active-sum", okms.get(2), okms.get(3)),
        ("J5", "uncertain-and-owner-active-sum", okms.get(11), okms.get(12)),
        ("J6", "reviewed-and-public-active-sum", okms.get(9), public),
        ("J6", "withdraw-and-two-refusals-active-sum", okms.get(17), okms.get(18)),
        ("J5", "retry-and-owner-active-sum", okms.get(13), okms.get(14)),
    ):
        clock(j, label, [a+b] if number(a) and number(b) else [])
    writes = data["manuscript-web-write", None]
    good = [e for e in writes if number(e.get("firstByteMs")) and number(e.get("endMs"))
            and e["firstByteMs"] <= e["endMs"]]
    # Seven browser completions are expected. The eighth native write loses its Web response.
    for key in ("firstByteMs", "endMs"):
        clock("J5-J6", "web-write-" + key, [e[key] for e in good] if len(writes) <= 7 else [], 7)
    costs = one(data["manuscript-cost", None])
    fields = ("requests", "probes", "commands", "appends", "publications")
    stat = {k: costs[k] if natural(costs.get(k)) else None for k in fields}
    statuses = costs.get("statuses")
    valid = type(statuses) is list and len(statuses) == stat["requests"] and all(map(http, statuses))
    table = Counter(s//100 for s in statuses) if valid else {}
    shape = valid and all(x is not None for x in stat.values()) and [stat[k] for k in fields[2:]] == [6, 1, 1]
    out["writes"].append(dict(arm=arm, planned_native=8, planned_browser_completed=7,
                              browser_completed=len(writes), browser_timed=len(good), lost_fetch=int(number(lost)),
                              cost_recorded=int(bool(costs)), cost_shape=int(shape), **stat,
                              **{f"http_{c}xx": table[c] if valid else None for c in range(6)},
                              clocks_complete=int(len(good) == len(writes) == 7 and number(lost) and number(public)
                                                  and guest_ok),
                              **terminal))


def prefix(row):
    raw = row.get("marks")
    if type(raw) is not dict or not set(raw).issubset(set(MARKS[1:]) | {"failed"}):
        return {}, None
    marks = {"start": 0, **raw}
    failed = row.get("failure")
    last = MARKS.index(failed) if failed in MARKS else len(MARKS) - 1
    keys = MARKS[:last+1] + (("failed",) if failed is not None else ())
    if ("failure" not in row or set(marks) != set(keys) or (failed is not None and failed not in MARKS)
            or not all(number(marks[k]) for k in keys)
            or any(marks[a] > marks[b] for a, b in zip(keys, keys[1:]))):
        return {}, None
    return marks, MARKS[last] if failed is not None else None


def union(intervals):
    right = total = peak = active = 0
    edges = []
    for a, b in sorted(intervals):
        if b > a:
            total += max(0, b - max(a, right))
            right = max(right, b)
            edges.extend(((a, 1), (b, -1)))
    for _, delta in sorted(edges):
        active += delta
        peak = max(peak, active)
    return total, peak


def pressure(out, key, row, marks, failure, blocked):
    background = row.get("background")
    planned = ARRIVALS if key["overlap"] else ()
    seen, extra = defaultdict(list), 0
    for event in background if type(background) is list else []:
        if type(event) is dict and event.get("at") in planned:
            seen[event["at"]].append(event)
        else:
            extra += 1
    intervals, counts = [], Counter()
    finish = marks.get("failed", marks.get("returned"))
    for at in planned:
        events = seen[at]
        e = one(events)
        extra += max(len(events) - 1, 0)
        dispatched = at in marks
        start, stop, status = e.get("from"), e.get("until"), e.get("status")
        valid = (dispatched and number(start) and number(stop) and start == marks[at] and start <= stop and
                 http(status) and type(e.get("exact")) is bool)
        correct = valid and e["exact"] and status == 200
        state = ("correct" if correct else "failed" if valid else "invalid" if events else
                 "unissued" if blocked or (failure and not dispatched) else "unknown")
        counts[state] += 1
        counts["triggered"] += int(dispatched)
        counts["reported"] += len(events)
        if valid:
            intervals.append((start, stop))
        out["pressure"].append(dict(**key, arrival=at, records=len(events), triggered=int(dispatched),
                                    outcome=state, status=status if valid else None,
                                    from_ms=ms(start) if valid else None, until_ms=ms(stop) if valid else None,
                                    elapsed_ms=ms(stop-start) if valid else None,
                                    during_visit_ms=ms(min(finish, stop)-start) if valid else None,
                                    after_visit_ms=ms(max(0, stop-finish)) if valid else None))
    busy, peak = union(intervals)
    foreground = union([(a, min(b, finish)) for a, b in intervals])[0]
    proof = (type(background) is list and not extra and counts["correct"] == len(planned)
             and row.get("searchOk") is True)
    def intersection(begin, end):
        if not proof or begin not in marks or end not in marks:
            return None
        return ms(union([(max(a, marks[begin]), min(b, marks[end])) for a, b in intervals])[0])

    return dict(search_plan=len(planned), extra=extra, search_proof=int(proof),
                **{"search_"+k: counts[k] for k in ("triggered", "reported", "correct", "failed",
                                                     "invalid", "unissued", "unknown")},
                search_union_ms=ms(busy) if intervals else None,
                foreground_union_ms=ms(foreground) if intervals else None,
                during_app_ms=intersection("start-page-app", "create-page"),
                during_auth_hydration_ms=intersection("hydrate-sign-in", "fill-sign-in"),
                during_signin_ms=intersection("open-sign-in", "signed"),
                peak=peak if intervals else None)


def inbox(out, arm, data, terminal, setup_fault):
    plan = one(data["j7-plan", None])
    planned = (natural(plan.get("total")) and plan.get("total") == 32 and plan.get("arrivals") == list(ARRIVALS)
               and plan.get("cells") == [list(c) for c in CELLS]
               and all(type(c[1]) is bool for c in plan["cells"]))
    later = any(k in ("j7-ready", "j7-visit", "j7-ack", "j7-withdrawal") and v for (k, _), v in data.items())
    blocked = bool(setup_fault and planned and not later and terminal["host_fail"] == 1
                   and not any(terminal[k] for k in ("malformed", "duplicate_receipts", "host_pass", "host_skip")))
    ready, ack, withdrawn = (one(data[k, None]) for k in ("j7-ready", "j7-ack", "j7-withdrawal"))
    fixture = one(data["j7-fixture", None])
    costs = [fixture.get(k) for k in ("prepareMs", "fixtureMs", "totalMs")]
    paid = (type(fixture.get("preparedMessages")) is bool and all(map(number, costs))
            and sum(costs[:2]) <= costs[2])
    probes = ready.get("probes")
    warm = bool(natural(probes) and probes > 0 and number(ready.get("deliveryMs"))
                and number(ready.get("publicationProbeMs")))
    readback = [ack.get(k) for k in ("localMs", "summaryMs", "throughReadbackMs")]
    confirmed = all(map(number, readback)) and readback == sorted(readback)
    closed = number(withdrawn.get("missingMs"))
    controls = Counter()
    for tag, valid in (("j7-ack", confirmed), ("j7-withdrawal", closed)):
        controls["correct" if valid else "invalid" if data[tag, None] else
                 "unissued" if blocked else "unknown"] += 1
    out["controls"].append(dict(arm=arm, plan_ok=int(planned), setup_failed_before_seed=int(blocked),
                                seed_replies_plan=32, ready_ok=int(warm),
                                fixture_receipts=len(data["j7-fixture", None]),
                                prepared=int(fixture["preparedMessages"]) if paid else None,
                                prepare_ms=ms(costs[0]) if paid else None,
                                startup_ms=ms(costs[1]) if paid else None, total_ms=ms(costs[2]) if paid else None,
                                setup_probes=probes if warm else 0 if blocked else None,
                                ack_ok=int(confirmed), withdrawal_ok=int(closed), controls_planned=2,
                                **{"controls_"+k: controls[k] for k in ("correct", "invalid", "unknown", "unissued")},
                                **terminal))
    for label, value in (
        ("after-last-reply-to-delivery", ready.get("deliveryMs") if warm else None),
        ("after-birth-to-first-exact-search", ready.get("publicationProbeMs") if warm else None),
        ("mark-to-local", readback[0] if confirmed else None),
        ("mark-through-summary", readback[1] if confirmed else None),
        ("mark-through-readback", readback[2] if confirmed else None),
        ("back-after-withdrawal", withdrawn.get("missingMs") if closed else None),
    ):
        out["clocks"].append(dict(arm=arm, journey="J7", clock=label, planned=1, **distribution([value], 1)))

    counts = Counter()
    for ordinal, (device, overlap) in enumerate(CELLS):
        key = dict(arm=arm, ordinal=ordinal, device=device, overlap=int(overlap))
        rows = data["j7-visit", ordinal]
        row = one(rows)
        matched = row.get("device") == device and row.get("overlap") is overlap
        marks, failure = prefix(row) if matched else ({}, None)
        proof = pressure(out, key, row, marks, failure, blocked)
        geometry = row.get("geometry") if type(row.get("geometry")) is dict else {}
        top, scroll = geometry.get("topDelta"), geometry.get("scrollDelta")
        dist = number(top, -(10**12)) and number(scroll, -(10**12))
        cost = {k: row[k] if natural(row.get(k)) else None for k in ("reads", "countReads", "writes", "targetFailures")}
        usable = (bool(marks) and failure is None and cost["reads"] == 3 and cost["writes"] == 0
                  and cost["targetFailures"] == 0 and row.get("otherViewer") is False
                  and row.get("exactReads") is True and geometry.get("visible") is True and geometry.get("focused") is True)
        preserved = usable and dist and abs(top) <= 1 and abs(scroll) <= 1
        consistent = (bool(marks) and row.get("usable") is usable and row.get("preserved") is preserved
                      and None not in cost.values() and type(row.get("background")) is list
                      and all(type(row.get(k)) is bool for k in ("searchOk", "otherViewer", "exactReads")))
        success = consistent and preserved and bool(proof["search_proof"])
        state = ("correct" if success else "failed" if consistent else "invalid" if rows else
                 "unissued" if blocked else "unknown")
        counts[state] += 1
        out["inbox"].append(dict(**key, records=len(rows), outcome=state, failure_stage=failure,
                                 failed_ms=ms(marks.get("failed")), returned_ms=ms(marks.get("returned")),
                                 usable=int(usable), preserved=int(preserved),
                                 **{k:int(geometry[k]) if type(geometry.get(k)) is bool else None for k in ("focused", "visible")},
                                 top_abs_px=ms(abs(top)) if dist else None, scroll_abs_px=ms(abs(scroll)) if dist else None,
                                 **{k:int(row[k]) if type(row.get(k)) is bool else None for k in ("exactReads", "otherViewer")},
                                 **cost, **proof))
        for action, a, b in SEGMENTS:
            elapsed = marks[b] - marks[a] if a in marks and b in marks else None
            result = ("unissued" if blocked or (failure and a not in marks) else
                      "unknown" if not marks else "failed" if elapsed is None or (b == "returned" and not preserved)
                      else "correct")
            out["segments"].append(dict(**key, action=action, outcome=result, elapsed_ms=ms(elapsed),
                                        attempt_to_failure_ms=ms(marks["failed"]-marks[a])
                                        if failure and a in marks and b not in marks else None))
    out["offers"].append(dict(arm=arm, journey="J7", planned=len(CELLS),
                              **{k:counts[k] for k in ("correct", "failed", "invalid", "unissued", "unknown")}, **terminal))


def aggregated(out):
    buckets = defaultdict(list)
    for table, label in (("pressure", "arrival"), ("segments", "action")):
        for r in out[table]:
            for name in (r[label], "all") if table == "pressure" else (r[label],):
                buckets[r["arm"], table, name, r["overlap"]].append(r)
    for (arm, category, action, overlap), rows in buckets.items():
        classes = Counter(r["outcome"] for r in rows)
        times = [r["elapsed_ms"] for r in rows if r["outcome"] == "correct"]
        out["timing"].append(dict(arm=arm, category=category, action=action, overlap=overlap, planned=len(rows),
                                  **{k:classes[k] for k in ("correct", "failed", "invalid", "unissued", "unknown")},
                                  **distribution(times, len(rows))))
    for r in out["segments"]:
        if r["overlap"]:
            continue
        other = next(s for s in out["segments"] if s["arm"] == r["arm"] and s["action"] == r["action"]
                     and s["device"] == r["device"] and s["overlap"])
        visits = [v for v in out["inbox"] if v["arm"] == r["arm"] and v["device"] == r["device"]]
        paired = r["outcome"] == other["outcome"] == "correct" and all(v["outcome"] == "correct" for v in visits)
        out["pairs"].append(dict(arm=r["arm"], device=r["device"], action=r["action"],
                                 quiet=r["outcome"], pressure=other["outcome"], paired=int(paired),
                                 pressure_minus_quiet_ms=round(other["elapsed_ms"] - r["elapsed_ms"], 3)
                                 if paired else None))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("logs", nargs="+", type=Path, help="One independent check.log per arm, in offer order")
    cli.add_argument("--out", required=True, type=Path)
    cli.add_argument("--inbox-only", action="store_true", help="Only J7 was scheduled in each supplied log")
    args = cli.parse_args()
    out, seen = defaultdict(list), set()
    for arm, path in enumerate(args.logs, 1):
        data, bad, case, fault, fingerprint = ledger(path)
        if fingerprint in seen:
            cli.error("Duplicate log input. Supply a single copy of each independent arm.")
        seen.add(fingerprint)
        if args.inbox_only:
            if bad[0] or any(tag.startswith("manuscript-") for tag, _ in data) or any(k[0] == 0 for k in case):
                cli.error("The inbox-only selection cannot omit an observed author or guest offer.")
        else:
            author(out, arm, data, terminal_fields(data, bad, case, 0))
        inbox(out, arm, data, terminal_fields(data, bad, case, 1), fault)
    aggregated(out)
    args.out.mkdir(parents=True, exist_ok=True)
    for name, rows in out.items():
        with (args.out / f"private_{name}.csv").open("w", newline="") as handle:
            table = csv.DictWriter(handle, lineterminator='\n', fieldnames=list(dict.fromkeys(k for r in rows for k in r)))
            table.writeheader()
            table.writerows(rows)


if __name__ == "__main__":
    try:
        main()
    except OSError:
        raise SystemExit("Cannot read a log or write the aggregate report.") from None

