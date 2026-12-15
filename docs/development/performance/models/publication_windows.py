"""Price per-member waits and one elapsed measurement per physical group.

The diagnostic workers record stage completions in adjacent intervals. A home
can wait for a sibling, perform transport and change grants inside one interval.
Never add these timers to integrated grant time or infer durable success here.
"""
import csv
import math
import sys
from collections import Counter, defaultdict
from pathlib import Path

from publication_work import snapshots
from split_workers import allocation
from window_service import read, score


COMMON = 'sourceDwell sourceResume sourceWork sourceReturn busyDwell idleDwell send'.split()
SUBJECT = COMMON + 'acquireDwell acquireRead launchDwell launchRead verifyDwell verifyRead'.split()
DISCOVERY = COMMON + ('preflight leaderResume beforeBulk afterBulk handoff refreshDwell '
                      'refresh readback firstResume settlement return').split()
STAGES = {'source/cohort', *('subject/' + k for k in SUBJECT), *('discovery/' + k for k in DISCOVERY)}
LIMIT = {'source/cohort': 4, 'subject/send': 32, 'discovery/send': 8}


def validate(stage, row):
    if (stage not in STAGES or set(row) != {'calls', 'members', 'failed', 'ms', 'single', 'max'}
            or any(type(row[k]) is not int for k in ('calls', 'members', 'failed'))
            or any(type(v) not in (float, int) or not math.isfinite(v) or v < 0 for v in row.values())):
        raise ValueError('Missing or invalid timing observations')
    calls, members, peak = row['calls'], row['members'], row['max']
    if (not 0 < calls <= members or members < row['failed']
            or stage in LIMIT and members > LIMIT[stage] * calls
            or not peak <= row['single'] + 1e-6 <= row['ms'] + 2e-6
            or row['single'] > calls * peak + 1e-5
            or row['ms'] > row['single'] + (members - calls) * peak + 1e-5):
        raise ValueError('Impossible group or duration')


def completions(points, start, end, arm, gap):
    left, right = [min(range(len(points)), key=lambda j: abs(points[j]['time'] - t)) for t in (start, end)]
    errors = points[left]['time'] - start, points[right]['time'] - end
    if left >= right or max(map(abs, errors)) > 2100:
        raise ValueError('Unobserved timing boundary')
    counters = defaultdict(Counter)
    for point in points[left+1:right+1]:
        if 'windows' not in point:
            raise ValueError('No publication window observations')
        for stage, row in point['windows'].items():
            validate(stage, row)
            if stage == 'subject/send' and (point.get('arm', arm) != arm or point.get('gap', 0) != gap):
                raise ValueError('Sender under a different schedule')
            counters[stage].update(row)
    return errors, counters


def prices(name, root):
    workers = {k: snapshots(root / (k + '.ndjson')) for k in ('publisher', 'relation')}
    arms = sorted((*score(name, p.parent), p.parent) for p in root.glob('book-*/proof.json'))
    for i, (start, arm, path) in enumerate(arms):
        trial = read(path / 'release.json')
        _, split = allocation(arm, trial['mode'], placement=True)
        gap = trial.get('gap', 0)
        n = arm['births']
        if not n or trial['index'] != i or not (arm['stable'] and arm['drained']) or gap not in (0, 24, 48, 72):
            raise ValueError('Unverified creation or publication arm')
        end = read(path / 'samples.json')[-1]['time']
        groups = {k: completions(points, start, end, i, gap) for k, points in workers.items()}
        for lane, sender in [('subject', 'relation' if split else 'publisher'), ('discovery', 'publisher')]:
            if any(bool(stages.get(lane + '/send')) != (role == sender)
                   for role, (_, stages) in groups.items()):
                raise ValueError('Missing or misplaced physical sender')
            (a, b), rows = groups[sender]
            send = rows[lane + '/send']

            def cost(names, key='ms'):
                return round(sum(rows[lane + '/' + stage][key] for stage in names.split()) / n, 4)

            subject = lane == 'subject'
            yield dict(series=name, arm=i, mode=trial['mode'], gap=gap, lane=lane, worker=sender, births=n,
                       start_error=a, end_error=b, sends=send['calls'], members=send['members'],
                       failed_members=send['failed'], width=round(send['members'] / send['calls'], 4),
                       source=cost('sourceDwell sourceResume sourceWork sourceReturn'),
                       opening=cost('acquireDwell acquireRead' if subject else 'preflight'),
                       launch=cost('launchDwell launchRead' if subject else 'leaderResume beforeBulk'),
                       dwell=cost('idleDwell busyDwell'), sending=cost('send'), group_sending=cost('send', 'single'),
                       handoff=cost('afterBulk handoff'), checking_wait=cost('verifyDwell' if subject else 'refreshDwell'),
                       checking=cost('verifyRead' if subject else 'refresh readback'),
                       settling=cost('firstResume settlement return'))


if __name__ == '__main__':
    writer = None
    for arg in sys.argv[1:]:
        label, directory = arg.split('=', 1)
        for result in prices(label, Path(directory)):
            if writer is None:
                writer = csv.DictWriter(sys.stdout, result.keys(), lineterminator='\n')
                writer.writeheader()
            writer.writerow(result)
    if writer is None:
        raise ValueError('Missing window data')
