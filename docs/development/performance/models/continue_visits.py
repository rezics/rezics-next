"""Price a saved paragraph on two devices and the subsequent desktop Contents visit."""
import csv
import json
import math
import sys
from pathlib import Path

from browser_visits import CONTINUE, STEPS, recorded

PLAN = {'offers': 2, 'additionalDesktopContents': 1}
VISITS = ('phone', 'desktop', 'contents')
KERNEL = ('all', 'fixture', 'outstanding', 'rejected', 'writes', 'wrongActor', 'catalogue', 'titles',
          'metadata', 'exactBody', 'otherBody', 'previous', 'next', 'positions', 'ownerPositions',
          'openingHead', 'closingHead', 'children', 'unknownOwner', 'wrongBinding', 'entry',
          'guardRequests', 'guardedBody', 'closingAfterGuard', 'positionAfterGuard')
BROWSER = ('submitted', 'admissions', 'bodies', 'positions', 'finished', 'failed', 'rejected',
           'scriptLoads', 'navigation', 'errors')


def numeric(value):
    if value is not None and (type(value) not in (int, float) or not math.isfinite(value) or value < 0):
        raise ValueError('Invalid interval or work counter')
    return round(value, 3) if isinstance(value, float) else value


def visits(path):
    offers, planned, passed = {}, 0, 0
    for line in path.read_text(errors='replace').splitlines():
        if line.startswith('(pass) member saves a mid-chapter block and Library Continue restores that block'):
            passed += 1
        name, _, payload = line.partition(' ')
        if name not in ('j4-plan', 'j4-return', 'j4-follow'):
            continue
        item = json.loads(payload)
        if name == 'j4-plan':
            if item != PLAN:
                raise ValueError('Changed initial schedule')
            planned += 1
            continue
        visit = 'contents' if name == 'j4-follow' else 'phone' if item['phone'] else 'desktop'
        if visit in offers:
            raise ValueError('Multiple observations for one original')
        offers[visit] = item
    if planned != 1 or passed > 1:
        raise ValueError('Expected one independent host run')
    steps = {(device, action): r['ms'] for (journey, action, device, *_), r in recorded(path)
             if r and journey in ('reader', 'resume')}
    for visit in VISITS:
        item = offers.get(visit, {})
        follow = visit == 'contents'
        body = item.get('kernel') or {}
        browser = item.get('browser') or {}
        phases = item.get('phases') or {}
        row = dict(visit=visit, passed=passed, observed=int(bool(item)),
                   completed=int(all(item.get(k) is True for k in
                                     ('closed', 'flushed', 'followed' if follow else 'restored',
                                      'confirmed' if follow else 'witnessed'))))
        for key, action in zip(('link_ms', 'paragraph_ms', 'heading_ms', 'alignment_ms'), CONTINUE, strict=True):
            row[key] = numeric(steps.get((visit, action)))
        if visit == 'phone':
            for key, action in zip(('save_ms', 'readback_ms'), STEPS[-2:], strict=True):
                row[key] = numeric(steps.get((visit, action)))
        for key in ('followMs', 'preparationMs', 'verificationMs', 'throughFollowAndCloseMs', 'drainMs',
                    'openAtVisible', 'openBeforeClose', 'outstanding', 'outsideFinished', 'outsideRejected',
                    'outsideFailed'):
            row[key] = numeric(item.get(key))
        for key in ('refreshes', 'refreshMs', 'headingFrameMs', 'alignedFrameMs', 'resources'):
            row[key] = numeric(phases.get(key))
        for key in ('entries', 'bodies', 'positions'):
            block = phases.get(key) or {}
            intervals = block.get('intervals', [])
            if block.get('count') == 1 and len(intervals) == 1:
                start, end = intervals[0]
                row[key + '_start_ms'], row[key + '_end_ms'] = numeric(start), numeric(end)
                if end is not None:
                    row[key + '_ms'] = numeric(end - start)
        for prefix, source, fields in (('web_', browser, BROWSER), ('kernel_', body, KERNEL)):
            row.update({prefix + k: numeric(source.get(k)) for k in fields})
        yield row


if __name__ == '__main__':
    rows = list(visits(Path(sys.argv[1])))
    output = csv.DictWriter(sys.stdout, fieldnames=list(dict.fromkeys(k for r in rows for k in r)),
                            lineterminator='\n')
    output.writeheader()
    output.writerows(rows)
