"""Screen expiry windows on the completed R1 guest offer. No cached responses are served."""
import argparse
import csv
import json
from pathlib import Path
import sys

SHAPES = ["idle", "hot", "spread", "spread", "hot", "idle"]
WINDOWS = (0, 100, 250, 450, 500, 600, 750, 1000, 2000, 5000)


def require(valid):
    if not valid:
        raise ValueError("Expected the complete two-wave R1 trace with first-wave event coverage")


def selected(rows, tag, role=None):
    return [r for r in rows if r["tag"] == tag and (role is None or r["role"] == role)]


def schedule(rows, shape):
    def indexed(tag, role, width):
        selected_rows = selected(rows, tag, role)
        by_key = {(r["round"], r["lane"]): r for r in selected_rows}
        require(len(selected_rows) == len(by_key) == 12 * width)
        return by_key

    voters = 0 if shape == "idle" else 2
    require(len(selected(rows, "visit")) == 12 * (6 + 2 * voters))
    require(all(v["ok"] for v in selected(rows, "visit")))
    indexed("visit", "page", 1)
    indexed("visit", "feed", 1)
    visits = indexed("visit", "guest", 4)
    probes = indexed("probe", None, 4)
    receipts = indexed("receipt", None, voters)
    commands = indexed("visit", "ack", voters)
    personal = indexed("visit", "personal", voters)
    visible = indexed("visible", None, {"hot": 1, "idle": 0, "spread": 2}[shape])
    require(len(selected(rows, "audit")) == 1 and selected(rows, "audit")[0]["ok"])
    require(not selected(rows, "skip") and not selected(rows, "fault"))
    previous_end = 0
    samples = []
    for n in range(12):
        offset = (n // 3 % 2) * 2 if shape == "spread" else 0
        actors = {}
        for actor in range(voters):
            key = (n, actor)
            lane = 0 if shape == "hot" else actor if n < 6 else 1 - actor
            actors.setdefault(lane, []).append(actor)
            require(all(receipts[key][field] for field in ("fresh", "ack", "changed", "personal")))
            require(commands[key]["ok"] and personal[key]["ok"] and commands[key]["started"] >= previous_end)
        for lane in range(2):
            group = actors.get(lane, [])
            if group:
                proof = visible[n, min(group)]
                first = visits[n, lane]
                require(proof["eligible"] and proof["size"] == len(group))
                require(max(commands[n, a]["end"] for a in group) <= first["started"])
                require(abs(1000*n + proof["offeredMs"] - first["end"]) < .001)
            for wave in range(2):
                key = (n, lane + 2 * wave)
                v = visits[key]
                require(v["ok"] and all(probes[key][k] for k in ("stable", "consistent", "exact")))
                require(1000*n <= v["started"] < v["end"] <= 1000*(n+1))
                if wave:
                    require(visits[n, lane]["end"] <= v["started"])
                previous_end = max(previous_end, v["end"])
                samples.append((offset + lane, n if group else None, wave, v["started"], v["end"]))
    return samples


def price(schedules, window, clock):
    hits = different = first = groups = affected = unchanged = visits = affected_both = 0
    for samples in schedules:
        last = {}
        for target, event, wave, start, end in samples:
            visits += 1
            if event is not None and not wave:
                groups += 1
            if target in last and start < last[target][0] + window:
                hits += 1
                if event is None:
                    unchanged += 1
                elif event != last[target][1]:
                    affected += 1
                    # All active targets see up, down and clear once in each three-round block.
                    different += int(event % 3 != last[target][1] % 3)
                    first += int(not wave)
                    affected_both += int(bool(wave))
            else:
                last[target] = (start if clock == "request" else end, event)
    return dict(expireFrom=clock, windowMs=window, guests=visits, individualFills=visits-hits,
                potentialHits=hits, inactiveTargetHits=unchanged, olderEventHits=affected,
                differentTallyHits=different, changedTargetRounds=groups,
                firstWaveOlder=first, bothWavesOlder=affected_both)


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("trace", type=Path)
    rows = list(map(json.loads, args.parse_args().trace.read_text().splitlines()))
    plans = selected(rows, "plan")
    require(len(plans) == 1 and plans[0]["plan"] == SHAPES and plans[0]["seconds"] == 12)
    require(len(selected(rows, "visit")) == 624 and len(selected(rows, "probe")) == 288)
    require(len(selected(rows, "complete")) == 1 and selected(rows, "complete")[0]["ok"])
    require([r["shape"] for r in selected(rows, "begin")] == SHAPES)
    schedules = [schedule([r for r in rows if r.get("phase") == i], shape) for i, shape in enumerate(SHAPES)]
    scenarios = [price(schedules, w, c) for c in ("request", "response") for w in WINDOWS]
    writer = csv.DictWriter(sys.stdout, fieldnames=list(scenarios[0]), lineterminator="\n")
    writer.writeheader()
    writer.writerows(scenarios)


if __name__ == "__main__":
    main()
