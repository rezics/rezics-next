"""Reconcile a complete four-arm offer, preserving failures of the original point estimate."""
import csv
import sys
from collections import Counter

from forum_budget import rows


def deliveries():
    data = {name: rows('voting_' + name) for name in
            ('phases', 'arms', 'warm', 'effects', 'controls', 'failures', 'lag', 'windows', 'public')}
    expected = ['r1-paired-1-base', 'r1-paired-2-both', 'r1-paired-3-both', 'r1-paired-4-base']
    if [r['arm'] for r in data['arms']] != expected:
        raise ValueError('Missing or reordered reader')
    for arm in expected:
        def read(name):
            return [x for x in data[name] if x['arm'] == arm]

        def total(records, name):
            return sum(int(r[name]) for r in records)

        current, = read('arms')
        warm, = read('warm')
        phases = read('phases')
        controls = read('controls')
        failures = read('failures')
        ordinary = [r for r in read('windows') if r['label'] == 'ordinary']
        impaired = [r for r in read('windows') if r['label'] == 'impaired']
        pages, = [r for r in ordinary if r['role'] == 'page']
        if not (len(phases) == 8 and int(current['planned']) == 864 and
                total(ordinary, 'planned') == 624 and total(impaired, 'planned') == 240 and
                total(phases, 'foregroundCalls') == int(current['sql']) == total(ordinary + impaired, 'sql')
                and len(controls) == 17 and len(failures) == 16 and int(current['observed_pages']) == 96):
            raise ValueError('Incomplete reader schedule or charges')
        fresh = Counter()
        for r in read('effects'):
            if r['phase'] == 'warm':
                continue
            names = r['sequence'].split()
            count = int(r['attempts'])
            if r['explained'] != '1' or len(names)*count != int(r['sql']):
                raise ValueError('Unexplained projection work')
            for key in ('freshBaseline', 'freshContribution'):
                fresh[key] += count * names.count(key)
        observed = total(phases, 'effectSql')
        initial = total(phases, 'expectedEffectSql')
        if observed != initial + fresh.total():
            raise ValueError('Unattributed counter step')
        yield dict(arm=arm, planned=int(current['planned']), issued=int(current['issued']),
                   ordinary_timely=total(ordinary, 'timely'), impaired_timely=total(impaired, 'timely'),
                   degraded=int(current['degraded']), controls=sum(r['ok'] == 'True' for r in controls),
                   faults=total(failures, 'realized'), next_clean=total(failures, 'first_clean_restored'),
                   page_calls=int(pages['sql']), ordinary_page_count=int(pages['full']),
                   priced_pages=int(current['observed_pages']), buyers_per_page=int(warm['buyers']),
                   original_sql=int(current['sql']), issuer_cpu_ms=round(sum(float(r['issuerCpuMs']) for r in phases), 3),
                   worker_sql=total(phases, 'workerCalls'), worker_open_at_samples=total(phases, 'workerUnfinished'),
                   worker_cpu_ms=round(sum(float(r['workerCpuMs']) for r in phases), 3),
                   confirmed_private=total(phases, 'confirmedPrivate'), confirmed_public=total(read('public'), 'confirmed'),
                   lag_proven=total(read('lag'), 'proven'), committed_effects=total(phases, 'successfulEffects'),
                   original_estimate=initial, baseline_probes=fresh['freshBaseline'],
                   contribution_probes=fresh['freshContribution'], observed_sql=observed,
                   warm_sql=int(warm['warm_sql']), strict=current['strict'])


if __name__ == '__main__':
    results = list(deliveries())
    out = csv.DictWriter(sys.stdout, fieldnames=list(results[0]), lineterminator='\n')
    out.writeheader()
    out.writerows(results)
