"""R1 aggregate reducer. The fixed schedule is authoritative even with no artifact."""
from collections import Counter, defaultdict
import argparse
import csv
from hashlib import sha256
from math import ceil
from pathlib import Path
import json

ORDER = ["idle", "hot", "spread", "spread", "hot", "idle"]
ROUNDS = 12
VISITS = ("feed", "page", "guest", "ack", "personal")
CONTROLS = ("disabled", "discarded", "sameKey", "privateBeforeRelay", "priorPublic", "sameState",
            "conflict", "oneSet", "switch", "privateSwitch", "oneSwitch", "clear", "oneClear",
            "oldKey", "oldNoop", "stillClear", "staleFenced")
TARGET = 250
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path)
parser.add_argument("--out", type=Path, help="Write aggregate tables without raw requests or identities")
options = parser.parse_args()
directory = options.directory
path = directory if directory.name == "r1-pressure.jsonl" else directory / "r1-pressure.jsonl"
rows = []
bad = 0
if path.is_file():
    with path.open(encoding="utf-8", errors="replace") as source:
        for line in source:
            try:
                row = json.loads(line)
                if isinstance(row, dict) and isinstance(row.get("tag"), str):
                    rows.append(row)
                else:
                    bad += 1
            except ValueError:
                bad += 1


def ratio(a, b):
    return round(a / b, 4) if b else None


def stats(values):
    numbers = sorted(v for v in values if v is not None)
    result = {"n": len(numbers)}
    if numbers:
        result.update(mean=ratio(sum(numbers), len(numbers)), total=round(sum(numbers), 3),
                      max=round(numbers[-1], 3))
        for p in (50, 95, 99):
            result[f"p{p}"] = round(numbers[ceil(p * len(numbers) / 100) - 1], 3)
    return result


def select(tag, phase=None):
    return [r for r in rows if r["tag"] == tag and r.get("phase") == phase]


def single(tag, phase=None):
    a = select(tag, phase)
    return a[0] if len(a) == 1 else {}


def planned(shape):
    slots = {}
    for r in range(ROUNDS):
        for role in VISITS:
            if shape == "idle" and role in ("ack", "personal"):
                continue
            width = 4 if role == "guest" else 2 if role in ("ack", "personal") else 1
            for lane in range(width):
                slots[r, role, lane] = r * 1000 + ((250 if lane < 2 else 700) if role == "guest" else 0)
    return slots


def metric(events):
    denominator = len(events)
    visits = [s["visit"] for s in events if s.get("visit")]
    good = [r for r in visits if r.get("ok")]
    timely = sum(r["end"] - r["due"] <= TARGET for r in good)
    return dict(planned=denominator, issued=sum("issue" in s for s in events), completed=len(visits),
                returned=sum(r["status"] != 0 for r in visits), noReply=sum(r["status"] == 0 for r in visits),
                unissued=dict(Counter(s["skip"]["reason"] for s in events if "skip" in s)),
                noTrigger=sum(bool(s.get("noTrigger")) for s in events),
                unknown=sum(not ("issue" in s or "skip" in s or s.get("noTrigger")) for s in events),
                noRecordedResult=sum("issue" in s and "visit" not in s for s in events),
                correct=len(good), wrongOrLost=len(visits)-len(good), failedOrMissing=denominator-len(good),
                status=dict(Counter(r["status"] for r in visits)), timely250=timely,
                missed250=denominator-timely, lateCorrect=len(good)-timely,
                dueToIssueMs=stats(s["issue"]["started"] - s["issue"]["due"] for s in events if "issue" in s),
                allElapsedMs=stats(r["end"]-r["started"] for r in visits),
                correctFromDueMs=stats(r["end"]-r["due"] for r in good),
                bytes=stats(r["bytes"] for r in visits), sql=stats(r["sql"] for r in visits),
                sqlErrors=sum(r["failed"] for r in visits), deadlocks=sum(r["deadlocks"] for r in visits),
                serialization=sum(r["serial"] for r in visits), rollback=sum(r["rollbacks"] for r in visits))


