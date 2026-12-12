"""Price Discovery account identity work inside the original public offer.

Identify statements by recorded SQL text hashes, independent of trace insertion order.
An HTTP leg is not a completed visitor journey. The repeated-home sensitivity assumes
four binding observations, two before/after each of two independent hydrations.
"""
from __future__ import annotations

import csv
import sys
from collections import Counter
from pathlib import Path

from a_pressure import quantiles
from offer_routes import public_statement_window
from single_a_demand import read_file

QUERIES = {
    "links": "9418465939433011435",
    "bound": "16074638934304028718",
    "restored": "14000500254078260512",
    "home": "11247456083147806897",
    "page": "13194136000133937216",
}


def summarize(key, times):
    return {f"{key}_p{q}": n for q, n in zip((50, 95, 99), quantiles(times), strict=True)}


def observations(arm):
    trace = read_file(arm, "request-work")
    start, end, window = public_statement_window(arm, trace)
    ids = {h: k for k, h in QUERIES.items()}
    by_id = {str(i): ids[v.split()[-1]] for i, v in enumerate(trace["summaries"]) if v.split()[-1] in ids}
    expected = Counter(QUERIES.keys())
    if arm.name == "accounts" and "home" not in by_id.values():
        del expected["home"]
    if Counter(by_id.values()) != expected:
        raise ValueError("Missing or ambiguous native identity statements")
    groups = {}
    for r in trace["requests"]:
        if not start <= r["at"] < end or r["surface"] not in ("text", "pagination", "kind"):
            continue
        if "-1" in r["sql"]:
            raise ValueError("Truncated statement ledger")
        n, ms = Counter(), Counter()
        for q, (count, elapsed) in r["sql"].items():
            n["all"] += count
            if q in by_id:
                n[by_id[q]] += count
                ms[by_id[q]] += elapsed
        groups.setdefault((r["surface"], r["status"], n["links"], n["home"]), []).append((r["elapsed"], n, ms))
    for (surface, status, links, home), entries in sorted(groups.items()):
        totals = sum((n for _, n, _ in entries), Counter())
        prices = sum((ms for _, _, ms in entries), Counter())
        # A page read at each endpoint of each of four mapping double collects.
        # Negative bindings can skip more. Linked single-home groups keep their old path.
        modeled = status == 200 and links == 8 and home == 16 and all(
            n["page"] == 1 and n["bound"] == n["restored"] == home for _, n, _ in entries
        )
        base, packed, free = [], [], []
        for elapsed, n, ms in entries:
            base.append(elapsed)
            if modeled:
                guards = ms["bound"] + ms["restored"]
                price = ms["home"] + guards
                # Charge current page latency as a proxy for each new page observation.
                # The page already in the trace has separate obligations and stays in the price.
                packed.append(max(0, elapsed - price + 8 * ms["page"] + guards / 2))
                free.append(max(0, elapsed - price))
        yield dict(arm=arm.name, window=window, surface=surface, status=status, links_per_leg=links, homes_per_leg=home,
                   http=len(entries), sql=totals["all"], **{k: totals[k] for k in QUERIES},
                   **{k + "_ms": round(prices[k], 3) for k in QUERIES},
                   packed_sql=totals["all"] - 24 * len(packed) if packed else None,
                   **summarize("http", base), **summarize("packed", packed), **summarize("free", free))


if __name__ == "__main__":
    rows = [item for arm in sys.argv[1:] for item in observations(Path(arm))]
    if not rows:
        raise SystemExit("Supply one or more public offer directories")
    output = csv.DictWriter(sys.stdout, fieldnames=rows[0], lineterminator="\n")
    output.writeheader()
    output.writerows(rows)
