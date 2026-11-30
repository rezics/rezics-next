"""Price public-card coverage on the retained 20-second mixed schedule."""
import argparse
import json
import re
from collections import Counter
from fractions import Fraction
from pathlib import Path


def estimate(receipts, source):
    stages = receipts / "public-search-service"
    cost = json.loads((stages / "window-work/result.json").read_bytes(), parse_float=Fraction)
    replay = json.loads((stages / "versioned-card-input/comparison.json").read_bytes())
    commands = json.loads((stages / "versioned-card-input/commands.json").read_bytes())
    cell = cost["cells"]["ordinary-150"]
    counters = cell["cpuSecondsInWindow"]
    schedule = source.read_text()
    match = re.search(r"capacity:\s*'([a-z ]+)'", schedule)
    if not match or Counter(match[1].split()) != {"subject": 15, "search": 3, "create": 2}:
        raise ValueError("The nominal route mix has changed")
    if any(part not in schedule for part in (
        "Math.floor(index / slots.length) * mixCounts[name] + offset",
        "subjects[occurrence % subjects.length]",
        "occurrence % 2 ? ['en'] : ['zh-Hant', 'en']",
    )):
        raise ValueError("The historical mixed issuer rotation has changed")
    if (cell["scenarioSeconds"], cell["offeredRate"], replay["offered"]) != (20, 150, 72):
        raise ValueError("Unexpected historical cohort")
    issued = cell["scenarioSeconds"] * cell["offeredRate"]
    weight = Counter(i % replay["offered"] for i in range(issued))
    prices = {k: Fraction(1000, issued) * value[0] for k, value in counters.items()}
    base = sum(prices[k] for k in ("http", "pg", "authority"))
    engine = prices["os"]
    budget = 18
    gap = base + engine - budget
    arms = {}
    for label, indexes in (
        ("wholePublicInputs", replay["wholeIds"]),
        ("coveredSingletonsOnly", commands["scope"]["signedWholeCoveredSingletonOrdinals"]),
    ):
        if len(indexes) != len(set(indexes)) or not set(indexes) <= weight.keys():
            raise ValueError("Invalid original title indices")
        count = sum(weight[i] for i in indexes)
        h = Fraction(count, issued)
        # This sensitivity case charges uncovered requests the historical mean.
        hit_cap = (budget - engine - (1 - h) * base) / h if h else None
        arms[label] = dict(
            syntacticOpportunities=count, totalIssued=issued, optimisticFraction=float(h),
            netMsSavedPerHitWithHistoricalEngineLower=float(gap / h) if h else None,
            maxNonEngineHitMsIfFallbackCostsHistoricalMean=float(hit_cap) if h else None,
        )
    return dict(
        historicalTimely=cell["inWindowCorrect"], targetIssued=issued,
        nonEngineFloorMs=float(base), engineFloorMs=float(engine),
        conditionalBudgetMs=budget, necessaryNetSavingMs=float(gap),
        noEngineNecessarySavingMs=float(base-budget), scopes=arms,
    )


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("receipts", type=Path)
    cli.add_argument("issuer", type=Path)
    args = cli.parse_args()
    print(json.dumps(estimate(args.receipts, args.issuer), indent=2))