def read_phase(i, shape):
    due = planned(shape)
    slots = {k: {} for k in due}
    defects = Counter()
    for tag in ("issue", "visit", "skip", "receipt", "probe"):
        for row in select(tag, i):
            role = {"receipt": "ack", "probe": "guest"}.get(tag, row.get("role"))
            key = (row["round"], role, row["lane"])
            if key not in slots or tag in slots[key] or row.get("due", due.get(key)) != due.get(key):
                defects["extraOrDuplicate"] += 1
                continue
            slots[key][tag] = row
    for (r, role, lane), s in slots.items():
        if role == "personal":
            prior = slots[r, "ack", lane]
            if "skip" in prior or ("visit" in prior and not prior["visit"].get("ok")):
                s["noTrigger"] = True
        if ("issue" in s and ("skip" in s or s.get("noTrigger"))) or ("visit" in s and "issue" not in s):
            defects["issueConflict"] += 1
        if "visit" in s:
            v = s["visit"]
            if (s.get("issue", {}).get("started") != v["started"] or v["end"] < v["started"]
                    or v["started"] < v["due"] or v["sql"] != v["ended"] or not v["sql"]):
                defects["inconsistentVisit"] += 1
        if role == "guest" and "probe" not in s:
            defects["missingBracket"] += 1
        if role == "ack" and "receipt" not in s:
            defects["missingReceiptAudit"] += 1

    def by(role):
        return [s for (r, action, lane), s in slots.items() if action == role]

    actions = {role: metric(by(role)) for role in VISITS}
    voters = by("ack")
    accepted = len([s for s in voters if s.get("receipt", {}).get("changed")])
    readback = []
    resumed = []
    for (r, action, lane), s in slots.items():
        if action != "ack":
            continue
        a = s.get("visit", {})
        p = slots[r, "personal", lane].get("visit", {})
        proof = s.get("receipt", {})
        if proof and (proof["ack"] != bool(a.get("ok")) or proof["personal"] != bool(p.get("ok"))):
            defects["inconsistentReceipt"] += 1
        if a.get("ok") and p.get("ok"):
            readback.append(p["end"] - a["end"])
            resumed.append(p["started"] - a["end"])
            if p["started"] < a["end"]:
                defects["prematureRead"] += 1

    cash = single("price", i)
    audit = single("audit", i)
    stop = single("stop", i)
    worker = cash.get("worker", {})
    effects = worker.get("effects", [])
    fg = cash.get("fg", {})
    observer = cash.get("inspector", {})
    bg = worker.get("outside", {})
    foreground = sum(s["visit"]["sql"] for s in slots.values() if "visit" in s)
    cmd = sum(s["visit"]["sql"] for s in voters if "visit" in s)
    reads = sum(s["visit"]["sql"] for s in by("personal") if "visit" in s)
    projection = sum(s["sql"] for s in effects)
    unexplained = (fg["calls"] - observer["sql"] - fg["outside"]["sql"] - foreground) if fg else None
    direct = [e for e in effects if e["counter"]]
    if unexplained != 0 or not cash.get("attribution"):
        defects["incompleteAttribution"] += 1
    if not worker or worker["calls"] != projection + bg["sql"] or worker["active"]:
        defects["unreconciledWorker"] += 1
    if len(effects) != accepted or any(not e["ok"] or e["commits"] != 1 or e["counter"] not in (0, 1)
                                      or e["ended"] != e["sql"] or e["failed"] for e in effects):
        defects["effectDelivery"] += 1
    # Keep the original five-or-six-statement gate, even when all counters and receipts are exact.
    for e in effects:
        if e["sql"] != 5 + e["counter"]:
            defects["effectSqlShape"] += 1
    if (any(m.get("deadlocks") for m in [observer, bg, fg.get("outside", {}), *effects])
            or any(m["deadlocks"] for m in actions.values())):
        defects["deadlock"] += 1
    if audit.get("changed") != accepted or audit.get("events") != accepted:
        defects["eventMismatch"] += 1
    if len(select("final", i)) != 4 or not audit.get("finalOk"):
        defects["missingCleanDrain"] += 1
    active = select("pulse", i)
    drains = select("drain", i)
    if sorted(row["round"] for row in active) != list(range(ROUNDS)) or not drains:
        defects["queueCoverage"] += 1
    checks = select("probe", i)
    visible = select("visible", i)
    width = {"idle": 0, "hot": 1, "spread": 2}[shape]
    planned_groups = ROUNDS * width
    if (sorted((r["round"], r["lane"]) for r in visible) !=
            [(r, n) for r in range(ROUNDS) for n in range(width)]):
        defects["publicGroupCoverage"] += 1
    observed = [r for r in visible if r["activeMs"] is not None]
    price = dict(issuerCpuMs=fg.get("cpuMs"), issuerElapsedMs=fg.get("elapsedMs"),
                 stopMs=stop.get("at"), stopActive=stop.get("concurrent"), stopActors=stop.get("commands"),
                 peak=cash.get("peak"), foregroundCalls=foreground, foregroundOutside=fg.get("outside"),
                 inspector=observer, unreconciled=unexplained, workerCalls=worker.get("calls"),
                 workerCpuMs=worker.get("cpuMs"), workerElapsedMs=worker.get("elapsedMs"),
                 workerOutside=bg, effectAttempts=len(effects), successfulEffects=sum(e["ok"] for e in effects),
                 counterUpdates=len(direct), fenced=sum(e["ok"] and not e["counter"] and e["sql"] == 5
                                                        for e in effects),
                 effectMs=stats(e["ms"] for e in effects), counterMs=stats(e["counterMs"] for e in direct),
                 counterToCommitMs=stats(e["counterToCommitMs"] for e in direct),
                 effectSql=projection, expectedEffectSql=5*len(effects)+len(direct),
                 workerUnfinished=bg["sql"]-bg["ended"] if bg else None, commandSql=cmd, personalSql=reads,
                 perDurableChange=dict(command=ratio(cmd, accepted), personal=ratio(reads, accepted),
                                       effect=ratio(projection, accepted),
                                       commandPersonalEffect=ratio(cmd+reads+projection, accepted),
                                       wholeWorker=ratio(worker.get("calls", 0), accepted) if worker else None))
    state = dict(changed=accepted, noEffect=audit.get("noEffect"),
                 noAckButChanged=sum(s.get("receipt", {}).get("changed", False)
                                     and not s.get("visit", {}).get("ok") for s in voters),
                 ackNotProvenChanged=sum(bool(s.get("visit", {}).get("ok"))
                                         and not s.get("receipt", {}).get("fresh") for s in voters),
                 confirmedPrivate=len(readback), ackToPersonalMs=stats(readback),
                 ackToPersonalDispatchMs=stats(resumed),
                 plannedPublicTargets=planned_groups, eligible=sum(r["eligible"] for r in visible),
                 activeConfirmed=len(observed), unconfirmed=planned_groups-len(observed),
                 slotWeightConfirmed=sum(r["size"] for r in observed),
                 finalOnly=sum(r["current"] and r["activeMs"] is None and audit.get("finalOk", False)
                               for r in visible),
                 overtakenOrUnseen=sum(r["eligible"] and not r["current"] and r["activeMs"] is None for r in visible),
                 publicFirstAckMs=stats(r["activeMs"] for r in observed),
                 publicLastAckMs=stats(r["lastAckMs"] for r in observed),
                 publicOfferedMs=stats(r["offeredMs"] for r in observed),
                 bracketRaces=sum(not r["stable"] for r in checks), exactGuestSamples=sum(r["exact"] for r in checks),
                 invalidProjection=cash.get("invalid"))
    queue = dict(samples=len(active), peakUnsettled=max((q["events"]-q["done"] for q in active), default=None),
                 peakOpen=max((q["open"] for q in active), default=None),
                 peakPending=max((q["pending"] for q in active), default=None),
                 oldestRecordedMs=max((q["age"] for q in active+drains), default=None),
                 firstAfterStop=drains[0] if drains else None, final=drains[-1] if drains else None,
                 drainFromDueMs=cash["drain"]-ROUNDS*1000 if cash else None,
                 drainFromLastAckMs=audit.get("afterLastAck"), drained=cash.get("drained"))
    if not audit.get("ok") or not cash.get("drained") or any(m["failedOrMissing"] for m in actions.values()):
        defects["incompleteArm"] += 1
    return dict(index=i, shape=shape, complete=not defects, defects=dict(defects), visits=actions,
                state=state, price=price, queue=queue), slots


