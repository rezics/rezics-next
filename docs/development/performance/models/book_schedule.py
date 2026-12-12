"""Finite-window permit/VU replay for the Book journey, with fixed service charges.

Only the normal permit and VU queues are represented. All owners are assumed correct.
The inverse model must independently check the remaining shared resource budgets.
"""
from __future__ import annotations

import argparse
import heapq
import json
import math
import random
from collections import Counter

from unified_capacity import KINDS, LANES, LIMITS, ORDER, Scenario, TARGET, inverse, mix, sample_table

STEPS = ((0,), (1, 1, 0), (2,))
US = 1_000_000


def ranks(values):
    if not values:
        return [None] * 3
    ordered = sorted(values)
    return [ordered[math.ceil(p * len(ordered)) - 1] / 1000 for p in (0.5, 0.95, 0.99)]


def replay(table, rate=1050, seconds=60, vus=150, listeners=2, fallback=0.005, seed=27,
           pattern="dispersed", imbalance=1.1, round_trip_ms=2, residual=1):
    """Replay all originals. Every dispatched original stays on one listener until its last step."""
    if not all(type(n) is int and n > 0 for n in (rate, seconds, vus)) or rate * seconds % len(ORDER):
        raise ValueError("Use positive integral offers with complete 20-slot cycles")
    if pattern not in ("dispersed", "clustered", "independent"):
        raise ValueError("Invalid fallback calendar")
    visits = tuple(rate * n / 1000 for n in TARGET)
    scenario = Scenario(visits=visits, listeners=listeners, fallback=fallback, imbalance=imbalance,
                        round_trip_ms=round_trip_ms, residual=residual)
    estimate = inverse(table, scenario)
    normal = tuple(math.ceil(n * 1000) for n in estimate["normal_hold_ms"])
    slow = tuple(math.ceil(n * 1000) for n in estimate["fallback_hold_ms"])
    route_total = mix(tuple(rate * seconds * n // 1000 for n in TARGET))
    offers, issued, timely, missing = (Counter() for _ in range(4))
    latencies = [[], [], []]
    first_pages = []
    wait = []
    server = [[0] * (LIMITS["normal"] // listeners) for _ in range(listeners)]
    order = [0, 0, 0]
    slow_calls = [0, 0, 0]
    placement = random.Random(seed)
    fallbacks = random.Random(seed + 1)
    weight = min(listeners, imbalance) / listeners
    window = seconds * US
    total = rate * seconds
    live = peak = 0
    # Events are ordered by (time, kind, original). Complete a step before a fresh arrival at a tie.
    events = [(0, 1, 0, 0, -1, 0)]
    while events:
        now, arrival, ordinal, step, worker, start = heapq.heappop(events)
        lane = KINDS.index(ORDER[ordinal % len(ORDER)])
        itinerary = STEPS[lane]
        if arrival:
            offers[lane] += 1
            if ordinal + 1 < total:
                due = (ordinal + 1) * US // rate
                heapq.heappush(events, (due, 1, ordinal + 1, 0, -1, due))
            if live >= vus:
                missing[lane] += 1
                continue
            issued[lane] += 1
            live += 1
            peak = max(peak, live)
            worker = 0 if placement.random() < weight else placement.randrange(1, listeners)
        else:
            if lane == 1 and step == 1:
                first_pages.append(now - start)
            if step == len(itinerary):
                live -= 1
                latencies[lane].append(now - start)
                timely[lane] += now < window
                continue

        route = itinerary[step]
        order[route] += 1
        index = order[route]
        # Use the same number of expensive calls for either deterministic calendar absent VU drops.
        width = math.floor(route_total[route] * fallback)
        if pattern == "dispersed":
            expensive = index * width // route_total[route] != (index - 1) * width // route_total[route]
        elif pattern == "clustered":
            offset = (route_total[route] - width) // 2
            expensive = offset < index <= offset + width
        else:
            expensive = fallbacks.random() < fallback
        slow_calls[route] += expensive
        slots = server[worker]
        begin = max(now, slots[0])
        wait.append(begin - now)
        end = begin + normal[route] + (slow[route] if expensive else 0)
        heapq.heapreplace(slots, end)
        heapq.heappush(events, (end, 0, ordinal, step + 1, worker, start))

    lanes = {
        name: {
            "offered": offers[i], "issued": issued[i], "dropped": missing[i], "failed": 0,
            "timely": timely[i], "late": len(latencies[i]) - timely[i],
            "p50_p95_p99_ms": ranks(latencies[i]),
            "meets_volume": timely[i] >= seconds * TARGET[i],
        } for i, name in enumerate(LANES)
    }
    return {
        "pattern": pattern, "seconds": seconds, "listeners": listeners, "seed": seed,
        "all_resource_screen": estimate["inside"], "peak_vus": peak, "vus": vus,
        "calls": order, "slow_calls": slow_calls, "permit_wait_p50_p95_p99_ms": ranks(wait),
        "first_search_p50_p95_p99_ms": ranks(first_pages),
        "first_search_within_200_ms": sum(t <= 200_000 for t in first_pages),
        "lanes": lanes,
    }


def recurring_peaks(table, rate=1050, listeners=2):
    """An exact no-wait witness for normal holds only. Alternate each original lane by process."""
    visits = tuple(rate * n / 1000 for n in TARGET)
    s = Scenario(visits=visits, listeners=listeners, fallback=1, residual=0.005)
    result = inverse(table, s)
    durations = [math.ceil((a + b) * 1000) for a, b in
                 zip(result["normal_hold_ms"], result["fallback_hold_ms"])]
    # Keep every time in microseconds times the arrival rate to avoid rounding interarrival gaps.
    lengths = [rate * sum(durations[i] for i in trip) for trip in STEPS]
    period = listeners * len(ORDER) * US
    history = math.ceil(max(lengths) / period)
    points = [[] for _ in range(listeners)]
    # All arrivals and process assignments repeat every period. Older jobs end before the final period.
    for epoch in range(-history, 1):
        counts = Counter()
        for ordinal, code in enumerate(ORDER * listeners):
            worker = counts[code] % listeners
            counts[code] += 1
            start = epoch * period + ordinal * US
            end = start + lengths[KINDS.index(code)]
            if end > 0:
                points[worker].extend([(max(start, 0), 1), (end, -1)])
    peaks = []
    for stream in points:
        live = high = 0
        for _, delta in sorted(stream):
            live += delta
            high = max(high, live)
        peaks.append(high)
    return {"per_listener_peak": peaks, "durations_us": durations,
            "permits_sufficient": max(peaks) <= LIMITS["normal"] // listeners}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rate", type=int, default=1050)
    parser.add_argument("--seconds", type=int, default=60)
    parser.add_argument("--vus", type=int, default=150)
    parser.add_argument("--listeners", type=int, choices=[1, 2, 4], default=2)
    parser.add_argument("--fallback", type=float, default=0.005)
    parser.add_argument("--residual", type=float, default=1)
    parser.add_argument("--seed", type=int, default=27)
    parser.add_argument("--imbalance", type=float, default=1.1)
    parser.add_argument("--round-trip-ms", type=float, default=2)
    args = parser.parse_args()
    table = sample_table()
    output = {calendar: replay(table, pattern=calendar, **vars(args))
              for calendar in ("dispersed", "independent", "clustered")}
    uniform = dict(vars(args), fallback=1, residual=args.fallback * args.residual)
    output["uniform_expected_cost"] = replay(table, **uniform)
    print(json.dumps(output, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
