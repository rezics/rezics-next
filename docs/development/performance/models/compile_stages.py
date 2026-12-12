"""Attribute M1 synchronous compile spans to boot, setup and each release. Requires release_onset.py."""
import argparse
import csv
import json
import math
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path

import release_onset as onset


ARMS = (("lazy", "forward"), ("prepared", "forward"), ("prepared", "reverse"), ("lazy", "reverse"))
HOST = ("host", "mount", "router")
POST = ("post-raw", "post-input", "post-response")
STAGES = set(HOST)
for site in (*POST, "other", "other-raw"):
    STAGES.update((site + "/compile", site + ("/check" if site.endswith("-raw") else "/validate")))
FIELDS = {"phase", "stage", "start", "ms", "cpuMs", "requestStart"}
EPS = 1e-6  # milliseconds, for reconstructed endpoints only


def require(ok, message):
    if not ok:
        raise ValueError(message)


def number(value):
    return type(value) in (int, float) and math.isfinite(value) and value >= 0


def phase_index(phase):
    """Match the stored numeric clock exactly before any display rounding."""
    index = defaultdict(list)
    for action in phase["attempts"]:
        for n, call in enumerate(action["http"], 1):
            require(number(call["startMs"]), "bad call clock")
            index[call["startMs"]].append((action["name"], n))
    return index


def trace(raw, phases):
    events = json.loads(raw)
    require(isinstance(events, list) and events, "missing timing spans")
    clocks = {n: phase_index(ph) for n, ph in phases.items()}
    by_phase = defaultdict(list)
    last_phase, last_end = -1, 0
    for seq, e in enumerate(events):
        require(isinstance(e, dict) and set(e) == FIELDS, "bad timing fields")
        p, owner = e["phase"], e["requestStart"]
        require(type(p) is int and 0 <= p <= 10 and e["stage"] in STAGES, "unknown timing phase or site")
        require(all(number(e[k]) for k in ("start", "ms", "cpuMs")), "bad interval")
        end = e["start"] + e["ms"]
        require(number(end) and (p > last_phase or p == last_phase and end + EPS >= last_end),
                "out-of-order stage completions")
        last_phase, last_end = p, end
        action = call = None
        if owner is not None:
            require(number(owner) and p and owner <= e["start"] and len(clocks[p][owner]) == 1,
                    "unmatched or ambiguous issuer")
            action, call = clocks[p][owner][0]
        e.update(seq=seq, end=end, action=action, call=call, parent=None, children=0.0)
        by_phase[p].append(e)

    # m1Stage is synchronous and logs on exit. Only direct children consume the parent's wall.
    hosts = 0
    for p, spans in by_phase.items():
        stack = []
        for e in sorted(spans, key=lambda s: (s["start"], -s["end"], -s["seq"])):
            while stack and e["start"] >= stack[-1]["end"] - EPS:
                stack.pop()
            if stack:
                parent = stack[-1]
                require(e["end"] <= parent["end"] + EPS and e["seq"] < parent["seq"]
                        and e["requestStart"] == parent["requestStart"], "crossing or inconsistent spans")
                require(parent["stage"] in HOST or parent["stage"].endswith("/validate")
                        and e["stage"] == parent["stage"].split("/")[0] + "/compile", "unexpected nesting")
                parent["children"] += e["ms"]
                e["parent"] = parent["stage"]
            e["host"] = None
            if p == 0:
                if e["stage"] == "host":
                    require(not stack, "nested host")
                    hosts += 1
                if (stack[0] if stack else e)["stage"] == "host":
                    e["host"] = hosts
                e["window"] = "boot" if e["host"] else "setup"
            else:
                frame = phases[p]["frame"]
                visit, drain = frame["visitMs"], frame["endMs"]
                require(number(visit) and number(drain) and 0 < visit <= drain, "bad frame")
                if e["end"] <= visit + EPS:
                    e["window"] = "visits"
                elif e["start"] >= drain - EPS:
                    e["window"] = "after"
                else:
                    require(e["start"] >= visit - EPS and e["end"] <= drain + EPS, "stage crosses frame")
                    e["window"] = "drain"
                require(e["window"] == "visits" or e["requestStart"] is None, "issuer outside visits")
            stack.append(e)

    # productionActions, native content system and Community each mount a Kernel.
    require(hosts >= 3, "incomplete fixture boot")
    footprint = Counter((e["host"], e["stage"], e["parent"]) for e in events if e["stage"] in HOST)
    require(footprint == Counter((h, stage, None if stage == "host" else "host")
                                 for h in range(1, hosts+1) for stage in HOST), "incomplete host composition")
    for p in range(4, 11):
        recorded = {e["requestStart"] for e in by_phase[p] if e["action"] == "vote" and e["call"] == 1}
        puts = {a["http"][0]["startMs"] for a in phases[p]["attempts"]
                if a["name"] == "vote" and a["http"] and a["http"][0]["method"] == "PUT"}
        require(puts and puts <= recorded, "missing vote handler evidence")
    for p in (9, 10):
        require(any(reply(e) for e in by_phase[p]), "no reply handler evidence on release")
    return events