results = [read_phase(i, shape) for i, shape in enumerate(ORDER)]
arms = [r[0] for r in results]
slots = [r[1] for r in results]
setup = single("setup")
warm = single("warm")
plan = single("plan")
control = select("control")
recovery = single("recovery")
controls_ok = ([x["name"] for x in control] == list(CONTROLS) and all(x["ok"] for x in control)
               and recovery.get("ok") is True)
layout = (warm.get("sent") == 98 and warm.get("effects") == 98
          and setup.get("feed") and setup.get("page") and setup.get("separate")
          and setup.get("sourceHomes") == 2 and setup.get("targetHomes") == 4)
coverage = (not bad and plan.get("plan") == ORDER and plan.get("seconds") == ROUNDS
            and plan.get("releaseLimit") == 200 and plan.get("maxChains") == 8
            and [r.get("phase") for r in rows if r["tag"] == "begin"] == list(range(len(ORDER)))
            and not select("incomplete") and single("complete").get("ok") is True)
usable = bool(layout and coverage and controls_ok and all(a["complete"] for a in arms))


def difference(i, j):
    # Pair only the same reader, scheduled round and lane. Keep the two orderings separate.
    output = {}
    for role in ("feed", "page", "ack", "personal"):
        if role in ("ack", "personal") and "idle" in (ORDER[i], ORDER[j]):
            continue
        deltas = []
        sql = []
        for key, source in slots[i].items():
            if key[1] != role:
                continue
            a = source.get("visit", {})
            b = slots[j][key].get("visit", {})
            if a.get("ok") and b.get("ok"):
                deltas.append((b["end"]-b["due"])-(a["end"]-a["due"]))
                sql.append(b["sql"]-a["sql"])
        output[role] = {"fromDueMs": stats(deltas), "sql": stats(sql),
                        "missed250": arms[j]["visits"][role]["missed250"]-arms[i]["visits"][role]["missed250"]}
    return output


