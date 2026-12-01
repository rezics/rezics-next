"""Reproduce the named public Detail catalogue on the conditional single-A release clock."""
import argparse
import hashlib
import json
from pathlib import Path
from unittest.mock import patch
from uuid import UUID

import single_a_source_hydration as clock
from single_a_capacity import TITLES


def evaluate(extra_stock):
    physical = clock.Hydrated(clock.HydrationPrice(residency="resident", external_edits=False))
    remaining = set(physical.selected)
    if len(set(extra_stock)) != len(extra_stock) or not set(extra_stock) <= remaining:
        raise ValueError("Supply distinct additional stock ordinals from the original 63-title directory")
    remaining.difference_update(extra_stock)
    physical.selected = sorted(remaining)
    physical.excluded_detail = set(range(len(TITLES))) - remaining
    physical.keys = sorted(UUID(TITLES[index][0]).bytes for index in remaining)
    for index, (uid, _) in enumerate(TITLES):
        assert physical.enrolled(uid, "zh-Hant,en", True) == (index in remaining)
    # Run the frozen public clock against exactly this assembled plant. Preserve the
    # independently hashed scheduler and all of its original owner and price checks.
    with patch.object(clock, "Hydrated", return_value=physical):
        result = clock.run(physical.h)
    assert sum(physical.seen_initial.values()) == result["offered"]["Detail"]
    assert all(index in remaining for _, index in physical.frames)
    return {"scope":"Conditional 60-second issuer with the named set and the original per-route replica calendar.",
            "driver_sha256":hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
            "additional_stock_indices":extra_stock, "selected_indices":sorted(remaining),
            "sorted_uuid_directory_sha256":hashlib.sha256(b"".join(physical.keys)).hexdigest(),
            "result":result}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--extra-stock", default="0,1", help="Comma-separated fixture indices to send to full stock in addition to the nine mandatory defaults")
    args = parser.parse_args()
    try:
        ordinals = [int(value) for value in args.extra_stock.split(",") if value]
        print(json.dumps(evaluate(ordinals), indent=2, sort_keys=True))
    except ValueError as error:
        parser.error(str(error))
