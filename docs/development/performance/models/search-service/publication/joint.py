"""Price distinct-home rollovers and the roster cost of a quiet interval. Offline only."""
import argparse
import csv
import json
from math import lcm
from pathlib import Path

ARMS = ("writerA", "writerB", "writerBr", "writerAr")
PIECES = ("intent", "bulk", "release", "queue", "refresh", "readback", "post")
GROUP_LIMIT = 44.37108  # opening/frontier.csv, 1050/s, 40 ms, one shape, no isolation
PRICES = ("full", "read", "wire")


def intervals(control):
    by = []
    for arm in ARMS:
        folder = control / "role-32c29d0" / "artifacts" / arm
        report = json.loads((folder / "report.json").read_bytes())
        start = report["windowStartMs"]
        end = start + report["durationSeconds"] * 1000
        samples = []
        for r in json.loads((folder / "birth-intervals.json").read_bytes())["rows"]:
            if "intentStart" not in r and "fresh" not in r:
                continue
            if not start <= r["ready"] < end:
                continue
            if r["size"] != 1 or "fresh" in r:
                raise ValueError("Requires the archived singleton dispatches")
            # The intent itself is outside the first inner interval. A second
            # admission must still retain its own attempt before transport.
            edge = (r["intentStart"], r["retained"], r["bulkEnd"], r["enqueued"],
                    r["refresh"]["sent"], r["refresh"]["ack"], r["readEnd"],
                    r.get("ownSQL", r.get("groupSQL")))
            samples.append(tuple(b - a for a, b in zip(edge, edge[1:])))
        by.append(samples)
    forward, reverse = by[0] + by[1], by[2] + by[3]
    if (len(forward), len(reverse)) != (226, 190):
        raise ValueError("Unexpected role coverage")
    for cohort, rows in (("forward", forward), ("reverse", reverse), ("pooled", forward + reverse)):
        yield dict(cohort=cohort, n=len(rows), **dict(zip(PIECES, map(sum, zip(*rows)))))


def sums(p, price):
    send = p["bulk"] + (0 if price == "wire" else p["release"])
    tail = p["refresh"] + p["readback"] + (p["post"] if price == "full" else 0)
    return send + tail, p["intent"] + send


def missed(d, crossing):
    # Pages of 26 and 14, then independently charged Detail of 9. Wait 51.
    if not crossing:
        return max(0, d - 11)
    return max(0, d - 25) + max(0, d - 37) - max(0, d - 51)


def opportunity(d, roll, rate, crossing):
    # Up to nine active homes and nine additional visibility waiters. At
    # most ten sends/s. Use only one compulsory rollover per larger wave.
    if not 90 <= rate <= 180 or d + roll - 11 > 100:
        raise ValueError("Recompute the admission vertices or overlapping loss intervals")
    one, two = missed(d, crossing), missed(d + roll, crossing)
    loss = min((rate / 9 - 2 * v) * one + v * two for v in (rate / 9 - 10, rate / 18))
    return 1 - loss / 1000


def ceiling(roll, rate, crossing, target):
    if opportunity(0, roll, rate, crossing) < target:
        return "none"
    lo, hi = 0., 60.
    for _ in range(55):
        mid = (lo + hi) / 2
        if opportunity(mid, roll, rate, crossing) < target:
            hi = mid
        else:
            lo = mid
    return lo


def turnover(parts):
    for p in parts:
        for price in PRICES:
            d, roll = (x / p["n"] for x in sums(p, price))
            for rate in (100, 105):
                row = dict(cohort=p["cohort"], price=price, births_s=rate, D_ms=d, roll_ms=roll, D2_ms=d + roll)
                for key, cross in (("together", False), ("split", True)):
                    row[key + "_max_s"] = rate * 1.5 * opportunity(d, roll, rate, cross)
                for suffix, target in (("_95_ms", .95), ("_150_ms", 100 / rate)):
                    for key, cross in (("together", False), ("split", True)):
                        row[key + suffix] = ceiling(roll, rate, cross, target)
                yield row


def founders(extra, count, share):
    # No 40 ms window has eight intervening Search arrivals at 1050/s.
    # At most one earlier founder can cover a seat on one listener.
    expires = [0.] * (count + 8)
    occupied = total = 0.
    for i in range(count):
        occupied -= expires[i]
        width = extra[i % len(extra)]
        if width < 0:
            continue
        prob = share * (1 - occupied)
        total += prob
        occupied += prob
        expires[i + width + 1] += prob
    return total


