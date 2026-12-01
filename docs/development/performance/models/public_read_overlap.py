"""Bound shared public row loads on the frozen single-A issue schedule."""

import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re


def checked(path, expected):
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f"Input digest mismatch: {path.name}")
    return data


def possible_joins(groups, width):
    """Minimum closed-interval cover per key, with equal-version visits assumed."""
    joined = 0
    for times in groups.values():
        end = -1
        for timestamp in times:
            if timestamp > end:
                end = timestamp + width
            else:
                joined += 1
    return joined


def calculate(manifest_path):
    manifest = json.loads(manifest_path.read_text())

    def captured(name):
        source = manifest[name]
        return checked(Path(source["source"]), source["sha256"])

    def fixture(name):
        data = checked(manifest_path.parent / name, manifest["inputFiles"][name]["sha256"])
        return json.loads(data)

    driver = captured("driver").decode()
    cohort = json.loads(captured("scoredReceipt"))
    cycle = re.search(r"capacity:\s*'([a-z ]+)'", driver).group(1).split()
    if (cohort["offeredRps"], cohort["durationSeconds"], cohort["accounts"]) != (1000, 20, 220):
        raise ValueError("This model uses the original 1 ms nominal issue slots and 220-actor rotation")
    if len(cycle) != 20 or Counter(cycle) != {"subject": 15, "search": 3, "create": 2}:
        raise ValueError("Capacity issuer cycle changed")
    subjects = fixture("catalogue.json")["subjects"]
    ranks = fixture("index-ranked-reference.json")
    if len(subjects) != 72 or len({r["text"] for r in subjects}) != 72:
        raise ValueError("Title rotation changed")
    if {r["id"] for r in subjects} != ranks.keys():
        raise ValueError("Rank reference covers different titles")

    families = ("detail", "search", "both", "localizedBoth", "publicQuery", "signedRequest")
    groups = {family: defaultdict(list) for family in families}
    occurrences = Counter()
    for timestamp in range(1000 * cohort["durationSeconds"]):
        route = cycle[timestamp % len(cycle)]
        index = occurrences[route]
        occurrences[route] += 1
        if route == "create":
            continue
        subject = subjects[index % len(subjects)]
        locale = ("zh-Hant", "en")
        if route == "search":
            if index % 2:
                locale = ("en",)
            keys = [tuple(item) for item in ranks[subject["id"]]]
            if len(keys) != len(set(keys)):
                raise ValueError("Duplicate hit on one page")
            family = "search"
            query = (subject["text"], locale)
            groups["publicQuery"][query].append(timestamp)
            groups["signedRequest"][(index % cohort["accounts"], query)].append(timestamp)
        else:
            family = "detail"
            keys = [("semantic", subject["kind"], subject["id"])]
        for key in keys:
            groups[family][key].append(timestamp)
            groups["both"][key].append(timestamp)
            groups["localizedBoth"][(key, locale)].append(timestamp)

    bounds = []
    for width in (0, 1, 2, 5, 10, 20, 25, 50, 75, 100, 200, 479, 480, 500, 1000, 5000):
        counts = {k: possible_joins(v, width) for k, v in groups.items()}
        extra = counts["both"] - counts["detail"] - counts["search"]
        bounds.append({"issueSpanMsInclusive": width, **counts, "additionalJoinsFromPoolingRoutes": extra})
    return {
        "issuerSha256": manifest["driver"]["sha256"],
        "scoredReceiptSha256": manifest["scoredReceipt"]["sha256"],
        "nominalSlotsMs": {"rate": cohort["offeredRps"], "seconds": cohort["durationSeconds"], "cycle": cycle},
        "searchActors": cohort["accounts"],
        "origins": dict(occurrences),
        "selectedInputs": {k: sum(map(len, v.values())) for k, v in groups.items()},
        "keys": {k: len(v) for k, v in groups.items()},
        "minimumRepeatGapMs": {
            k: min((b - a for times in v.values() for a, b in zip(times, times[1:])), default=None)
            for k, v in groups.items()
        },
        "bounds": bounds,
        "coldFillsUnderStableVersion": {
            k: {"oneSharedStore": len(groups[k]),
                "atMostFourPrivateStores": sum(min(len(times), 4) for times in groups[k].values())}
            for k in ("search", "both", "localizedBoth")
        },
        "meaning": "Upper bound on shared immutable point loads at nominal issue times. Entry skew, "
                   "factor lifetime, version, placement, cost, payload and hit coverage require measurement.",
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="Frozen capacity input manifest")
    args = parser.parse_args()
    print(json.dumps(calculate(args.manifest), indent=2))
