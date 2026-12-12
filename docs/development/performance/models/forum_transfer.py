"""Predict the next independent F2 offer using only the older A reference and the B factors."""
import argparse
import csv
from pathlib import Path
import sys

from fleet_placement import HERE, load


def index(rows):
    return {(r["arm"], r["shape"]): r for r in rows}


def times(folder, prefix=""):
    return {k: index(load(folder, prefix + f)) for k, f in (("solo", "visits"), ("joint", "simultaneous"))}


def forecasts(calibration, independent=None):
    reference = times(HERE, "forum_")
    for arrival, shapes in (("solo", ("member", "return", "guest")), ("joint", ("member", "guest"))):
        for shape in shapes:
            earlier = reference[arrival]["both", shape]
            base = calibration[arrival]["base", shape]
            src = calibration["solo"]["base", shape]
            if (earlier["planned"] != base["planned"] or earlier["correct"] != base["correct"] or
                    reference["solo"]["both", shape]["statements"] != src["statements"]):
                raise ValueError("Incomparable source or denominator")
            for arm in ("policy", "advice", "both"):
                target = calibration[arrival][arm, shape]
                statement_ratio = int(calibration["solo"][arm, shape]["statements"]) / int(src["statements"])
                for p in (50, 95, 99):
                    field = f"ms_p{p}"
                    price = float(earlier[field])
                    # No fitting on the new A observations. Allow the relative comparison a new control.
                    factor = float(target[field]) / float(base[field])
                    row = dict(arrival=arrival, shape=shape, arm=arm, p=p, n=int(earlier["planned"]),
                               earlier=price, calls=int(calibration["solo"][arm, shape]["statements"]),
                               cost_factor=statement_ratio, time_factor=factor,
                               fixed_cost=price*statement_ratio, fixed_time=price*factor,
                               further_pct=100*max(0, 1-250/(price*factor)))
                    if independent is not None:
                        ref = float(independent[arrival]["base", shape][field])
                        y = float(independent[arrival][arm, shape][field])
                        row.update(calls_actual=int(independent["solo"][arm, shape]["statements"]),
                                   control=ref, actual=y, cost=ref*statement_ratio, time=ref*factor,
                                   fixed_error=y-price*factor, unchanged_error=y-ref,
                                   cost_error=y-ref*statement_ratio, time_error=y-ref*factor)
                    yield row


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("calibration", type=Path)
    parser.add_argument("holdout", type=Path, nargs="?")
    args = parser.parse_args()
    rows = list(forecasts(times(args.calibration), times(args.holdout) if args.holdout else None))
    out = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    out.writeheader()
    for row in rows:
        out.writerow({k: round(v, 6) if isinstance(v, float) else v for k, v in row.items()})