def phases(p, price, crossing, overlap):
    # Separate relaxation. Give 11 homes simultaneous dispatch with zero rollover.
    # Keep integer midpoint arithmetic over every interval of common shifts.
    rate, homes, seconds = 1050, 11, 60
    count = seconds * rate * 3 // 20
    unit = 2 * rate * p["n"]
    tick = 2000 * p["n"]
    period = 10 * homes * tick
    duration = sums(p, price)[0] * 2 * rate
    f, n, wait, early, window = (k * unit for k in (26, 14, 51, overlap, 40))
    if period < duration + f + n or early > f:
        raise ValueError("Recompute start intervals")

    def slot(i):
        return (20 * (i // 3) + (3, 9, 14)[i % 3]) * tick

    cycle = 3 * lcm(10 * homes, 20) // 20
    offsets = [slot(j) % period for j in range(cycle)]
    # Right edges depend on the first member. Left edges depend on any
    # possible last member. All of those arrivals occur in this cycle.
    jumps = [duration - wait, -f - n, -f - n + early]
    if crossing:
        jumps.extend([-f, -f + early, duration - wait - f])
    edges = sorted({0, period} | {(j - t) % period for j in jumps for t in offsets})
    expected = groups = best = best_budget = fit = fit_budget = 0.
    for a, b in zip(edges, edges[1:]):
        mass = (b - a) / period
        shift = (a + b) // 2
        extra = []
        for i, t in enumerate(offsets):
            x = (t + shift) % period
            # Grant a fictitious head start of up to early, even to the
            # first member. Leadership is never promised by that relaxation.
            latest = None
            for left in (-period, 0, period):
                right = left + period
                gap = 0 if crossing and right + duration <= x + wait + f else n
                s = min(x + wait, right - f - gap)
                if s >= max(x - early, left + duration):
                    latest = s
            if latest is None:
                extra.append(-1)
                continue
            j = i + 1
            while slot(j) - slot(i) < window and slot(j) - slot(i) <= latest + early - x:
                j += 1
            extra.append(j - i - 1)
        cycles, rest = divmod(count, cycle)
        reached = (cycles * sum(v >= 0 for v in extra) + sum(v >= 0 for v in extra[:rest])) / seconds
        paid = sum(founders(extra, count, q) for q in (.55, .45)) / seconds
        # Removing an eligible seat can remove at most one necessary group.
        upper = reached - max(0, paid - GROUP_LIMIT)
        expected += reached * mass
        groups += paid * mass
        best = max(best, reached)
        best_budget = max(best_budget, upper)
        fit += mass if reached >= 150 else 0
        fit_budget += mass if upper >= 150 else 0
    return dict(cohort=p["cohort"], price=price, crossing="free" if crossing else "no",
                overlap_ms=overlap, opportunity_s=expected, groups_s=groups,
                min_groups_for_150_s="none" if expected < 150 else groups - (expected - 150),
                uniform_with_budget_s=expected - max(0, groups - GROUP_LIMIT),
                best_opportunity_s=best, best_with_budget_s=best_budget,
                phase_150_pct=100 * fit, phase_150_and_budget_pct=100 * fit_budget)


def rosters(parts):
    for p in parts:
        for price in PRICES:
            for cross in (False, True):
                overlaps = (0, 12, 18, 20, 26) if price == "full" else (0, 4, 8, 12, 26)
                for early in (overlaps if cross else (0, 26)):
                    yield phases(p, price, cross, early)


def save(out, name, rows):
    with (out / name).open("w", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        for index, row in enumerate(rows):
            if index == 0:
                writer.writerow(row.keys())
            writer.writerow(f"{x:.3f}" if isinstance(x, float) else x for x in row.values())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("control", type=Path)
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent)
    args = parser.parse_args()
    parts = list(intervals(args.control))
    args.out.mkdir(parents=True, exist_ok=True)
    save(args.out, "pieces.csv", parts)
    save(args.out, "turnover.csv", turnover(parts))
    save(args.out, "rosters.csv", rosters(parts))
