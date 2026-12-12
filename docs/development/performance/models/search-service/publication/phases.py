"""Reduce the four archived role arms to timings and periodic Search opportunities."""
import csv
import json
import sys
from fractions import Fraction
from math import lcm
from pathlib import Path

OUT = Path(__file__).resolve().parent


def save(name, rows):
    with (OUT / name).open("w", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        for row in rows:
            writer.writerow(f"{float(x):.2f}" if isinstance(x, Fraction) else x for x in row)


def exposure(control):
    samples = []
    sends = missing = one = after = 0
    for arm in ("writerA", "writerB", "writerBr", "writerAr"):
        folder = control / "role-32c29d0" / "artifacts" / arm

        def read(name):
            return json.loads((folder / (name + ".json")).read_bytes())

        report = read("report")
        start = report["windowStartMs"]
        end = start + report["durationSeconds"] * 1000
        sent = set()
        spans = []
        for row in read("birth-intervals")["rows"]:
            if "intentStart" not in row and "fresh" not in row:
                continue
            begin = row["batchStart" if "fresh" in row else "intentStart"]
            close = row.get("ownSQL", row.get("groupSQL"))
            # Keep carry-in for overlap. Only ready attempts inside the offer price a new wave.
            spans.append((begin, row["settled"], row["readEnd"], close))
            if start <= row["ready"] < end:
                if row["size"] != 1 or "fresh" in row:
                    raise ValueError("Expected ordinary singleton observations")
                sent.add(row["refresh"]["sent"])
                samples.append((close - row["retained"], row["settled"] - begin,
                                row["readEnd"] - row["retained"], row["refresh"]["sent"] - row["enqueued"]))
        sends += len(sent)
        for req in read("request-work")["requests"]:
            if req.get("surface") != "discovery" or req["status"] != 503 or not start <= req["at"] < end:
                continue
            windows = req.get("rankWindows")
            if not windows or not any(p[:2] == ["normal", "continuation"] for p in req["permits"]):
                continue
            kind, left, right, outcome = windows[-1]
            if (kind, outcome) != ("scoped", "no-cut"):
                continue
            lo, hi = req["at"] + left - 2, req["at"] + right + 2
            if start <= lo and hi < end:
                missing += 1
                overlap = [s for s in spans if s[0] <= hi and s[1] > lo]
                if len(overlap) == 1:
                    one += 1
                    after += overlap[0][2] <= lo and hi < overlap[0][3]
    means = [Fraction(sum(xs), len(samples)) for xs in zip(*samples)]
    save("exposure.csv", [
        ["attempts", "refresh_sends", "inner_ms", "outer_ms", "to_readback_ms", "queue_ms",
         "continuation_no_cut", "one_outer", "after_readback_before_settlement"],
        [len(samples), sends, *means, missing, one, after],
    ])
    return means


def opportunities(period, duration, homes):
    # In the recorded range even the last arrival during a pulse can wait for both pages.
    # An arrival late in the quiet gap may instead finish page one and cross the pulse.
    if not (period >= 100 and 40 < duration < 60):
        raise ValueError("Re-derive the permitted start intervals outside the recorded range")
    continuous = [(0, period - 40), (period + duration - 60, period)]
    split = continuous + [(max(period - 40, period + duration + 14 - 100), period - 26)]
    positions = [Fraction((i + j) % (10 * homes), 10 * homes) * period
                 for i in range(0, lcm(20, 10 * homes), 20) for j in (3, 9, 14)]

    # With half-open intervals the best common phase occurs at an entering edge.
    def count(shift):
        return sum(any(a <= (p + shift) % period < b for a, b in split) for p in positions)

    best = max(count(a - p) for a, _ in split for p in positions)
    mean = 100 * sum(b - a for a, b in continuous) / period
    crossed = 100 * sum(b - a for a, b in split) / period
    return mean, crossed, Fraction(100 * best, len(positions)), mean - 900 / period


if __name__ == "__main__":
    inner, outer, _, queue = exposure(Path(sys.argv[1]))
    rows = [["births_s", "homes", "side", "period_ms", "duration_ms", "continuous_pct",
             "split_pct", "best_split_pct", "continuous_with_detail_pct"]]
    for rate, homes in ((6, 1), (100, 10), (105, 11)):
        period = Fraction(1000 * homes, rate)
        for side, price in (("inner", inner), ("outer", outer)):
            duration = price - queue
            rows.append([rate, homes, side, period, duration, *opportunities(period, duration, homes)])
    save("phases.csv", rows)
