"""Shape-only work and independent prices from the archived clean-range study."""
from dataclasses import dataclass
from pathlib import Path
import argparse
import csv
import json

ARMS = ("scalar", "runs", "runs", "scalar")
SHAPES = {
    "clean": (300, ()),
    "mixed": (300, (149,)),
    "front": (300, (100,)),
    "last": (300, (199,)),
    "adjacent": (300, (124, 125, 174)),
    "spaced": (300, tuple(range(104, 200, 10))),
    "seams": (300, (99, 100, 150, 199, 200)),
    "replay": (300, (149,)),
    "alternating": (300, tuple(range(101, 200, 2))),
    "accounts": (300, tuple(range(100, 200))),
    "long": (6400, (149,)),
}


@dataclass
class Claim:
    read: int
    removed: int
    mixed: bool
    access: int = 0
    single: int = 0
    widths: tuple = ()
    loss: bool = False


def claim(name, arm, start, extra=False):
    length, accounts = SHAPES[name]
    end = min(length, start + 100)
    barrier = [i for i in accounts if start <= i < end]
    if not barrier:
        return Claim(end - start, end - start, False)
    if extra:
        return Claim(end - start, 0, True)
    loss = name == "replay" and start == 100
    stop = 149 if loss else end
    anchors = [i for i in barrier if i < stop]
    # Widths lie strictly between successive Account boundaries.
    gaps = [b - a - 1 for a, b in zip([start - 1, *anchors], [*anchors, stop])]
    groups = tuple(g for g in gaps if g > 1) if arm == "runs" else ()
    return Claim(end - start, stop - start, True, len(anchors),
                 stop - start - sum(groups), groups, loss)


def prediction(name):
    n, accounts = SHAPES[name]
    pos = clean = mixed = stops = singles = 0
    widths = []
    previous_full = False
    while pos < n:
        cut = claim(name, "runs", pos)
        if cut.mixed:
            stops += int(previous_full)
            mixed += cut.removed
            singles += cut.single
            widths.extend(cut.widths)
        else:
            clean += 1
        previous_full = not cut.mixed and cut.removed == 100
        pos += cut.removed
    stops += int(previous_full)
    return dict(shape=name, rows=n, accounts=len(accounts), clean_pages=clean,
                max_extra_mixed_or_empty=stops, scalar_deletes=mixed,
                candidate_singles=singles, candidate_runs=len(widths), grouped_rows=sum(widths),
                max_run=max(widths, default=0), candidate_deletes=singles + len(widths),
                saved=mixed - singles - len(widths))


def historic(path):
    # No source identifiers, endpoints or payload data are retained.
    for line in path.open():
        r = json.loads(line)
        if (r.get("tag") != "trial" or r.get("shape") != "mixed"
                or r.get("arm") not in ("range", "ordered") or r["failure"] or not r["closed"]):
            continue
        for t in r["turns"]:
            if not (t["single"] == t["removed"] == 100 and t["mixed"] == t["access"] == 1):
                continue
            s = t["singleSqlMs"]
            yield dict(arm=r["arm"], slot=int(r["slot"]), worker_ms=t["ms"], sql=t["sql"],
                       checkouts=t["checkouts"], physical_held_ms=t["heldMs"], scalar_ms=s,
                       scalar_pct=100 * s / t["ms"], elapsed_ms=r["elapsed"], idle_ms=r["idle"],
                       wal_bytes=r["walBytes"], other_ms=t["ms"] - s,
                       equal_cost_run_break_even_ms=s * .99 / 2,
                       equal_cost_worker_ms=t["ms"] - .97 * s)


def write(file, rows):
    data = list(rows)
    if not data:
        return
    with file.open("x", newline="") as dest:
        writer = csv.DictWriter(dest, fieldnames=list(data[0]), lineterminator="\n")
        writer.writeheader()
        for row in data:
            writer.writerow({k: round(v, 3) if isinstance(v, float) else v for k, v in row.items()})


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("out", type=Path)
    cli.add_argument("--historic", type=Path)
    args = cli.parse_args()
    args.out.mkdir(exist_ok=False)
    write(args.out / "shapes.csv", (prediction(n) for n in SHAPES))
    if args.historic:
        write(args.out / "archive.csv", historic(args.historic))
