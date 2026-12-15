"""Emit the signed owner crossover, one paid original block per row."""
import csv
import json
import sys
from collections import Counter, defaultdict


OWNERS = dict(
    roles={"capture_erasure_roles", "capture_current_erasure_roles", "capture_record_source_set_erasure",
           "capture_erasure_roles_unfunded", "capture_original_roles"},
    selection={"search_project_insert", "search_project_fact"},
    labels={"capture_canonical_label_batch", "close_seeded_book_canonical_name", "capture_term_head"},
)


def read(path):
    rows = defaultdict(list)
    with open(path, encoding="utf8", errors="replace") as stream:
        for line in stream:
            if line.startswith(("SignedLanguages ", "SignedOwners ")):
                channel, kind, body = line.split(" ", 2)
                if kind in {"settings", "seeded", "columns", "block", "cost", "config", "population",
                            "price", "selection", "verified", "complete", "failure", "custody"}:
                    rows[kind].append(json.loads(body))
    return rows


def validate(rows):
    config, = rows["config"]
    n, warm = config["size"], config["warm"]
    assert config["arms"] == ["ordinary", "candidate"] and config["continued"] and config["inlineMembers"]
    assert config["firstRevision"] in (1, 2)
    trial = config["firstRevision"] == 2
    blocks = 48 if trial else 32
    assert rows["seeded"] == [dict(background=config["background"], retries=0, continued=True)]
    settings, = rows["settings"]
    assert settings["mode"] == "all" and settings["functions"] == "pl"
    assert all(settings[s] == "on" for s in ("fsync", "fpw", "sync", "planning"))
    assert rows["complete"] and not rows["failure"]
    assert rows["verified"] == [dict(
        births=blocks*n, replays=blocks*n, deliveries=blocks*n//4, edits=blocks*n//4,
        expanded=(7 if trial else 6)*n, withdrawals=2, warmups=4*warm,
    )]
    total = blocks*n + 4*warm
    assert total == config["total"]
    assert rows["selection"] == [dict(
        facts=2*total, mismatch=0, slots=2*total, joined=2*total, retracted=0, ready=total,
    )]
    if trial:
        assert len(rows["custody"]) == 3
        assert all(r["required"] == r["retained"] > 0 and r["mismatch"] == 0 for r in rows["custody"])
    return n, blocks


def key(r):
    return "/".join(str(r[k]) for k in ("arm", "round", "width", "labels"))


def reduce(rows):
    n, size = validate(rows)
    blocks = {key(r): r for r in rows["block"]}
    pop = {r["key"]: r for r in rows["population"]}
    births = [p for p in rows["price"] if p["kind"] == "birth"]
    assert len(rows["block"]) == len(rows["population"]) == len(births) == len(blocks) == size
    assert pop.keys() == blocks.keys() == {key(p) for p in births}
    assert [p["arm"] for p in births] == [a for a in ("ordinary", "candidate", "candidate", "ordinary")
                                         for _ in range(size//4)]
    for p, q in zip(births[:size//2], reversed(births[size//2:]), strict=True):
        assert p["round"] == 0 and key(dict(p, round=1)) == key(q)
    columns, = rows["columns"]
    totals = defaultdict(lambda: defaultdict(Counter))
    for group in rows["cost"]:
        layer = group["layer"]
        for name, *values in group["rows"]:
            counts = dict(zip(columns[layer], values, strict=True))
            if layer == "procedure" and name.startswith("semantic."):
                for owner, names in OWNERS.items():
                    if name.split(".")[1] in names:
                        totals[group["key"]][owner].update(counts)
    for p in births:
        k = key(p)
        b, q, clean = blocks[k], pop[k], p["clean"]
        assert b["stable"] and not (b["missing"] or b["negative"] or p["external503"])
        assert b["n"] == p["n"] == q["n"] == n and clean > 0
        if p["width"] == 1:
            assert q["exact"] + q["other"] == clean == n and p["retries"] == 0
        costs = {f"{owner}_self_ms": totals[k][owner]["selfMs"]/n for owner in OWNERS}
        assert min(costs.values()) > 0
        yield dict(
            arm=p["arm"], order=p["round"], writers=p["width"], labels=p["labels"], originals=n,
            clean=clean, exact_sites=q["exact"], retries=p["retries"], opens=p["opens"],
            commit_submissions=p["pgCommits"], gate_ms=p["cleanGateBody"]/clean,
            commit_ms=p["cleanPhases"]["commit"]/clean, all_commit_ms=p["phases"]["commit"]/n,
            all_body_ms=p["phases"]["transaction_body"]/n, pause_ms=p["phases"]["contention_pause"]/n,
            block_elapsed_ms=p["ms"]/n, request_elapsed_ms=p["elapsed"]/n,
            sql_plan_ms=b["plan"]/n, sql_exec_ms=b["exec"]/n, procedure_calls=b["plcalls"]/n,
            **costs, cpu_ms=p["cpu"]["total"]/1000/n, postgres_ms=p["cpu"]["postgres"]/1000/n,
            application_ms=p["cpu"]["application"]/1000/n,
        )


if __name__ == "__main__":
    prices = list(reduce(read(sys.argv[1])))
    writer = csv.DictWriter(sys.stdout, list(prices[0]), lineterminator="\n")
    writer.writeheader()
    for row in prices:
        writer.writerow({k: round(v, 6) if isinstance(v, float) else v for k, v in row.items()})
