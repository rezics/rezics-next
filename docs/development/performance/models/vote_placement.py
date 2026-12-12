"""Price converged Post/Thread votes against the selected-path placement screen."""
import csv
import math
import sys
from pathlib import Path

from physical_placement import leaf, usable


def heap_and_pk(fixed, key):
    # Same deliberately optimistic tuple and line pointer allowance as the parent.
    return fixed + 28 + leaf(key)


def screen(path):
    with path.open() as source:
        cases = {(int(r['objects']), r['case']): r for r in csv.DictReader(source)}
    actor = heap_and_pk(48, 36)
    contribution = heap_and_pk(48, 36)
    receipt = heap_and_pk(56, 20)
    event = heap_and_pk(48, 16)
    for n in sorted({n for n, _ in cases}):
        packed = cases[n, 'packed']
        native = cases[n, 'proxy_compound']
        votes = 40 * (n // 100)
        fixed = sum(float(packed[k]) for k in ('wal', 'translog', 'temp'))
        search = sum(float(packed[k]) for k in ('subjects', 'discovery', 'overlap', 'pinned_segments', 'merges'))
        for case in ('proxy_small', 'proxy_compound'):
            primary = float(cases[n, case]['source_and_paths']) + float(packed['unique_payloads'])
            base = primary * 1.10 + search + fixed
            # No Book inventory, History, auxiliary indexes or extra Account/Space data.
            yield project(n, case + '_free_inventory', base, votes, 0, receipt + event, contribution)
        # Packed already allocates 48 bytes per actor slot and 48 per non-Book History.
        # Give both back, even though native History still needs space.
        yield project(n, 'packed_native_slots', float(packed['peak']), votes, 96, 0, actor + contribution)
        yield project(n, 'packed_native_votes', float(packed['peak']), votes, 96,
                      receipt + event, actor + contribution)
        # The native source includes actor slots. Replace just their surcharge and
        # their non-Book allowance in pg_other, retaining all other owner prices.
        yield project(n, 'compound_native_votes', float(native['peak']), votes, actor * 0.5 + 128,
                      receipt + event, contribution)


def project(n, name, base, votes, credit, command, state):
    peak = base + 1.10 * votes * (state + command - credit)
    raw = peak / 0.80 / 2**40
    return dict(objects=n, case=name, active_pairs=votes, replaced_bytes=credit,
                command_bytes=command, state_bytes=state, parent_peak_gb=round(base / 1e9, 3),
                peak_gb=round(peak / 1e9, 3), excess_gb=round((peak-usable) / 1e9, 3),
                raw_tib=round(raw, 6), whole_tib=math.ceil(raw))


if __name__ == '__main__':
    rows = list(screen(Path(__file__).with_name('placement_budget.csv')))
    output = csv.DictWriter(sys.stdout, fieldnames=list(rows[0]), lineterminator='\n')
    output.writeheader()
    output.writerows(rows)
