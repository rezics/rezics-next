"""Separate a mounted reply from the signed/guest viewport at the same milestone."""
import csv
from math import ceil, isfinite
from pathlib import Path
import sys

from browser_visits import LINKS, recorded


def addresses(path):
    for (journey, step, device, member, visit, history, _), r in recorded(path):
        if journey != 'F2' or step == 'next-window':
            continue
        doc = (r or {}).get('document') or {}
        address = (doc.get('discussionClock') or {}).get('destination') or {}
        top = address.get('top')
        timed = r is not None and r['ok'] and isfinite(r['ms']) and r['ms'] >= 0
        fields = ('located', 'visible', 'focused', 'enabled')
        measured = type(top) is int and all(type(address.get(k)) is bool for k in fields)
        visible = timed and measured and address['located'] and address['visible']
        yield dict(device=device, member=int(member), visit=visit, history=history, step=step,
                   issued=int(r is not None), text=int(timed), observed=int(measured),
                   top=top if measured else None, ms=round(r['ms'], 3) if timed else None,
                   same_document=doc.get('sameDocument'),
                   **{k:int(address[k]) if measured else None for k in fields},
                   exact_visible=int(visible), exact_focused=int(visible and address['focused']),
                   actionable=int(visible and address['enabled']) if member else None)


def totals(rows):
    # A viewport sample is taken immediately after the existing text or control
    # check. It cannot tell us when an offscreen target might subsequently settle.
    for action in LINKS['F2']:
        if action == 'next-window':
            continue
        for signed in (0, 1):
            group = [r for r in rows if r['member'] == signed and r['step'] == action]
            if len(group) != 8 or len({(r['device'], r['visit'], r['history']) for r in group}) != 8:
                raise ValueError('Changed reply history schedule')
            times = sorted(r['ms'] for r in group if r['text'])
            seen = sorted(r['ms'] for r in group if r['exact_visible'])
            yield dict(step=action, member=signed, planned=len(group),
                       **{k:sum(r[k] or 0 for r in group) for k in
                          ('issued','text','observed','located','visible','focused','exact_visible','exact_focused')},
                       actionable=sum(r['actionable'] for r in group) if signed else None,
                       **{f'{label}_p{pct}': values[rank-1] if len(values) >= rank else None
                          for label, values in (('text', times), ('exact_visible', seen))
                          for pct in (50, 95, 99) for rank in [ceil(len(group)*pct/100)]})


if __name__ == '__main__':
    rows = list(addresses(Path(sys.argv[1])))
    summary = list(totals(rows))
    output = summary if '--summary' in sys.argv[2:] else rows
    csv_out = csv.DictWriter(sys.stdout, fieldnames=list(output[0]), lineterminator='\n')
    csv_out.writeheader()
    csv_out.writerows(output)
