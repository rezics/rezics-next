"""Price background Discovery enrollment separately from issuer outcomes and PIT capacity."""
from __future__ import annotations

import argparse
import math
from dataclasses import asdict, dataclass

HOMES = 4096
# Subject + unresolved + Accounts, then the exact field, property and order dependencies.
NAME_KEYS = 3 + 7
RANK_KEYS = 3 + 9
COMBINED_KEYS = RANK_KEYS + 2


@dataclass(frozen=True)
class Population:
    keys: int
    per_page: int
    enrollments: int
    scans: int
    acknowledgements: int
    edges: int


def population(keys, *, homes=HOMES, fixed=0):
    # Full group offer, before subtracting authorization, retained pins and other work.
    budget = 1000 - 128 - 5 - fixed
    per_page = min(16, budget // (34 + 8 + 2 * keys))
    if fixed < 0 or keys < 1 or homes < 1 or per_page < 1:
        raise ValueError("No complete grouped enrollment at those prices")
    return Population(
        keys=keys,
        per_page=per_page,
        enrollments=math.ceil(homes / per_page),
        scans=sum(math.ceil(homes / limit) for limit in (128, 96, 128)),
        acknowledgements=math.ceil(homes / 24),
        edges=keys * homes,
    )


def savings(avoided, fixed=0):
    """Charge the extra parent even when no child can reuse it."""
    if not isinstance(avoided, int) or avoided < 0:
        raise ValueError("Avoided populations must be nonnegative integers")
    narrow, wide, named = (population(k, fixed=fixed) for k in (RANK_KEYS, COMBINED_KEYS, NAME_KEYS))
    return {
        k: getattr(narrow, k) + avoided * getattr(named, k) - getattr(wide, k)
        for k in ("enrollments", "scans", "acknowledgements", "edges")
    }


def readers(*, inventory, extra, seconds=120, capacity=300):
    """Keep the measured end inventory. Charge one new context per newly retained visit."""
    if not (0 <= inventory <= capacity and extra >= 0 and seconds > 0):
        raise ValueError("Invalid physical reader inventory")
    headroom = capacity - inventory
    return dict(
        available=headroom,
        required_closes=max(0, extra - headroom),
        max_incremental_rate=headroom / seconds,
        unbounded_end=inventory + extra,
    )


def generations(*, spacing_ms, keep_ms=300_000, inventory=2, capacity=300, simultaneous=1):
    """Resident contexts with one exact reader per generation and no lost cleanup.

    A generation is continuously in use through the opening of its successor.
    An earlier reader stays live until its final lease expires. Key changes,
    concurrent cold founders and extra shards each consume physical contexts.
    """
    if min(spacing_ms, keep_ms, simultaneous) <= 0 or not 0 <= inventory < capacity:
        raise ValueError("Invalid physical generation model")
    per_family = 1 + math.ceil(keep_ms / spacing_ms)
    available = (capacity - inventory) // simultaneous
    return dict(
        peak=inventory + per_family * simultaneous,
        fits=per_family <= available,
        minimum_spacing_ms=math.ceil(keep_ms / (available - 1)) if available > 1 else None,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixed", type=int, default=0, help="Extra charged inputs per page")
    args = parser.parse_args()
    for count in (NAME_KEYS, RANK_KEYS, COMBINED_KEYS):
        print(asdict(population(count, fixed=args.fixed)))
    for avoided in (0, 1, 3, 4):
        print(avoided, savings(avoided, args.fixed))
