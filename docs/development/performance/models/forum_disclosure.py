"""Price narrower discussion reads on the frozen member trace, without replaying the service."""
import argparse
import csv
import json
import sys
from collections import Counter
from pathlib import Path


def screen(costs):
    # These ordinals identify one full 21-target member offer. Never apply them to another shape.
    record, = (r for r in (json.loads(line) for line in costs.read_text().splitlines())
               if r['arm'] == 'both' and r['shape'] == 'member')
    rows = sorted(record['times'], key=lambda row: row[1])
    tags = record['tags']
    elapsed = record['elapsedMs']
    with Path(__file__).with_name('direct_visits.csv').open() as src:
        visit, = (r for r in csv.DictReader(src) if r['arm'] == 'both' and r['shape'] == 'member')
    median = float(visit['ms_p50'])
    names = {18: 'buyer ', 19: 'direct ', 26: 'SELECT content.thread_watch ',
             32: 'other content.reaction ', 33: 'other content.reaction_total '}
    if not (record['correct'] and int(visit['statements']) == len(rows) == 1085
            and round(elapsed, 3) == 538.995 and all(tags[i].startswith(v) for i, v in names.items())
            and [rows[i][0] for i in (524, 569, 570, 621)] == [26, 32, 33, 26]):
        raise ValueError('Expected the original complete paired member trace')
    for start in (107, 263, 728, 884):
        counts = Counter(row[0] for row in rows[start:start+156])
        if counts[18] != 21 or counts[19] != 22:
            raise ValueError('Changed authorization pass')
    repeated = [(263, 419), (884, 1040)]
    watch = [(474, 524), (571, 621)]  # retain both personal edge reads
    for name, spans in [('total_only', [(570, 571)]), ('all_votes', [(569, 571)]),
                        ('two_disclosures', repeated), ('watch_authority', watch),
                        ('two_disclosures_and_watch', repeated + watch)]:
        indices = {i for a, b in spans for i in range(a, b)}
        # Give the change every scheduling gap up to the next region. Actual elapsed
        # time prices the whole request and overlapping statements only once.
        if any(max(row[2] for row in rows[a:b]) > rows[b][1] for a, b in spans):
            raise ValueError('A region crosses the next dispatch')
        bracket = sum(rows[b][1]-rows[a][1] for a, b in spans) / 1000
        yield dict(sensitivity=name, original=len(rows), omitted=len(indices), remaining=len(rows)-len(indices),
                   buyer_probes_left=sum(r[0] == 18 for i, r in enumerate(rows) if i not in indices),
                   elapsed_ms=round(elapsed, 3), bracket_ms=round(bracket, 3), solo_median_ms=median,
                   scaled_median_if_free_ms=round(median * (1-bracket/elapsed), 3))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('costs', type=Path)
    results = list(screen(parser.parse_args().costs))
    writer = csv.DictWriter(sys.stdout, fieldnames=results[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(results)