def pool(indices):
    all_slots = [s for i in indices for s in slots[i].values()]
    active = [r for i in indices for r in select("visible", i) if r["activeMs"] is not None]
    receipts = [s["receipt"] for s in all_slots if "receipt" in s]
    counts = sum(arms[i]["state"]["plannedPublicTargets"] for i in indices)
    by_command = {}
    for step, name in enumerate(("set", "switch", "clear")):
        if not counts:
            break
        pairs = [(s, slots[i][r, "personal", lane]) for i in indices
                 for (r, role, lane), s in slots[i].items() if role == "ack" and r % 3 == step]
        targets = [r for i in indices for r in select("visible", i) if r["round"] % 3 == step]
        changed = sum(s.get("receipt", {}).get("changed", False) for s, _ in pairs)
        by_command[name] = {
            "ack": metric([s for s, _ in pairs]), "personal": metric([p for _, p in pairs]),
            "changed": changed,
            "commandSqlPerChange": ratio(sum(s.get("visit", {}).get("sql", 0) for s, _ in pairs), changed),
            "personalSqlPerChange": ratio(sum(p.get("visit", {}).get("sql", 0) for _, p in pairs), changed),
            "ackToPersonalMs": stats(p["visit"]["end"] - s["visit"]["end"] for s, p in pairs
                                     if s.get("visit", {}).get("ok") and p.get("visit", {}).get("ok")),
            "plannedTargets": counts // 3, "targetLagMs": stats(r["activeMs"] for r in targets),
        }
    return dict(calls=metric(all_slots), changed=sum(r["changed"] for r in receipts),
                byIntendedCommand=by_command,
                qualifiedPrivate=sum(r["personal"] and r["fresh"] for r in receipts),
                plannedTargets=counts, confirmedTargets=len(active),
                targetLagMs=stats(r["activeMs"] for r in active),
                targetLagUnavailable=counts-len(active),
                byRole={role: metric([s for i in indices for k, s in slots[i].items() if k[1] == role])
                        for role in VISITS})


