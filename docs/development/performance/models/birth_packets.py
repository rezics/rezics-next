"""Can a fixed-width group form before its oldest birth is due? Replay A or price a regular offer."""
import argparse
import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path

ARMS = (
    ("commands", "commands-32c29d0", ("writerB", "writerBr"), 120),
    ("commands-seal", "commands-32c29d0-seal", ("writerA", "writerB", "writerBr", "writerAr"), 120),
    ("factor-record", "factor-record-32c29d0", ("candidate",), 2000),
    ("summary-abba", "summary-abba-32c29d0", ("control", "control2"), 2000),
    ("factor-record", "factor-record-32c29d0", ("DC",), 2000),
    ("processes", "processes-32c29d0", ("p1", "p2", "p4", "p4r", "p2r", "p1r"), 2000),
)


def packets(stamps, limit, dwell):
    """Minimum packets of size at most limit given common slack and otherwise free service."""
    count = i = 0
    # Any optimal first packet can take these earlier arrivals without delaying its successors.
    while i < len(stamps):
        end = i + 1
        while end < min(i + limit, len(stamps)) and stamps[end] <= stamps[i] + dwell:
            end += 1
        count += 1
        i = end
    return count


def observations(control):
    for family, archive, arms, offered in ARMS:
        for arm in arms:
            folder = control / archive / "artifacts" / arm
            native = json.loads((folder / "native-create-births.json").read_text())
            births = native["births"]
            if (not births or len(births) != native["totalSuccessfulThroughDrain"]
                    or len(births) > offered or sum(b["timely"] for b in births) != native["durableAckCount"]):
                raise ValueError("Incomplete birth receipt")
            if any(type(b["acknowledgedAtMs"]) not in (int, float) or not math.isfinite(b["acknowledgedAtMs"])
                   for b in births):
                raise ValueError("Missing acknowledgement time")
            counts = Counter(b["partitionNo"] for b in births)
            row = dict(family=family, arm=arm, offered=offered, durable=len(births), homes=len(counts))
            for width in (4, 8, 16):
                row[f"home_min_{width}"] = sum(math.ceil(n / width) for n in counts.values())
            ready = []
            # A prior birth may first become ready in this window. No join to current-window ACKs.
            if offered == 120:
                report = json.loads((folder / "report.json").read_text())
                book = json.loads((folder / "birth-intervals.json").read_text())
                start = report["windowStartMs"]
                if (report["durationSeconds"] != 20 or report["dispatched"] != 1200
                        or report["droppedByK6"] or report["maskedSlots"] or report["unfinished"]
                        or book["dropped"]):
                    raise ValueError("Incomplete publication ledger")
                selected = [x for x in book["rows"] if start <= x["ready"] < start + 20000]
                if not selected or any(x["size"] != 1 or not x["nominated"] for x in selected):
                    raise ValueError("Unexpected selected action profile")
                ready = [x["ready"] for x in selected]
                if not all(math.isfinite(x) for x in ready) or ready != sorted(ready):
                    raise ValueError("Clock moved backwards")
            for name, values in (("ack", [b["acknowledgedAtMs"] for b in births]), ("ready", ready)):
                stamps = sorted(values)
                row[f"{name}_n"] = len(stamps) or None
                for width in (4, 8, 16):
                    row[f"{name}_span_{width}_ms"] = min(
                        (right - left for left, right in zip(stamps, stamps[width-1:])), default=None
                    )
                for dwell in (2, 10, 100):
                    row[f"{name}_packets_4_at_{dwell}ms"] = packets(stamps, 4, dwell) if stamps else None
            yield row


def budget():
    """Sensitivity only. Use the same additive slow premium and reserve as the single-A budget."""
    slow = .005 * (9 * 281.78 + 3 * 805.28 + 869.33)
    for rate in (100, 105):
        hot = rate * .4
        for width in (1, 4, 8, 16):
            dwell = 1000 * (width - 1) / rate
            normal = 1.1 * rate * (9 * 9 + 3 * 18 + slow + 52 + dwell / 2) / 1000
            # Price the entire historic COMMIT-to-reply tail once. This favors waiting.
            rest = 25 - 3.549
            service = rest + 9.534 / width
            yield dict(births_s=rate, width=width, oldest_fill_ms=round(dwell, 3),
                       normal_with_fill=round(normal, 3), normal_reserved=25.6,
                       hot_births_s=hot, hot_oldest_fill_ms=round(dwell / .4, 3),
                       hot_budget_ms=round(800 / hot, 3), hot_conditional_ms=round(service, 3),
                       hot_conditional_s=round(800 / service, 3),
                       hot_barrier_min_ms=round(dwell / .4 + rest + 9.534, 3))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--control', type=Path, help='Replay expanded archives in place of the conditional budget')
    args = parser.parse_args()
    rows = list(observations(args.control) if args.control else budget())
    output = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator='\n')
    output.writeheader()
    output.writerows(rows)
