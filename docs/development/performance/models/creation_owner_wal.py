"""Keep successful top-level WAL attribution separate from cluster-wide position changes."""
import csv
import sys
from collections import Counter, defaultdict
from creation_owners import key, read, reduce


def prices(rows):
    validate = list(reduce(rows))
    config, = rows["config"]
    cols, = rows["columns"]
    blocks = {key(r): r for r in rows["block"]}
    work = defaultdict(Counter)
    names = set()
    for group in rows["cost"]:
        if group["layer"] != "top":
            continue
        for name, *values in group["rows"]:
            cost = dict(zip(cols["top"], values, strict=True))
            site = name.split("|")[0]
            assert site.isalpha()
            names.add(site)
            work[group["key"]]["calls"] += cost["calls"]
            work[group["key"]]["execution"] += cost["execMs"]
            work[group["key"]][site] += cost["wal"]
    births = [p for p in rows["price"] if p["kind"] == "birth"]
    for order, (p, observed) in enumerate(zip(births, validate, strict=True)):
        bill = work[key(p)]
        b = blocks[key(p)]
        assert bill["calls"] == b["top"] and abs(bill["execution"] - b["exec"]) < .1
        n = p["n"]
        total = sum(bill[site] for site in names)
        yield dict(
            revision=config["firstRevision"], ordinal=order, arm=p["arm"], order=p["round"],
            writers=p["width"], labels=p["labels"], originals=n, retries=p["retries"],
            gate_ms=observed["gate_ms"], commit_ms=observed["commit_ms"], request_elapsed_ms=observed["request_elapsed_ms"],
            wal_bytes=p["wal"]/n, statement_bytes=total/n, difference_bytes=(p["wal"] - total)/n,
            **{site + "_bytes": bill[site]/n for site in sorted(names)},
        )


if __name__ == "__main__":
    data = [r for path in sys.argv[1:] for r in prices(read(path))]
    writer = csv.DictWriter(sys.stdout, list(dict.fromkeys(k for p in data for k in p)), lineterminator="\n")
    writer.writeheader()
    for row in data:
        writer.writerow({k: round(v, 6) if isinstance(v, float) else v for k, v in row.items()})
