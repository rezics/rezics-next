"""Reduce the signed four-arm first-revision experiment. Emit one row per block."""
import csv
import json
import sys
from collections import Counter, defaultdict


def key(p):
    return p["arm"], p["round"], p["width"], p["labels"]


def index(rows):
    indexed = {key(row): row for row in rows}
    assert len(indexed) == len(rows) == 64
    return indexed


def read(path):
    rows = defaultdict(list)
    with open(path, encoding="utf8", errors="replace") as stream:
        for line in stream:
            if line.startswith(("SignedCut ", "SignedLanguages ", "SignedOwners ")):
                channel, kind, body = line.split(" ", 2)
                rows[channel[6:] + "." + kind].append(json.loads(body))
    return rows


def validate(rows):
    config, = rows["Languages.config"]
    n, warm = config["size"], config["warm"]
    assert config["arms"] == ["native", "derive", "packed", "scatter"]
    assert config["continued"] and config["inlineMembers"] and config["memberProof"] == 5
    settings, = rows["Owners.settings"]
    assert settings["mode"] == "all" and settings["functions"] == "pl"
    assert all(settings[s] == "on" for s in ("fsync", "fpw", "sync", "planning"))
    schema, = rows["Cut.indexed"]
    assert schema["basis"] == config["background"] and schema["missing"] == 0
    assert schema["indexes"] == schema["scatter_indexes"] == schema["native_indexes"] == 90
    assert schema["native_checks"] == schema["scatter_checks"] == 83
    assert schema["scatter_fks"] == 13 and schema["scatter_triggers"] == 0
    assert rows["Languages.complete"] and not rows["Languages.failure"]
    assert rows["Languages.verified"] == [dict(
        births=64*n, replays=64*n, deliveries=16*n, edits=16*n,
        expanded=12*n, withdrawals=4, warmups=4*warm,
    )]
    for arm in ("packed", "scatter"):
        proof = [r for r in rows["Cut.proof"] if r["arm"] == arm]
        matches = [r for r in rows["Cut.exact"] if r["arm"] == arm]
        assert len(proof) == len(matches) == 2
        for i, (p, m) in enumerate(zip(proof, matches)):
            assert p["columns"] == 258 and not any(p["controls"].values())
            assert p["compact"] == warm + i*12*n and p["fallback"] == 3*warm + i*52*n
            expected = dict(basis=p["compact"], atom=3*warm+i*52*n, artifact=4*p["compact"])
            assert len(m["rows"]) == 3
            assert {r["physical"]: r["actual"] for r in m["rows"]} == expected
            assert all(r["actual"] == r["expected"] and not r["mismatch"] for r in m["rows"])
    return n


def reduce(rows):
    n = validate(rows)
    blocks = index(rows["Owners.block"])
    extra = index(rows["Cut.price"])
    priced = index([p for p in rows["Languages.price"] if p["kind"] == "birth"])
    ordered = list(priced)
    for (arm, order, w, labels), counterpart in zip(ordered[:32], reversed(ordered[32:]), strict=True):
        assert order == 0 and counterpart == (arm, 1, w, labels)
    assert blocks.keys() == extra.keys() == priced.keys()
    columns, = rows["Owners.columns"]
    work = defaultdict(lambda: defaultdict(Counter))
    for group in rows["Owners.cost"]:
        layer = group["layer"]
        for name, *values in group["rows"]:
            counts = dict(zip(columns[layer], values, strict=True))
            bill = work[group["key"]]
            if layer == "top" and name.startswith("proof|select|proof.install_"):
                bill[name.split("|")[2]].update(counts)
            if layer == "table" and name.startswith(("straight.", "proof.")):
                bill[name.split(".")[0]].update(counts)
            if layer == "local":
                bill[name].update(counts)
    for k, p in priced.items():
        arm, order, width, languages = k
        charged = arm != "native" and languages <= 4
        b, q = blocks[k], extra[k]
        assert p["n"] == b["n"] == q["n"] == n
        assert b["stable"] and not (b["missing"] or b["negative"] or p["external503"])
        costs = work["/".join(map(str, k))]
        proof = costs["proof.install_" + arm]
        inserts = costs["straight"]["inserts"] + costs["proof"]["inserts"]
        if charged:
            assert n <= q["finished"] <= q["issued"] == q["starts"] and proof["calls"] >= n
        else:
            assert q["starts"] == proof["calls"] == inserts == 0
        local = {}
        if width == 1:
            assert p["clean"] == n and proof["calls"] == (n if charged else 0)
            projected_rows = {"scatter": 33 + 2*languages, "packed": 7 + languages}
            assert inserts == n * (projected_rows.get(arm, 0) if charged else 0)
            sites = {int(s.split(".")[0]): m for s, m in costs.items() if s[0].isdigit()}
            assert all(sites[i]["n"] == n for i in range(8, 25))
            held = sum(sites[i]["occupiedMs"] + sites[i+1]["idleBeforeMs"]
                       for i in (8, 9, 10, 13, 14, 18, 19, 22, 23))
            if arm == "native":
                local = dict(other_gate_ms=held/n, app_gap_ms=sites[13]["idleBeforeMs"]/n)
        yield dict(
            arm=arm, order=order, writers=width, labels=languages, originals=n,
            clean=p["clean"], retries=p["retries"], calls=proof["calls"], inserts=inserts,
            gate_ms=p["cleanGateBody"]/p["clean"], commit_ms=p["cleanPhases"]["commit"]/p["clean"],
            added_pg_ms=(proof["planMs"] + proof["execMs"])/n,
            added_ready_ms=q["incrementMs"]/n, setup_decode_ms=(q["setupUs"] + q["decodeUs"])/1000/n,
            cpu_ms=p["cpu"]["total"]/1000/n, postgres_ms=p["cpu"]["postgres"]/1000/n,
            application_ms=p["cpu"]["application"]/1000/n, **local,
        )


if __name__ == "__main__":
    prices = list(reduce(read(sys.argv[1])))
    writer = csv.DictWriter(sys.stdout, list(dict.fromkeys(k for r in prices for k in r)), lineterminator="\n")
    writer.writeheader()
    for row in prices:
        writer.writerow({k: round(v, 6) if isinstance(v, float) else v for k, v in row.items()})
