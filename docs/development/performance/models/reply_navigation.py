"""Price a whole off-page parent, Back, Next and return, retaining all six original actions."""
import csv
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

from browser_visits import LINKS, recorded


def clock(record, back):
    # Restrict attribution to one signed read between activation and the matching mount.
    doc = record.get('document', {})
    data = doc.get('discussionClock') or {}
    marks = data.get('events', [])
    edge = int(back)
    moments = [m[1] for m in marks if len(m) == 2 and m[0] == edge]
    if not doc.get('sameDocument') or not moments:
        return {}
    activated = max(moments)
    reads = [q for q in data.get('reads', []) if len(q) in (7, 11) and q[2:6] == [1, edge, 1-edge, 1]
             and activated <= q[0] <= q[1] <= data['sampled']]
    if len(reads) != 1:
        return {}
    read, = reads
    start, end = read[:2]
    cost = dict(dispatch=start-activated, read=end-start)
    if len(read) == 11 and read[6] == 1 and start <= read[7] <= read[8] <= read[9] <= end:
        cost.update(fetch_first=read[8]-read[7], transfer_ms=read[9]-read[8], transfer_bytes=read[10])
    matching = [m for m in marks if end <= m[1] <= data['sampled'] and m[2:] == [1, edge, 1-edge, doc['posts']]]
    mounted = [m[1] for m in matching if m[0] == 2]
    if len(mounted) == 1:
        cost['mount'] = mounted[0]-end
        enabled = [m[1] for m in matching if m[0] == 3 and m[1] >= mounted[0]]
        if len(enabled) == 1:
            cost.update(enable=enabled[0]-mounted[0], activated_to_enabled=enabled[0]-activated)
    return cost


def visits(path):
    groups = defaultdict(dict)
    for (journey, action, device, member, visit, history, _), r in recorded(path):
        if journey == 'F2':
            groups[device, member, visit, history][action] = r
    settled, handlers = {}, defaultdict(list)
    for line in path.read_text(errors='replace').splitlines():
        tag, _, data = line.partition(' ')
        if tag == 'linked-reading-settled':
            block = json.loads(data)
            for i, item in enumerate(block['windows'], block['start']):
                if i in settled:
                    raise ValueError('Duplicated outcome')
                settled[i] = item
        elif tag == 'linked-reading-f2-handler':
            value = json.loads(data)
            handlers[value['interval']].append(value)
    if len(groups) != 16:
        raise ValueError('Changed original visit plan')
    for (device, member, visit, history), group in groups.items():
        steps = [group[name] for name in LINKS['F2']]
        present = [r for r in steps if r]
        good = [r for r in present if r['ok'] and math.isfinite(r['ms']) and r['ms'] >= 0]
        row = dict(device=device, member=int(member), visit=visit, history=history, scheduled=len(steps),
                   observed=len(present), correct=len(good))
        suffix = steps[2:]
        issued = [r for r in suffix if r]
        responses = [settled.get(r['interval']) for r in issued]
        if issued and all(responses):
            for field in ('calls', 'open', 'failed', 'lateResponses', 'lateFailures'):
                row[field] = sum(r[field] for r in responses)
        measured = [entry for r in issued for entry in handlers[r['interval']]]
        def agrees(r):
            # The browser counts title, locator and reading page separately.
            visits = handlers[r['interval']]
            return all(sum(h['kind'] == kind for h in visits) == r[field] for kind, field in
                       [('title', 'threadReads'), ('page', 'readingPages'), ('location', 'locations')])

        if measured and all(agrees(r) for r in issued):
            for signed, name in ((0, 'guest'), (1, 'member')):
                pages = [h for h in measured if h['kind'] == 'page' and h['member'] == signed]
                row[name + '_pages'] = len(pages)
                if all(isinstance(r['elapsed'], (int, float)) and r['elapsed'] >= 0 for r in pages):
                    row[name + '_page_handler'] = sum(r['elapsed'] for r in pages)
        for r, key in zip(suffix[2:], ('next', 'back')):
            if not r or not r['ok'] or not member:
                continue
            row.update({key+'_'+k: n for k, n in clock(r, key == 'back').items()})
            if not agrees(r):
                continue
            calls = [h for h in handlers[r['interval']] if h['member'] and h['kind'] != 'other']
            shape = [h['kind'] for h in calls]
            if key == 'next' and shape == ['location', 'page', 'title', 'page']:
                # A prior return may still need a signed page before the new cursor can be used.
                row['prior_page_handler'] = calls[1]['elapsed']
                calls, shape = calls[2:], shape[2:]
            if shape == [('title' if key == 'next' else 'location'), 'page'] and all(h['status'] == 200 for h in calls):
                row[key + '_handler'] = calls[1]['elapsed']
        if len(good) == len(steps):
            parent, first, forward, back = suffix
            row.update(all_ms=sum(r['ms'] for r in steps), suffix_ms=sum(r['ms'] for r in suffix),
                       parent_ms=parent['ms'], first_return_ms=first['ms'],
                       next_back_ms=forward['ms']+back['ms'], back_ms=back['ms'])
            if all(type((r.get('document') or {}).get('sameDocument')) is bool for r in suffix):
                row['new_documents'] = sum(not r['document']['sameDocument'] for r in suffix)
            wait = forward.get('memberWaitBeforeNext')
            if member and isinstance(wait, (int, float)) and 0 <= wait <= forward['ms']:
                prior = parent['ms']+first['ms']+wait
                row.update(before_next=wait, parent_ready=prior,
                           two_signed_returns=2*back['ms'], potential_ms=prior-2*back['ms'])
            if member and 'next_read' in row and 'back_read' in row:
                row['both_reads_free_ms'] = row['next_back_ms']-row['next_read']-row['back_read']
        yield {k: round(v, 3) if isinstance(v, float) else v for k, v in row.items()}


if __name__ == '__main__':
    result = list(visits(Path(sys.argv[1])))
    columns = list(dict.fromkeys(k for r in result for k in r))
    output = csv.DictWriter(sys.stdout, fieldnames=columns, lineterminator='\n')
    output.writeheader()
    output.writerows(result)
