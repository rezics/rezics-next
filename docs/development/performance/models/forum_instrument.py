"""Reduce the optional standalone F2 diagnostic. No text, identities or raw traces in output."""
from collections import Counter
import csv
import argparse
import json
from math import ceil, isfinite
from pathlib import Path


def emit(path, rows):
    if not rows:
        return
    with path.open("x") as out:
        writer = csv.DictWriter(out, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def union(rows):
    total = end = 0
    for _, _, start, stop, _ in sorted(rows, key=lambda x: x[2]):
        total += max(0, stop - max(start, end))
        end = max(end, stop)
    return total / 1000


def exact_positions(rows):
    tags = [row[1] for row in rows]
    count = Counter(tags)
    if not (count["buyer"] == 42 and count["watch"] == 2 and count["direct"] == 44
            and count["counts"] == count["choices"] == count["exposure"] == 1):
        return None
    p = [j for j,k in enumerate(tags) if k == "buyer"]
    w = [j for j,k in enumerate(tags) if k == "watch"]
    lead = tags.index("exposure")
    private = tags.index("choices")
    if not (p[20] < w[0] < lead < private < tags.index("counts") < w[1] < p[21]):
        return None
    prep, final = set(), set()
    # Only the measured singleton schedule. A changed group size needs its own attribution.
    for j in p:
        if tags[j-2:j+3] != ["clock", "begin", "buyer", "commit", "inverse"]:
            return None
        prep.update(range(j-2,j+3))
    for j,k in enumerate(tags):
        if k == "direct" and tags[j-1] != "direct" and tags[j:j+21] == ["direct"] * 21:
            if tags[j+21:j+22] != ["revisionBatch"]:
                return None
            final.update(range(j,j+21))
    if len(prep) != 210 or len(final) != 42 or len([i for i in final if i < w[0]]) != 21:
        return None
    return dict(prep=prep, acl=final, targets=prep|final,
                root_and_selection_before=set(range(0,w[0])),
                between_watch=set(range(w[0],w[1]+1)),
                after_watch=set(range(w[1]+1,len(rows))),
                choices_and_totals={private,tags.index("counts")},
                exposure_to_private=set(range(lead,private)))


def quantify(rows, positions, request_ms):
    rest = [r for i,r in enumerate(rows) if i not in positions]
    selected = [r for i,r in enumerate(rows) if i in positions]
    exclusive = union(rows) - union(rest)
    span = 0
    start = None
    for i in range(len(rows)+1):
        if i in positions:
            if start is None:
                start = i
        elif start is not None:
            span += (rows[i-1][3] - rows[start][2])/1000
            start = None
    return dict(sql=len(selected), union_ms=round(union(selected),3), exclusive_ms=round(exclusive,3),
                start_end_blocks_ms=round(span,3), free_exclusive_ms=round(request_ms-exclusive,3),
                free_blocks_ms=round(request_ms-span,3))


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("ledger", type=Path, help="f2-joint-stage.jsonl")
parser.add_argument("output", type=Path, help="New private directory")
args = parser.parse_args()
data = [json.loads(s) for s in args.ledger.read_text().splitlines()]
out = args.output
out.mkdir(mode=0o700)
releases, visits, phases, writes = [], [], [], []
valid = True
expected = [False,True,True,False,True,False,False,True]
for item in data:
    if item["kind"] == "existing-ack":
        valid &= (item["exact"] and item["ackStatus"] == (204 if item["clear"] else 200)
                  and item["hot"] == (len(writes) < 6)
                  and item["clear"] == (len(writes) % 6 >= 4)
                  and all(isfinite(item[field]) and item[field] >= 0
                          for field in ("ackMs", "confirmationMs")))
        writes.append(dict(ordinal=len(writes),hot=item["hot"],clear=item["clear"],status=item["ackStatus"],
                           confirmed=item["exact"],ack_ms=round(item["ackMs"],3),
                           after_ack_ms=round(item["confirmationMs"],3),
                           total_ms=round(item["ackMs"]+item["confirmationMs"],3)))
        continue
    if item["kind"] != "release":
        continue
    i = len(releases)
    measured, rows = item["instrument"], item["ledger"]
    usable = (i < len(expected) and item["turn"] == i and measured == expected[i] and item["recorded"]
              and item["outstanding"] == 0 and len(item["visits"]) == 5
              and bool(rows) == measured and
              all(not bad and 0 <= k < 5 and 0 <= a <= b <= ceil(item["elapsed"]*1000)
                  for k, label, a, b, bad in rows))
    ticks = [0,*item["ticks"],round(item["elapsed"]*1000)]
    for slot, visit in enumerate(item["visits"]):
        guest = slot == 4
        cost = visit["received"]
        current = [s for s in rows if s[0] == slot]
        eligible = (visit["slot"] == slot and visit["shape"] == ("guest" if guest else "member") and
                    visit["complete"] and visit["status"] == 200
                    and 0 <= visit["start"] <= cost <= item["elapsed"])
        if measured and guest:
            eligible &= bool(current) and not any(s[1] in ("buyer","direct","watch","choices") for s in current)
        if measured and not guest:
            groups = exact_positions(current) if current else None
            eligible &= bool(groups)
            if groups and item["recorded"]:
                for label, positions in groups.items():
                    phases.append(dict(turn=i, slot=slot, group=label, answer_ms=round(cost,3),
                                       **quantify(current,positions,cost)))
        usable &= eligible
        visits.append(dict(turn=i, instrument=measured, slot=slot, member=not guest, status=visit["status"],
                           source_watch_choice=visit["ordinary"], advice=visit["advice"], complete=visit["complete"],
                           eligible=eligible, ms=round(cost,3), within=visit["complete"] and cost <= 250,
                           dispatch_ms=round(visit["start"],3), bytes=visit["bytes"],
                           sql=len(current) if measured else None, covered_ms=round(union(current),3) if measured else None))
    releases.append(dict(turn=i, instrument=measured, valid=usable, elapsed_ms=round(item["elapsed"],3),
                         cpu_ms=round(item["cpuMs"],3), checked_out=item["arrivals"], peak=item["peak"],
                         waiting=item["waiting"], held_ms=round(item["held"],3),
                         largest_tick_gap_ms=round(max(y-x for x,y in zip(ticks,ticks[1:]))/1000,3),
                         sql=len(rows) if measured else None, covered_ms=round(union(rows),3) if measured else None))
    valid &= usable
emit(out/"releases.csv",releases)
emit(out/"visits.csv",visits)
emit(out/"phases.csv",phases)
emit(out/"ack.csv",writes)
if (not valid or len(releases)!=8 or len(writes)!=12 or not data or data[-1]["kind"]!="journey-complete"
    or [x["failed"] for x in data if x["kind"]=="release-summary"] != [False]):
    raise SystemExit("Hold. Failed, incomplete or changed observation. Keep all rows, do not infer a speedup.")
