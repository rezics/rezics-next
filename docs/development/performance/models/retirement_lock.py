"""Independent occupancy arithmetic. Inputs are shape labels and redacted paired totals only."""
import argparse
import csv
from dataclasses import dataclass
from pathlib import Path

ARMS = ("scalar", "runs", "short", "short", "runs", "scalar")
SHAPES = {
    "clean": (300, ()),
    "mixed": (300, (149,)),
    "front": (300, (100,)),
    "replay": (300, (149,)),
    "busy-first": (300, (149,)),
    "busy-last": (300, (149,)),
    "busy-after": (300, (149,)),
    "lane": (300, (149,)),
    "lane-wide": (300, (199,)),
    "late": (300, (149,)),
    "late-retry": (300, (149,)),
}
BUSY = {"busy-first": 100, "busy-last": 148, "busy-after": 180}
LANES = {"lane", "lane-wide"}
LATE = {"late", "late-retry"}
LOSS = {"replay", "late-retry"}


def declarations():
    result = []
    for name, (size, accounts) in SHAPES.items():
        row = dict(name=name, rows=size, accounts=list(accounts))
        if name in BUSY:
            row["busy"] = BUSY[name]
        if name in LANES:
            row["lane"] = True
        if name in LATE:
            row["late"] = True
        if name == "replay":
            row["replay"] = True
        if name == "late-retry":
            row["interrupt"] = True
        result.append(row)
    return result


def chunks(width, arm="short"):
    if not width:
        return []
    if arm == "scalar":
        return [1] * width
    if arm == "runs":
        return [width]
    n, tail = divmod(width, 16)
    if tail == 1 and n:
        return [16] * (n - 1) + [15, 2]
    return [16] * n + ([tail] if tail else [])


@dataclass
class Claim:
    read: int
    removed: int
    mixed: bool
    access: int = 0
    single: int = 0
    widths: tuple = ()
    lost: bool = False
    deferred: int = 0
    target: int = 0


def claim(name, arm, start, extra=False, recovered=False):
    size, accounts = SHAPES[name]
    end = min(size, start + 100)
    barrier = next((k for k in accounts if start <= k < end), None)
    if barrier is None:
        return Claim(end - start, end - start, False)
    if extra:
        return Claim(end - start, 0, True)
    result = Claim(end - start, 0, True)
    occupied = BUSY.get(name, 100 if name in LANES else -1)
    for before, width in ((True, barrier - start), (False, end - barrier - 1)):
        for w in chunks(width, arm):
            position = start + result.removed
            if w == 1:
                result.single += 1
            else:
                result.widths += (w,)
            if not recovered and position <= occupied < position + w:
                result.target = w
                if name in BUSY and w > 1:
                    result.deferred = w
                    return result
            result.removed += w
        if before:
            result.lost = name in LOSS and not recovered
            result.access += int(not result.lost or name == "late-retry")
            if result.lost:
                return result
            result.single += 1
            result.removed += 1
    return result


def work(name, arm):
    pos = retry = access = singles = target = failed_width = clean = 0
    groups = []
    while pos < SHAPES[name][0]:
        step = claim(name, arm, pos, recovered=bool(retry))
        target += step.target
        pos += step.removed
        access += step.access
        groups.extend(step.widths)
        singles += step.single
        failed_width += step.deferred
        clean += int(not step.mixed)
        if step.deferred or step.lost:
            retry = pos
    return dict(shape=name, arm=arm, retired=pos, clean_pages=clean, access=access, scalar=singles,
                grouped=len(groups), attempted=sum(groups), committed=sum(groups)-failed_width,
                deferred_width=failed_width, dml=singles+len(groups), peak_width=max(groups, default=int(singles > 0)),
                before_retry=retry or None, contested_width=target,
                forced_80ms_key_ms=80*target if name in LANES else None)


def sensitivity(archive):
    trials = {}
    for row in csv.DictReader(archive.open()):
        if row["shape"] in ("mixed", "front", "last") and row["status"] == "ok":
            trials[row["shape"], int(row["slot"])] = row
    for shape in ("mixed", "front", "last"):
        for a, b in ((0, 1), (3, 2)):
            control, full = trials[shape, a], trials[shape, b]
            if control["arm"] != "scalar" or full["arm"] != "runs":
                raise ValueError("Unexpected arm order")
            target = float(control["rowBudgetMs"])
            scalar = float(full["singleSqlMs"])
            cost = float(full["runSqlMs"])
            area = float(full["rowBudgetMs"]) - scalar
            # Two original widths determine their two costs up to CSV rounding.
            groups = ([(49, 50*cost-area), (50, area-49*cost)] if shape == "mixed" else [(99, cost)])
            def estimate(f):
                wall = budget = scalar
                for width, duration in groups:
                    sizes = chunks(width)
                    wall += duration * (f*len(sizes) + 1-f)
                    budget += duration * (f*width + (1-f)*sum(w*w for w in sizes)/width)
                return wall, budget
            d0, a0 = estimate(0)
            d1, a1 = estimate(1)
            threshold = (target-a0)/(a1-a0)
            yield dict(shape=shape, scalar_slot=a, runs_slot=b,
                       scalar_delete_ms=float(control["mixedDeleteMs"]), scalar_upper_key_ms=target,
                       grouped_delete_ms=scalar+cost, grouped_upper_key_ms=scalar+area,
                       short_marginal_ms=d0, short_marginal_upper_key_ms=a0,
                       short_fixed_ms=d1, short_fixed_upper_key_ms=a1,
                       fixed_share_equal_scalar=threshold)


def write(path, rows):
    data = list(rows)
    if not data:
        return
    with path.open("x", newline="") as dest:
        writer = csv.DictWriter(dest, fieldnames=list(data[0]), lineterminator="\n")
        writer.writeheader()
        for row in data:
            writer.writerow({k: round(v, 3) if isinstance(v, float) else v for k, v in row.items()})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("trials", type=Path)
    parser.add_argument("out", type=Path)
    args = parser.parse_args()
    args.out.mkdir(exist_ok=False)
    write(args.out / "work.csv", (work(k, a) for k in SHAPES for a in ARMS[:3]))
    write(args.out / "sensitivity.csv", sensitivity(args.trials))
