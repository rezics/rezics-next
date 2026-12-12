"""Price complete vote commands against the 1B packed parent and screen alternate representations."""
import csv
import sys
from pathlib import Path

from physical_placement import leaf, usable

M = 10**6
VOTES = 400 * M
CAP = usable


def screen(path):
    with path.open() as source:
        parent, = [float(r["peak"]) for r in csv.DictReader(source)
                   if r["objects"] == "1000000000" and r["case"] == "packed"]

    def emit(case, primary, history):
        peak = parent + 1.10 * (primary + (history - 96) * VOTES)
        return dict(case=case, other_vote_B=round(primary/VOTES, 4), history_B=history,
                    peak_GB=round(peak/1e9, 3), remaining_GB=round((CAP-peak)/1e9, 3),
                    room_B_per_pair=round((CAP-peak)/(1.10*VOTES), 4))

    # Current short-inline rows. Even the History allowance is returned for these exclusions.
    # Text and digest fields use a short-inline header. Omit JSON and all padding on the heap.
    header = 28
    labels = len("account") + len("content.reaction.set") + len("rk1.0.") + 43 + 3
    state = len("present") + 1
    receipt = header + 56 + 16 + labels + 33 + state + leaf(20 + labels)
    event = header + 48 + len("com.rezics.content.reaction.changed.v1") + 1 + 37 + state + leaf(16)
    basis = header + 72 + 8 + 2 + leaf(20) + leaf(16)
    vote = len("upvote") + 1
    slot = header + 48 + 5 + vote + leaf(36)
    contribution = header + 48 + vote + leaf(36)
    bucket = header + 40 + vote + leaf(24 + vote)
    total = header + 36 + vote + leaf(20 + vote)
    native = receipt + event + basis + slot + contribution
    yield emit("native_receipt_only", receipt * VOTES, 0)
    yield emit("native_five_only", native * VOTES, 0)
    yield emit("native_spread", (native + bucket + total) * VOTES, 0)

    def packed(name, targets, buckets, totals, single=0, units=0, *,
               extra=0, unchanged=0, cleared=0, escapes=0, group=True):
        changed = VOTES + extra + 2*cleared
        touched = VOTES + cleared
        separate = totals-single
        sizes = (changed, unchanged, touched, buckets, separate)
        coordinates = sum(sizes)
        # One immutable run per physical home and stream. Include the extra partial groups.
        groups = sum((n+127)//128 + 4095 for n in sizes if n)
        # Ordinal journal, active slots and exact last position even after a clear.
        cost = 16*VOTES + 20*touched + 144*changed + 110*unchanged
        cost += 23*buckets + 21*separate - 4*units
        cost += 16*(targets + 100_000) + 2**20
        if group:
            cost += 24*groups - 8*(coordinates-escapes)
        return emit(name, cost, 48)

    hot = (4_000, 32_768_000, 8_000)
    spread = (200*M, VOTES, VOTES)
    yield packed("hot_full_coordinates", *hot, group=False)
    yield packed("hot", *hot)
    yield packed("twenty_each", 20*M, VOTES, 40*M, units=VOTES)
    yield packed("spread_general", *spread)
    yield packed("spread_units", *spread, units=VOTES)
    yield packed("spread_single_full_coordinates", *spread, VOTES, VOTES, group=False)
    yield packed("spread_single", *spread, VOTES, VOTES)
    yield packed("spread_single_escape_15pct", *spread, VOTES, VOTES, escapes=180*M)
    yield packed("spread_switch_back", *spread, VOTES, VOTES, extra=10*M)
    yield packed("spread_unchanged", *spread, VOTES, VOTES, unchanged=20*M)
    yield packed("spread_cleared", 210*M, 410*M, 410*M, 410*M, 410*M, cleared=10*M)


if __name__ == "__main__":
    rows = list(screen(Path(__file__).with_name('placement_budget.csv')))
    output = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator="\n")
    output.writeheader()
    output.writerows(rows)