summary = {
    "present": path.is_file(), "malformedLines": bad, "warm": warm, "setup": setup,
    "incomplete": select("incomplete"),
    "completeAccounting": usable, "recordedPass": single("complete").get("ok"),
    "allPublicTargetsObserved": usable and all(a["state"]["unconfirmed"] == 0 for a in arms),
    "allCalls": metric([s for phase in slots for s in phase.values()]),
    "byShape": {shape: pool([i for i, name in enumerate(ORDER) if name == shape])
                for shape in ("idle", "hot", "spread")},
    "arms": arms, "control": control, "controlComplete": controls_ok, "recovery": recovery,
    "matched": [
        {"base": i, "other": j, "otherMinusBase": difference(i, j) if usable else None}
        for i, j in ((0, 1), (0, 2), (2, 1), (5, 4), (5, 3), (3, 4))
    ],
}
def write_summary(destination):
    digest = sha256(path.read_bytes()).hexdigest() if path.is_file() else ""
    tables = defaultdict(list)
    for arm in arms:
        state, q, cost = arm["state"], arm["queue"], arm["price"]
        scalar = {k: v for obj in (state, q, cost) for k, v in obj.items()
                  if not isinstance(v, (dict, list))}
        tables["arms"].append(dict(index=arm["index"], shape=arm["shape"], complete=int(arm["complete"]),
                                   defects=json.dumps(arm["defects"], sort_keys=True), **scalar,
                                   ledger_sha256=digest))
    for shape, group in summary["byShape"].items():
        for role, m in group["byRole"].items():
            if m["planned"]:
                tables["calls"].append(dict(shape=shape, role=role,
                    **{k: v for k, v in m.items() if isinstance(v, int)}, unissued=sum(m["unissued"].values()),
                    sql=m["sql"].get("total"), bytes=m["bytes"].get("total"),
                    **{"correct_due_"+k: m["correctFromDueMs"].get(k) for k in ("p50", "p95", "p99", "max")}))
        for operation, b in group["byIntendedCommand"].items():
            if b["ack"]["planned"]:
                tables["changes"].append(dict(shape=shape, operation=operation, changed=b["changed"],
                    planned=b["ack"]["planned"], timelyAcknowledged=b["ack"]["timely250"],
                    timelyPersonal=b["personal"]["timely250"], plannedTargets=b["plannedTargets"],
                    commandSqlPerChange=b["commandSqlPerChange"], personalSqlPerChange=b["personalSqlPerChange"],
                    **{"public_"+k: b["targetLagMs"].get(k) for k in ("n", "p50", "p95", "p99", "max")},
                    **{"private_"+k: b["ackToPersonalMs"].get(k) for k in ("n", "p50", "p95", "p99", "max")}))
    destination.mkdir(parents=True, exist_ok=True)
    for key, data in tables.items():
        if not data:
            continue
        with (destination/f"reaction_pressure_{key}.csv").open("w", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=list(dict.fromkeys(k for row in data for k in row)),
                                    lineterminator="\n")
            writer.writeheader()
            writer.writerows(data)


if options.out:
    write_summary(options.out)
print(json.dumps(summary, indent=2, allow_nan=False))
