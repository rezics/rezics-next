"""Join stage-only contention counts to the signed role differential and price later work."""
import csv
import math
import sys
from collections import Counter, defaultdict
from creation_owners import read, reduce, key


def charges(rows):
    config, = rows["config"]
    assert config["firstRevision"] == 2
    n = config["size"]
    roles = {l: 11 + 4*(l+2) for l in [1, 4, 5, 6, 7, 8]}
    wanted = sum(roles.values()) * n
    assert {r["stage"]: r["required"] for r in rows["custody"]} == {
        "original": 8*wanted + 4*config["warm"]*roles[1],
        "expanded-ordinary": wanted, "expanded-candidate": wanted,
    }
    for p in rows["price"]:
        if p["kind"] == "birth":
            continue
        arm, label, kind = p["arm"], p["labels"], p["kind"]
        packed = label <= (7 if arm == "candidate" else 4)
        count = roles[label]
        assert p["n"] == n and kind in ("replay", "deliver", "expand", "edit")
        if kind == "deliver":
            assert p["continuations"] == (0 if packed else n*math.ceil((count-24)/16))
        if kind == "expand":
            assert packed and p["roles"] == n*count
            assert p["commands"] == n*(1 if count == 23 else 2)
            assert p["raw"] == 4*p["roles"] + 4*p["commands"]
            assert 0 < p["bytes"] <= 65536*p["commands"]
        yield dict(
            arm=arm, order=p["round"], writers=p["width"], labels=label, kind=kind, originals=n,
            packed=packed, roles=count, continuations=p.get("continuations", 0)//n,
            expansions=p.get("commands", 0)//n, raw_keys=p.get("raw", 0)/n,
            bytes=p.get("bytes", 0)/n, block_wal_bytes=p["wal"]/n, block_elapsed_ms=p["ms"]/n,
            cpu_ms=p["cpu"]["total"]/1000/n, postgres_ms=p["cpu"]["postgres"]/1000/n,
            application_ms=p["cpu"]["application"]/1000/n,
        )


def prices(rows):
    births = [p for p in rows["price"] if p["kind"] == "birth"]
    costs = defaultdict(lambda: defaultdict(Counter))
    columns, = rows["columns"]
    for g in rows["cost"]:
        for name, *values in g["rows"]:
            v = dict(zip(columns[g["layer"]], values, strict=True))
            if g["layer"] == "top" and name.startswith("close|"):
                costs[g["key"]]["close"].update(v)
            if g["layer"] == "nested" and all(t in name for t in ("account_agent_subject", "privacy_head")):
                costs[g["key"]]["subject"].update(v)
            if g["layer"] == "table":
                costs[g["key"]]["tables"].update(v)
    for p, bill in zip(births, reduce(rows), strict=True):
        assert key(p) == "/".join(str(bill[k]) for k in ("arm", "order", "writers", "labels"))
        c = p["causes"]
        assert c["commits"] + c["rolledBack"] + c["commitRejected"] == p["pgCommits"]
        assert 0 <= p["retried"] <= p["retries"]
        causes = c["roots"]
        totals = Counter()
        for k, v in causes.items():
            cause, stage, *suffix = k.split(".")
            assert cause in ("serialization", "deadlock", "other")
            assert (not suffix or suffix == ["pendingMs"]) and stage.isalpha()
            if suffix:
                continue
            totals[cause] += v
            totals["commit" if stage == "commit" else "body"] += v
        n = p["n"]
        assert c["commits"] == n and p["retried"] + p["clean"] == n
        assert totals["commit"] + totals["body"] == p["retries"] == p["opens"] - n
        assert totals["commit"] == c["commitRejected"] and not (totals["other"] or c["rolledBack"])
        q = costs[key(p)]
        assert q["close"]["execMs"] > 0 and q["subject"]["calls"] >= n
        yield dict(
            **bill, idx_scans=q["tables"]["idxScans"]/n, block_wal_bytes=p["wal"]/n,
            subject_exec_ms=q["subject"]["execMs"]/n, subject_wal_bytes=q["subject"]["wal"]/n,
            subject_reads=q["subject"]["reads"]/n, subject_generic=q["subject"]["generic"]/n,
            subject_custom=q["subject"]["custom"]/n, close_exec_ms=q["close"]["execMs"]/n,
            retried=p["retried"], retry_fraction=p["retried"]/p["n"], committed=c["commits"],
            commit_rejected=c["commitRejected"], commit_rollback=c["rolledBack"], followers=c["follower"],
            serialization=totals["serialization"], deadlock=totals["deadlock"], other=totals["other"],
            on_commit=totals["commit"], before_commit=totals["body"], **causes,
        )


def emit(path, data):
    data = list(data)
    keys = list(dict.fromkeys(k for item in data for k in item))
    with open(path, "w", newline="") as stream:
        writer = csv.DictWriter(stream, keys, lineterminator="\n", restval=0)
        writer.writeheader()
        for item in data:
            writer.writerow({k: round(v, 6) if isinstance(v, float) else v for k, v in item.items()})


if __name__ == "__main__":
    rows = read(sys.argv[1])
    steps = list(charges(rows))
    assert Counter(s["kind"] for s in steps) == dict(replay=48, deliver=12, expand=7, edit=12)
    births = list(prices(rows))
    emit("creation_roles.csv", births)
    emit("creation_role_steps.csv", steps)