def reply(e):
    return e["action"] == "reply" and e["call"] == 1


def wall(events):
    return sum(e["ms"] for e in events)


def cpu(events):
    return sum(e["cpuMs"] for e in events)


def breakdown(tables, arm, phases, events):
    boot = [("boot", e["host"]) for e in events if e["stage"] == "host"] + [("setup", None)]
    frames = [("visits", None), ("drain", None), ("after", None)]
    for p in range(11):
        ph = phases.get(p)
        info = dict(arm, number=p, phase=ph["name"] if ph else "startup", exposure=max(0, p-8))
        for window, host in (frames if ph else boot):
            spans = [e for e in events if e["phase"] == p and e["window"] == window and e["host"] == host]
            roots = [e for e in spans if not e["parent"]]
            compiles = [e for e in spans if e["stage"].endswith("/compile")]
            post = [e for e in compiles if e["stage"].startswith("post-")]
            source = dict(info, window=window, host=host)
            if window == "visits" and p >= 9:
                for writer in onset.WRITERS:
                    action, = (a for a in ph["attempts"] if a["name"] == writer)
                    first = action["http"][0]
                    start, sql = first["startMs"], first["firstSqlMs"]
                    require(sql is None or number(sql) and sql >= start, "bad first SQL clock")
                    own = [e for e in compiles if e["requestStart"] == start]

                    def overlap(group):
                        if sql is None:
                            return None
                        return sum(max(0, min(e["end"], sql)-max(e["start"], start)) for e in group)

                    tables["stage_writers"].append(dict(source, writer=writer, start_ms=start,
                        kernel_ms=first["kernelMs"], to_sql_ms=sql-start if sql is not None else None,
                        own_compiles=len(own), own_compile_ms=wall(own), own_compile_cpu_ms=cpu(own),
                        own_before_sql_ms=overlap(own), any_compile_before_sql_ms=overlap(compiles),
                        any_post_before_sql_ms=overlap(post), any_stage_before_sql_ms=overlap(roots)))
            measured = window == "visits"
            tables["stage_windows"].append(dict(source, spans=len(spans), outer_ms=wall(roots),
                outer_cpu_ms=cpu(roots), compiles=len(compiles), compile_ms=wall(compiles),
                compile_cpu_ms=cpu(compiles), post_compiles=len(post), post_compile_ms=wall(post),
                post_compile_cpu_ms=cpu(post), replay_ms=ph["elapsedMs"] if measured else None,
                replay_cpu_ms=sum(ph["processCpuUs"].values())/1000 if measured else None))
            groups = defaultdict(list)
            for e in spans:
                groups[e["stage"], e["parent"]].append(e)
                if e["stage"] in HOST or e["stage"].endswith("/compile") or e["stage"].startswith("post-"):
                    tables["stage_spans"].append(dict(source, stage=e["stage"], parent=e["parent"],
                        action=e["action"], call=e["call"], request_ms=e["requestStart"],
                        start_ms=e["start"], end_ms=e["end"], ms=e["ms"], cpu_ms=e["cpuMs"]))
            for (stage, parent), group in groups.items():
                tables["stages"].append(dict(source, stage=stage, parent=parent, count=len(group),
                    attached=sum(e["requestStart"] is not None for e in group), inclusive_ms=wall(group),
                    outside_children_ms=max(0, wall(group)-sum(e["children"] for e in group)),
                    inclusive_cpu_ms=cpu(group), max_ms=max(e["ms"] for e in group)))


