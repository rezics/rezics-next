"""Reprice a complete product block. Arguments are private native runner logs, in run order."""
import json
from math import floor, isclose, isfinite
from pathlib import Path
import sys

MIX = dict(forum=35, wiki=25, chapter=15, search=10, vote=10, reply=4, create=1)
RATES = (20, 60, 120, 1000)
TARGET = {"forum": 150, "wiki": 100}
HEADROOM = 0.80
CLIENTS = 32
MODULES = set("access command content database http presentation search semantic rating route request "
              "account community composition unknown".split())
OWNERS = MODULES | set("pg httpLibrary otherDependency runtime package other".split())
GROUPS = set("access account auth content reaction semantic route rating community realm presentation "
             "identity taxonomy social transaction other".split())
CONTROLS = set("begin commit rollback set savepoint release".split())
OPERATIONS = CONTROLS | set("""
    core.partition access.account access.erasure access.membership access.resource_role_grant
    access.resource_grant access.role access.session access.lifecycle_coordination community.realm
    community.realm_revision community.ban community.membership content.post content.thread
    content.revision content.publication_policy content.reaction content.watch content.board
    semantic.subject semantic.revision semantic.fact semantic.candidate semantic.redirect
    semantic.adoption semantic.outbound_link semantic.inbound_link semantic.retraction
    semantic.record_lifecycle semantic.statement_disclosure semantic.hidden_candidate
    clock settings unclassified
""".split())


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def counts(values, labels):
    require(set(values) <= labels and all(type(n) is int and n >= 0 for n in values.values()), "bad counters")
    return values


def extract(path):
    """Pair foreground and audit receipts. Drop exact console reprints, never pool retries."""
    seen = set()
    block = {}
    sequence = []
    for line in Path(path).read_text().splitlines():
        if not line.startswith("Product "):
            continue
        fields = line.split(" ", 2)
        if len(fields) != 3:
            continue
        _, key, rest = fields
        if key not in {"listener", "reads", "samples", "arrivals", "block"}:
            continue
        require(key not in block, "partial or duplicate receipt")
        block[key] = rest
        if key != "block":
            continue
        fingerprint = tuple(sorted(block.items()))
        if fingerprint in seen:
            block = {}
            continue
        seen.add(fingerprint)
        block = {key: json.loads(value) for key, value in block.items()}
        require(len({r["rate"] for r in block.values()}) == 1, "mixed rates")
        require("reads" not in block or "samples" not in block, "overlapping profilers")
        listener, arrivals, score = (block[name] for name in ("listener", "arrivals", "block"))
        complete, occ = arrivals["complete"], arrivals["occupancy"]
        require({k: v["offered"] for k, v in complete.items()} == MIX, "wrong mix")
        require(100 - sum(row["unissued"] for row in complete.values()) == score["issued"], "lost offer")
        require(sum(row["timely"] for row in complete.values()) == score["timely"], "wrong score")
        require(0 <= score["timely"] <= score["correct"] <= score["issued"] <= 100, "invalid totals")
        require(isclose(occ["windowMs"] * score["rate"], 100000), "wrong window")
        for name in ("slotMs", "tailMs"):
            require(isclose(sum(r[name] for r in occ["lanes"].values()), occ[name]), "missing slot time")
        require(sum(r["atFull"] for r in occ["lanes"].values()) == CLIENTS * occ["full"], "lost refusal")
        result = {
            "rate": score["rate"], "issued": score["issued"], "correct": score["correct"],
            "timely": score["timely"], "crossing": score["published"] and score["continued"],
            "unfinished": occ["unfinished"], "slotMs": occ["slotMs"], "tailMs": occ["tailMs"],
            "observedMs": listener["observedMs"], "processCpuMs": listener["processCpuMs"],
            "clientMs": listener["clientMs"], "maxGapMs": listener["maxGapMs"],
            "sched": listener["sched"], "reads": "reads" in block,
        }
        if "samples" in block:
            samples = block["samples"]
            for key, allowed in (("callers", MODULES), ("owners", OWNERS)):
                result[key] = counts(samples[key], allowed)
                require(sum(result[key].values()) == samples["samples"], "unaccounted samples")
        for lane in ("forum", "wiki"):
            result[lane] = {
                "timely": arrivals["milestones"][lane]["timely"],
                "arrival95": complete[lane]["arrivalMs"]["p95"],
                "slotMs": sum(occ["lanes"][lane][field] for field in ("slotMs", "tailMs")),
            }
            if "reads" in block:
                read = block["reads"][lane]
                require(read["finished"] <= read["started"] <= MIX[lane], "extra or duplicated request")
                result[lane]["groups"] = counts(read["groups"], GROUPS)
                result[lane]["calls"] = sum(read["groups"].values())
                if "operations" in read:
                    # Two views of the same submissions. A combined BEGIN and SET is one dispatch.
                    operations = counts(read["operations"], OPERATIONS)
                    require(sum(operations.values()) == result[lane]["calls"], "missing dispatch classification")
                    require(sum(operations.get(k, 0) for k in CONTROLS) == read["groups"].get("transaction", 0),
                            "misclassified transaction control")
                    result[lane]["operations"] = operations
                result[lane]["finished"] = read["finished"]
                if "permits" in read:
                    permits = counts(read["permits"], {"clear", "pending", "entered", "left", "incomplete"})
                    require(lane == "forum" and sum(permits.values()) == read["finished"], "bad permit count")
                    result[lane]["permits"] = permits
                result[lane]["pendingAtReturn"] = read["pendingAtReturn"]
                result[lane]["calls50"] = read["calls"][0] if read["calls"] else None
                result[lane]["busy95"] = read["busyMs"][1] if read["busyMs"] else None
                result[lane]["settled95"] = read["settledMs"][1] if read["settledMs"] else None
                result[lane]["peak95"] = read["peak"][1] if read["peak"] else None
                result[lane]["runs50"] = read["runs"][0] if read["runs"] else None
                if "within" in read:
                    within = read["within"]
                    require(len(within) == 5 and within == sorted(within) and 0 <= min(within)
                            and max(within) <= read["ok"], "invalid interval sensitivity")
                    result[lane]["within"] = within
        sequence.append(result)
        block = {}
    require(sequence and not block, "missing audit or incomplete foreground")
    return sequence


