"""Transfer one measured maintenance turn at a time to the explicit fleet scenarios."""
import argparse
import csv
import json
import sys
from math import ceil
from pathlib import Path

from fleet_placement import HERE, load

DAY = 24 * 3_600_000
GRACE = 900_000
DISPATCH = 100
DELAY = 100
CAP = 24


def paid_turns(path):
    with path.open() as stream:
        for line in stream:
            row = json.loads(line)
            if not row.get("turns"):
                continue
            if not row["closed"] or row["failure"] or sum(t["removed"] for t in row["turns"]) != row["rows"]:
                raise ValueError("Incomplete retirement")
            for i, turn in enumerate(row["turns"]):
                if turn["sqlFailures"] or turn["engineFailures"] or turn["locks"] != turn["unlocks"]:
                    raise ValueError("Unpriced failure")
                yield dict(shape=row["shape"], arm=row["arm"], slot=row["slot"], turn=i+1,
                           **{k: round(turn[k], 6) for k in (
                               "ms", "sql", "checkouts", "gets", "deletes", "pages", "removed", "single",
                               "mixed", "empty", "pageSqlMs", "singleSqlMs", "heldMs", "longestHoldMs",
                               "finalCommits", "remaining")})


def turns(pages, ms):
    # The time gate tests start, so the last page may finish beyond the deadline.
    width = min(CAP, ceil(DISPATCH/ms)) if ms > 0 else CAP
    return ceil(pages / width)


def elapsed(pages, ms):
    return GRACE + pages * ms + DELAY * turns(pages, ms)


def threshold(pages):
    """Supremum of the single clean page price within one illustrative day."""
    lo, hi = 0, DAY / pages
    if elapsed(pages, 0) > DAY:
        return None
    for _ in range(60):
        mid = (lo + hi) / 2
        if elapsed(pages, mid) <= DAY:
            lo = mid
        else:
            hi = mid
    return hi


def estimates(turn_file):
    plan = load(HERE, "fleet_retirement")
    with turn_file.open() as stream:
        records = list(csv.DictReader(stream))
    for slot in ("2", "3"):
        group = [r for r in records if r["shape"] == "clean" and r["slot"] == slot]
        if not group or int(group[-1]["remaining"]) or group[-1]["finalCommits"] != "1":
            raise ValueError("Missing final retirement")
        steady = [r for r in group if r["arm"] == "catchup" and r["deletes"] == r["empty"] == r["mixed"] == "0"
                  and int(r["pages"])*100 == int(r["removed"]) and int(r["removed"]) > 0]
        if not steady:
            # A faster trial can fit 24 pages then see the empty boundary.
            # Record that lack of a usable middle turn instead of pricing setup as steady.
            raise ValueError("No clean steady turn for this trial")
        units = sum(int(r["pages"]) for r in steady)
        ms = sum(float(r["ms"]) for r in steady) / units
        sql = sum(float(r["pageSqlMs"]) for r in steady) / units
        for line in plan:
            if line["case"] != "all_roots":
                continue
            p = int(line["pages"])
            limit = threshold(p)
            if limit is None:
                raise ValueError("Timer alone exceeds budget")
            yield dict(objects=line["objects"], slot=slot, measured_pages=units, modeled_pages=p,
                       ms_per_100=round(ms, 4), page_sql_ms=round(sql, 4),
                       other_ms=round(ms-sql, 4), full_turns=turns(p, ms),
                       hours=round(elapsed(p, ms)/3_600_000, 3),
                       free_statement_hours=round(elapsed(p, ms-sql)/3_600_000, 3),
                       supremum_ms_per_100=round(limit, 6),
                       min_statement_saving_pct=round(100*max(0, ms-limit)/sql, 3))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--extract", type=Path)
    parser.add_argument("--turns", type=Path, default=Path(__file__).with_name("retirement_turns.csv"))
    args = parser.parse_args()
    rows = list(paid_turns(args.extract) if args.extract else estimates(args.turns))
    output = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    output.writeheader()
    output.writerows(rows)
