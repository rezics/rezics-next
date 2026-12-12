"""Forecast a held-out A visit phase from earlier balanced releases and single-lane charges."""
import argparse
import csv
import sys
from pathlib import Path
from statistics import mean

from shared_demand import CURRENT, MIXES, RELEASES, SOLO, load, summary

HERE = Path(__file__).resolve().parent


def arms(path):
    bundles = {}
    with path.open() as source:
        for row in csv.DictReader(source):
            arm, phase = row['arm'], row['phase']
            phases = bundles.setdefault(arm, {})
            if phase in phases:
                raise ValueError('Duplicated phase')
            expected = 51 if phase in RELEASES else 12 * len(MIXES.get(phase, (phase,)))
            def count(k):
                return int(row[k])

            if (count('offered') != expected or count('unknown') or count('residual_sql')
                    or count('sql') != count('ended') or count('sql') <= 0
                    or sum(count(k) for k in ('unissued', 'unfinished', 'failed', 'correct')) != expected
                    or count('correct') != count('timely') + count('late')):
                raise ValueError(f'Unreconciled phase {arm} {phase}')
            phases[phase] = row
    if len(bundles) != 4:
        raise ValueError('Missing arm')
    for phases in bundles.values():
        if (set(phases) != {*SOLO, *MIXES, *RELEASES} or
                len({(r['variant'], r['direction']) for r in phases.values()}) != 1):
            raise ValueError('Unmatched comparison')
        if any(phases[lane]['correct'] != '12' for lane in SOLO):
            raise ValueError('Missing solo calibration')
    return bundles


def category(phase):
    if phase in RELEASES:
        return 'release'
    return 'pair' if len(MIXES[phase]) == 2 else 'mix'


def predict(path):
    old = summary(load())
    fixed = old['profiles'][CURRENT]['sql_per_visit']
    # The earlier A offer varied correction offset only during release. Freeze a
    # single CPU price per concurrency class before consulting the later offer.
    prior = arms(HERE / 'onset_costs.csv')
    price, repeat = {}, {}
    for kind in ('pair', 'mix', 'release'):
        group = [r for a in prior.values() for p, r in a.items() if p not in SOLO and category(p) == kind]
        repeat[kind] = mean(float(r['visit_cpu_ms']) for r in group)
        price[kind] = sum(float(r['visit_cpu_ms']) for r in group) / sum(int(r['sql']) for r in group)
    for arm, data in arms(path).items():
        for phase in (*MIXES, *RELEASES):
            row = data[phase]
            kind = category(phase)
            lanes = MIXES.get(phase, SOLO)
            tax = old['release_bundle_sql'] if kind == 'release' else 0
            old_sql = sum(12*fixed[k] for k in lanes) + tax
            predicted = sum(int(data[k]['sql']) for k in lanes) + tax
            actual = int(row['sql'])
            cpu = float(row['visit_cpu_ms'])
            solo = sum(float(data[k]['visit_cpu_ms']) for k in lanes) if not tax else None
            same_mix = price[kind] * predicted

            def residual(estimate, observed):
                return round(100*(observed-estimate)/observed, 4) if estimate is not None else None

            yield dict(arm=arm, variant=row['variant'], direction=row['direction'], phase=phase, kind=kind,
                       offered=row['offered'], correct=row['correct'], timely=row['timely'],
                       unissued=row['unissued'], retries=row['retries'], old_sql=round(old_sql, 3),
                       local_sql=round(predicted, 3), sql=actual, old_error_pct=residual(old_sql, actual),
                       local_error_pct=residual(predicted, actual), solo_cpu_ms=round(solo, 3) if solo else None,
                       cpu_per_call=round(price[kind], 6), mixed_cpu_ms=round(same_mix, 3), cpu_ms=cpu,
                       solo_cpu_error_pct=residual(solo, cpu), mixed_cpu_error_pct=residual(same_mix, cpu),
                       repeat_cpu_ms=round(repeat[kind], 3), repeat_cpu_error_pct=residual(repeat[kind], cpu),
                       p50=row['p50_ms'], p95=row['p95_ms'], p99=row['p99_ms'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('costs', type=Path, nargs='?', default=HERE / 'compile_costs.csv')
    rows = list(predict(parser.parse_args().costs))
    writer = csv.DictWriter(sys.stdout, fieldnames=rows[0], lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