def reprice(block):
    """Keep elapsed slot cost separate from CPU. Both include work spent on failures."""
    sched, elapsed = block["sched"], block["observedMs"]
    if not sched:
        return {"unpriced": "no listener thread clock"}
    cpu, runnable = sched["cpuMs"], sched["runnableMs"]
    require(all(isfinite(n) and n >= 0 for n in (cpu, runnable, elapsed)) and 0 < cpu <= elapsed + 1,
            "invalid thread clock")
    results = {"running_pct": round(100 * cpu / elapsed, 2), "runnable_ms": round(runnable, 2)}
    if (block["issued"] != 100 or block["unfinished"] or block["timely"] != 100
            or block["correct"] != 100 or not block["crossing"]):
        return {**results, "unpriced": "missing originals, incomplete outcomes or unverified publication"}
    hold = block["slotMs"] + block["tailMs"]
    other = hold - block["forum"]["slotMs"] - block["wiki"]["slotMs"]
    require(hold > 0 and other >= 0, "invalid client times")
    results.update(cpu_ms=round(cpu / 100, 3), client_ms=round(hold / 100, 3),
                   other_client_ms=round(other / 100, 3))
    if block["reads"]:
        for lane in ("forum", "wiki"):
            observed = block[lane]
            if observed["finished"] == MIX[lane] and not observed["pendingAtReturn"] and observed["runs50"]:
                results[lane + "_calls_per_visit"] = round(observed["calls"] / MIX[lane], 2)
                # Assume each currently disjoint group stays serial through a remote hop.
                # Give it the entire handler deadline, ignoring even database execution.
                results[lane + "_hop_ceiling_ms"] = round(TARGET[lane] / observed["runs50"], 4)
                if "within" in observed:
                    # Even a zero-cost SQL interval cannot remove the rest of each observed visit.
                    results[lane + "_passes_p95"] = [
                        100 * count >= 95 * MIX[lane] for count in observed["within"]
                    ]
    # Freeze cost per original. Additional listeners can duplicate work or contend on a shared tier.
    for rate in RATES:
        results[rate] = dict(
            listener_equivalents=round(rate * cpu / 100000 / HEADROOM, 3),
            cut_cpu_pct=round(max(0, 1 - HEADROOM * 100000 / (rate * cpu)) * 100, 2),
            client_slots=round(rate * hold / 100000, 2),
            other_slots=round(rate * other / 100000, 2),
        )
        if all(lane + "_calls_per_visit" in results for lane in TARGET):
            # Only the two observed lanes, assuming unchanged calls per visit.
            per_block = sum(block[lane]["calls"] for lane in TARGET)
            calls = per_block * rate / 100
            results[rate].update(
                read_calls_per_s=round(calls, 2),
                listener_us_per_call_ceiling=round(HEADROOM * 1_000_000 / calls, 2),
                # Give all observed listener CPU to these dispatches at equal cost.
                # What count would fit the budget for another 100 originals?
                equal_cost_calls_per_block=floor(HEADROOM * 100000 * per_block / (rate * cpu)),
            )
    return results


if __name__ == "__main__":
    if len(sys.argv) > 1:
        cells = [cell for path in sys.argv[1:] for cell in extract(path)]
        for index, cell in enumerate(cells, 1):
            cell["name"] = f"block-{index}"
        print(json.dumps(cells, indent=2, allow_nan=False))
    else:
        for block in json.loads(Path(__file__).with_suffix(".json").read_text()):
            print(block["name"], json.dumps(reprice(block)))
