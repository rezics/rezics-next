"""Coverage and steady delivery for a fixed catalogue. Illustrative inputs, no live grants."""
from dataclasses import dataclass
from math import isfinite

MIB = 2**20


@dataclass(frozen=True)
class Cohort:
    works: int
    stored_mib: int
    read_mib: int
    requested_per_s: float


# One release per work in one language and territory. Usage is uniform within a cohort.
TEXT = Cohort(90_000, 1, 1, 8)
VIDEO = Cohort(10_000, 1024, 512, 2)


def price(rows, *, copies=2, byte_hit=0.8):
    """Each row names a cohort, rights held, deliverable releases and eligible share of demand."""
    if not isinstance(copies, int) or copies < 1 or not 0 <= byte_hit <= 1:
        raise ValueError("invalid placement")
    works = rights = ready = stored = offered = available = delivered = 0
    for kind, held, prepared, eligible in rows:
        if (not all(type(n) is int for n in (kind.works, held, prepared, kind.stored_mib, kind.read_mib))
                or not 0 <= prepared <= held <= kind.works or kind.works == 0
                or not 0 <= eligible <= 1 or not 0 < kind.read_mib <= kind.stored_mib
                or not isfinite(kind.requested_per_s) or kind.requested_per_s < 0):
            raise ValueError("invalid cohort")
        works += kind.works
        rights += held
        ready += prepared
        stored += prepared * kind.stored_mib
        offered += kind.requested_per_s
        starts = kind.requested_per_s * prepared / kind.works * eligible
        available += starts
        delivered += starts * kind.read_mib
    if not works or not offered:
        raise ValueError("missing denominator")
    return dict(
        rights_pct=100 * rights / works,
        ready_pct=100 * ready / works,
        served_pct=100 * available / offered,
        stored_tib=copies * stored / 2**20,
        egress_mib_s=delivered,
        origin_mib_s=delivered * (1 - byte_hit),
        wire_gbit_s=delivered * MIB * 8 / 1e9,
    )


if __name__ == "__main__":
    # Every caller is eligible in this comparison. Hold arrival rates and copies fixed.
    for name, text, video, ready in [
        ("text first", 90_000, 0, 0),
        ("video first", 80_000, 10_000, 10_000),
        ("all rights, video pending", 90_000, 10_000, 0),
        ("all ready", 90_000, 10_000, 10_000),
    ]:
        result = price([(TEXT, text, text, 1), (VIDEO, video, ready, 1)])
        print(name, {k: round(v, 4) for k, v in result.items()})