def sites(tables, arm, events, receipt, digest):
    for site in POST:
        compiles = [e for e in events if e["stage"] == site + "/compile"]
        boot = [e for e in compiles if e["window"] == "boot"]
        probe = site + ("/check" if site.endswith("-raw") else "/validate")
        row = dict(arm, site=site, events=len(events), compiles=len(compiles),
            boot=len(boot), boot_ms=wall(boot), boot_cpu_ms=cpu(boot),
            setup=sum(e["window"] == "setup" for e in compiles),
            lead=sum(e["window"] == "visits" and e["phase"] <= 8 for e in compiles),
            outside_visits=sum(e["window"] in ("drain", "after") for e in compiles))
        for n, label in ((9, "first"), (10, "repeat")):
            visit = [e for e in compiles if e["phase"] == n and e["window"] == "visits"]
            row[label+"_compiles"] = len(visit)
            row[label+"_ms"] = wall(visit)
            row[label+"_cpu_ms"] = cpu(visit)
            row[label+"_reply_checks"] = sum(e["phase"] == n and e["stage"] == probe and reply(e) for e in events)
        tables["stage_sites"].append(dict(row, timing_sha256=digest, ledger_sha256=receipt["ledger_sha256"],
                                          worker_sha256=receipt["worker_sha256"]))


def reduce(root):
    tags = [f"m1-compile-{i}-{v}-{d}" for i, (v, d) in enumerate(ARMS, 1)]
    expected = {f"timing-{tag}.json" for tag in tags}
    require({p.name for p in root.glob("timing-m1-compile-*.json")} == expected,
            "expected exactly four ABBA timing files")
    ledgers = {tag + suffix for tag in tags for suffix in (".jsonl", "-worker.jsonl")}
    require({p.name for p in root.glob("m1-compile-*.jsonl")} == ledgers,
            "expected exactly four ABBA ledger pairs")
    receipts = onset.aggregate(root, prepared=True)["receipts"]
    # An admission miss has no handler span. It must still have a scheduled, empty slot.
    # Preserve the native outcome and score separately from clock coverage.
    require(len(receipts) == 4 and all(r["in_order"] and r["phases"] == r["plans"] == 10 for r in receipts),
            "missing or unordered ABBA ledgers, inspect release_onset.py --prepared output")
    tables = defaultdict(list)
    for i, ((variant, direction), tag, receipt) in enumerate(zip(ARMS, tags, receipts), 1):
        arm = dict(arm=i, variant=variant, direction=direction, complete=receipt["complete"])
        require(all(receipt[k] == value for k, value in arm.items()), "arm disagreement")
        rows, digest = onset.load(root / (tag + ".jsonl"))
        require(receipt["ledger_sha256"] == digest, "ledger changed during reduction")
        phases = {n: ph for n, ph in enumerate((r for r in rows if r["event"] == "phase"), 1)}
        order = onset.RELEASE if direction == "forward" else onset.RELEASE[::-1]
        expected = [*onset.LEAD, *order]
        require([p["name"] for p in phases.values()] == expected, "wrong phase order")
        plans = [r for r in rows if r["event"] == "plan"]
        for n, name in enumerate(expected, 1):
            plan = onset.slots(name, variant)
            require(plans[n-1]["name"] == name and Counter(map(tuple, plans[n-1]["plan"])) == Counter(plan),
                    "unmatched offer")
            for a in onset.phase_actions(phases[n], plan):
                require(not a.get("missing"), "missing attempt record")
                if a["dispatchedMs"] is None:
                    require(not a["http"] and a["completedMs"] is None, "work on unissued slot")
        raw = (root / ("timing-" + tag + ".json")).read_bytes()
        try:
            events = trace(raw, phases)
            breakdown(tables, arm, phases, events)
            sites(tables, arm, events, receipt, sha256(raw).hexdigest())
        except ValueError as exc:
            raise ValueError(f"{tag} — {exc}") from exc
    return tables


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", action="store_true", required=True, help="lazy/prepared ABBA only")
    parser.add_argument("root", type=Path, help="directory with four timing, four visit and four worker files")
    parser.add_argument("--out", type=Path, required=True, help="directory for compile_stage*.csv")
    args = parser.parse_args()
    tables = reduce(args.root)
    args.out.mkdir(parents=True, exist_ok=True)
    for name, rows in tables.items():
        with (args.out / f"compile_{name}.csv").open("w", newline="", encoding="utf-8") as stream:
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
            writer.writeheader()
            for row in rows:
                writer.writerow({k: round(v, 6) if isinstance(v, float) else v for k, v in row.items()})


if __name__ == "__main__":
    main()
