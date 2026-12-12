"""Reduce fixed-label J3 observations. No log content or individual trial payloads are exported."""
import argparse
import collections
import csv
import json
import math
from pathlib import Path


def percentile(values, p):
    if not values:
        return None
    return round(sorted(values)[math.ceil(len(values) * p / 100) - 1], 3)


def write(dst, rows):
    if not rows:
        return
    with dst.open("x", newline="") as output:
        w = csv.DictWriter(output, list(rows[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def finite(value):
    return type(value) in (int, float) and math.isfinite(value) and value >= 0


def price(turn, path):
    frame, cost = turn["frames"], turn["cost"]
    wire = frame["transport"]
    admission, start, end = [wire[k] for k in ("admissionEndMs", "bodyStartMs", "bodyEndMs")]
    first, stable = frame["firstUsefulMs"], frame["stableMs"]
    handle = path["handleMs"]
    if not (turn["valid"] and turn["activation"] and path["flushed"] and path["measured"]
            and path["submitted"] == path["confirmed"] == 1 and path["sql"] == path["closedSql"]
            and all(cost[k] == 1 for k in ("requestedEntry", "guardRequests", "guardedBody", "finalAfterGuard",
                                           "exactBody", "previous", "next", "path", "ownerRead"))
            and cost["all"] == 7 and wire["visits"] == wire["bodies"] == 1
            and all(finite(n) for n in (admission, start, end, first, stable, handle, path["readMs"]))
            and admission <= start <= end <= first <= stable and path["readMs"] <= handle <= end - start):
        return None
    body = end - start
    return dict(entry=admission, gap=start-admission, body=body, after=first-end,
                settle=stable-first, first=first, stable=stable, handle=handle, path=path["readMs"],
                rest=body-handle, host_controls=turn["throughControlsMs"], sql=path["closedSql"])


def offers(file):
    grouped = collections.defaultdict(lambda: collections.defaultdict(list))
    order = []
    with file.open(errors="replace") as src:
        for line in src:
            if not line.startswith("j3-observation "):
                continue
            r = json.loads(line.partition(" ")[2])
            t = r.get("trial")
            if t not in ("A1", "B1", "B2", "A2"):
                raise ValueError("Unlabelled trial")
            if not order or t != order[-1]:
                if t in order:
                    raise ValueError("Repeated trial")
                order.append(t)
            if r["event"] in ("plan", "path-price", "turn", "wall", "complete"):
                grouped[t][r["event"]].append(r)
    if order != ["A1", "B1", "B2", "A2"]:
        raise ValueError("Retain all four offers, including absent sessions, in chapter_path.py.")
    for t in order:
        data = grouped[t]
        actions = [x["action"] for x in data["turn"]]
        if (len(data["plan"]) != 1 or any(data["plan"][0][a] != 20 for a in ("next", "previous"))
                or actions != [x["action"] for x in data["path-price"]]
                or (data["wall"] and actions != [x["action"] for x in data["wall"]])):
            raise ValueError("Incomplete selection or nonmatching observations")
        for action in ("next", "previous"):
            indices = [i for i, a in enumerate(actions) if a == action]
            if len(indices) > 20:
                raise ValueError("Repeated moves")
            samples, walls = [], []
            for i in indices:
                row = price(data["turn"][i], data["path-price"][i])
                if row:
                    samples.append(row)
                    if data["wall"]:
                        walls.append((row, data["wall"][i], data["turn"][i]["frames"]["transport"]))
            base = dict(trial=t, move=action, planned=20, seen=len(indices), timed=len(samples),
                        close=int(len(data["complete"]) == 1 and data["complete"][0]["valid"] is True))
            yield base, samples, walls


def summary(base, rows):
    return [
        dict(**base, ms_label=key, p50=percentile([r[key] for r in rows], 50),
             p95=percentile([r[key] for r in rows], 95), p99=percentile([r[key] for r in rows], 99))
        for key in ("entry", "gap", "body", "after", "settle", "first", "stable", "handle",
                    "path", "rest", "host_controls", "sql")
    ]


def screen(base, rows):
    for name, saving in {
        "actual": lambda r: 0,
        "zero_walk": lambda r: r["path"],
        "zero_part_handler": lambda r: r["handle"],
        "start_neighbors_upper": lambda r: r["rest"] / 2,
        "start_all_upper": lambda r: r["body"] / 2,
        "zero_body": lambda r: r["body"],
    }.items():
        first = [r["first"] - saving(r) for r in rows]
        stable = [r["stable"] - saving(r) for r in rows]
        needed = [max(0, (r["stable"] - 500) * 100 / r["body"]) for r in rows]
        yield dict(**base, model=name, delta50=percentile([saving(r) for r in rows], 50),
                   first95=percentile(first, 95) if len(first) == 20 else None,
                   stable95=percentile(stable, 95) if len(stable) == 20 else None,
                   first500=sum(n <= 500 for n in first), stable500=sum(n <= 500 for n in stable),
                   required_body_pct=percentile(needed, 95) if name == "actual" and len(needed) == 20 else None)


def split_wall(row, wall, transport):
    if not wall["matched"] or wall["paid"] != 7 or wall["measured"] != 7:
        return None
    spans = wall["spans"]
    stages = ("entry", "guard", "part", "previous", "next", "close", "position")
    start, end, auth = ({k: spans[k][i] for k in stages} for i in range(3))
    if any(not finite(end[k] - start[k]) for k in stages):
        return None
    length = {k: end[k] - start[k] for k in stages}
    group = ("part", "previous", "next")
    fan_start, fan_end = min(start[k] for k in group), max(end[k] for k in group)
    if (start["guard"] != 0 or end["entry"] > 0 or end["guard"] > fan_start
            or fan_end > start["close"] or abs(length["part"] - row["handle"]) > 2):
        return None
    values = {
        "entry_click_outside_handle": row["entry"] - length["entry"],
        "guard_to_first_fan": fan_start - end["guard"],
        "fan": fan_end - fan_start,
        "fan_start_spread": max(start[k] for k in group) - fan_start,
        "last_fan_to_close": start["close"] - fan_end,
        "first_to_last_handle": end["close"],
        "body_outside_first_last_handle": row["body"] - end["close"],
        "position_start_minus_close_end": start["position"] - end["close"],
    }
    for k in stages:
        values[k + "_handle"] = length[k]
        if finite(auth[k]) and auth[k] <= length[k] + .002:
            values[k + "_authenticate"] = auth[k]
            values[k + "_other"] = length[k] - auth[k]
    for k in group:
        # Freeze all arrival times, remove only this handler, then keep all other completions.
        left = max(start[k], max(end[j] for j in group if j != k))
        values[k + "_zero_handle_delta"] = fan_end - left
    values["both_neighbors_zero_handle_delta"] = fan_end - max(
        end["part"], start["previous"], start["next"])
    critical = ("entry", "guard", "close", *group)
    if all(k + "_authenticate" in values for k in critical):
        values["auth_only_ceiling"] = (auth["entry"] + auth["guard"] + auth["close"]
                                      + fan_end - max(end[k] - auth[k] for k in group))
    values["fan_idle_ceiling"] = values["guard_to_first_fan"] + values["last_fan_to_close"]
    for resource, keys, init, terminal in (
        ("entry", ("entryStartMs", "entrySentMs", "entryHeadersMs"), 0, row["entry"]),
        ("body", ("bodyStartMs", "bodySentMs", "bodyHeadersMs"), transport["bodyStartMs"], transport["bodyEndMs"]),
    ):
        start_ms, sent, headers = [transport.get(k) for k in keys]
        if all(finite(x) for x in (start_ms, sent, headers)) and init <= start_ms <= sent <= headers <= terminal:
            if resource == "entry":
                values["click_to_entry_start"] = start_ms
            values[resource + "_start_to_request"] = sent - start_ms
            values[resource + "_request_to_headers"] = headers - sent
            values[resource + "_headers_to_end"] = terminal - headers
    return values


def timeline(base, pairs):
    selected = [(r, v) for r, w, t in pairs if (v := split_wall(r, w, t)) is not None]
    values = [v for _, v in selected]
    labels = sorted({k for row in values for k in row})
    savings = {"entry_handle", "guard_handle", "close_handle", "part_zero_handle_delta",
               "previous_zero_handle_delta", "next_zero_handle_delta", "both_neighbors_zero_handle_delta",
               "fan", "auth_only_ceiling", "fan_idle_ceiling"}
    for name in labels or ["missing"]:
        numbers = [row[name] for row in values if name in row]
        ideal = ([r["stable"] - v[name] for r, v in selected]
                 if name in savings and len(numbers) == 20 else [])
        yield dict(**base, matched=len(values), label=name, n=len(numbers),
                   positive=sum(x > 0 for x in numbers), negative=sum(x < 0 for x in numbers),
                   p50=percentile(numbers, 50), p95=percentile(numbers, 95),
                   ideal_stable95=percentile(ideal, 95), ideal500=sum(x <= 500 for x in ideal) if ideal else None)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("log", type=Path)
    cli.add_argument("out", type=Path)
    args = cli.parse_args()
    totals, prices, windows = [], [], []
    for base, rows, walls in offers(args.log):
        totals.extend(summary(base, rows))
        prices.extend(screen(base, rows))
        if walls:
            windows.extend(timeline(base, walls))
    args.out.mkdir(exist_ok=False)
    write(args.out / "components.csv", totals)
    write(args.out / "sensitivity.csv", prices)
    write(args.out / "timeline.csv", windows)


if __name__ == "__main__":
    main()
