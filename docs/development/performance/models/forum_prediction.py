"""Check a fixed cost sensitivity on a later four-way reading-page experiment."""
import argparse
import csv
import sys
from pathlib import Path

from a_pressure import quantiles
from thread_preparation import FORUM_ARMS, FORUM_ORDERS, decode

CASES = {'pair': 'two_disclosures', 'watch': 'watch_authority', 'both': 'two_disclosures_and_watch'}


def members(calls, offer, arm):
    # One release is one sampling unit. Never drop a single member from a joint arrival.
    if offer == 'solo':
        return [[calls['timing', 'member', arm, i]['elapsedMs']] for i in range(12)]
    return [[v['received'] for v in calls['concurrent', None, arm, i]['visits'] if v['shape'] == 'member']
            for i in range(len(FORUM_ORDERS))]


def flatten(blocks, omit=None):
    return [x for i, values in enumerate(blocks) if i != omit for x in values]


def compare(path):
    calls = decode(path, FORUM_ARMS, FORUM_ORDERS)
    with Path(__file__).with_name('forum_disclosure.csv').open() as source:
        fixed = {r['sensitivity']: r for r in csv.DictReader(source)}
    for offer in ('solo', 'joint'):
        blocks = {arm: members(calls, offer, arm) for arm in FORUM_ARMS}
        ref = quantiles(flatten(blocks['base']))
        # The absolute forecast belongs to the original solo screen. Only transfer
        # its dimensionless fraction to another reference, including the joint case.
        for arm, case in CASES.items():
            model = fixed[case]
            scale = 1 - float(model['bracket_ms']) / float(model['elapsed_ms'])
            values = flatten(blocks[arm])
            med, tail, p99 = quantiles(values)
            def difference(omit):
                return (quantiles(flatten(blocks[arm], omit))[0] -
                        scale * quantiles(flatten(blocks['base'], omit))[0])
            residuals = [difference(i) for i in range(len(blocks['base']))]
            item = dict(offer=offer, arm=arm, releases=len(residuals), offered=len(values),
                        timely=sum(x <= 250 for x in values), scale=round(scale, 6))
            if offer == 'solo':
                base = calls['sql', 'member', 'base', 0]
                observed = calls['sql', 'member', arm, 0]
                item.update(old_p50=float(model['scaled_median_if_free_ms']),
                            predicted_calls=int(model['remaining']), calls=observed['statements'],
                            predicted_drop=int(model['omitted']), drop=base['statements']-observed['statements'],
                            predicted_buyers=int(model['buyer_probes_left']), buyers=observed['buyerReads'])
            yield dict(item, base_p50=ref[0], transferred_p50=round(scale*ref[0], 3), p50=med,
                       residual_ms=round(difference(None), 3), residual_pct=round(100*difference(None)/med, 3),
                       omit_min_ms=round(min(residuals), 3), omit_max_ms=round(max(residuals), 3),
                       base_p95=ref[1], transferred_p95=round(scale*ref[1], 3), p95=tail, p99=p99)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ledger', type=Path)
    rows = list(compare(parser.parse_args().ledger))
    writer = csv.DictWriter(sys.stdout, fieldnames=rows[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
