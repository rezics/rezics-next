"""Static reduction of the recorded 20 s original mixed offers. Never requests a service."""
from pathlib import Path
import argparse
import csv
import sys
import json
import re

ARMS = (("factor-record", "candidate"), ("summary-abba", "control"),
        ("summary-abba", "control2"), ("mix", "candidate"))
ALNUM = re.compile("[0-9a-zA-Z]{1,128}")
HAN = re.compile("[\u4E00-\u9FFF]+")


def b36(index):
    out = ""
    while index:
        index, digit = divmod(index, 36)
        out = "0123456789abcdefghijklmnopqrstuvwxyz"[digit] + out
    return out or "0"


def prices(control, batch, arm):
    folder = control / (batch + "-32c29d0") / "artifacts" / arm

    def read(file):
        return json.loads((folder / (file + ".json")).read_bytes())

    report, work, case = map(read, ("report", "request-work", "frozen-book-case"))
    native, opened, summary = map(read, ("native-create-births", "stock-at-drain", "summary"))
    start = report["windowStartMs"]
    end = start + 1000 * report["durationSeconds"]
    rows = [r for r in work["requests"] if start <= r["at"] < end and r["route"] == "search"]
    claims, retains = [[str(i) for i, sql in enumerate(work["summaries"]) if label in sql]
                       for label in ("open_ranked_book_pit_claim", "retain_serving_filter_pits")]

    def charge(r, ids, column=0):
        return sum(r["sql"].get(i, [0, 0])[column] for i in ids)

    h = [r for r in rows if charge(r, claims)]
    dropped = [r for r in h if not charge(r, retains)]
    via_retain = [r for r in h if charge(r, retains) and r["status"] != 200]
    retry = [r for r in h if charge(r, claims) > 1]
    births = native["births"]
    scored = report["bookJourney"]
    ops = report["operations"]
    # Current book-journey cycle, starting at zero. Include no setup, probe or replay.
    if report["durationSeconds"] != 20 or report["planned"] != 20_000 or report["dispatched"] != 20_000:
        raise ValueError("Different mix or partial dispatch")
    cycles = report["planned"] // 20
    names = ["q" + report["runIncarnation"] + "w" + b36(20 * i + j)
             for i in range(cycles) for j in (6, 16)]
    queries = case["cases"]
    scope = [queries[i % len(queries)] for i in range(3 * cycles)]
    first = scored["searchSteps"]["first"]["valid"]
    # Every selected report has one discovery probe success and no missed visibility
    # after ACK. The non-Discovery family cannot open the named Book rank.
    probe = report["indexVisibility"]
    span = probe["families"]["discovery"]["observedLatencyMs"]["max"]
    if first["passes"] + first["fails"] != len(scope) or not claims or not retains:
        raise ValueError("Search schedule or claim instrumentation changed")
    max_ascii_claims = 1 + int(span // probe["pollIntervalMs"])
    successful = [r for r in h if r["status"] == 200]
    return dict(arm=batch + "/" + arm, allIssued=report["dispatched"],
                searches=first["passes"] + first["fails"], hanOffers=sum(
                    bool(HAN.fullmatch(q["text"])) for q in scope),
                plannedNames=len(names), asciiNames=sum(bool(ALNUM.fullmatch(n)) for n in names),
                shortestName=min(map(len, names)), longestName=max(map(len, names)),
                durable=len(births), durableAscii=sum(bool(ALNUM.fullmatch(
                    "q" + report["runIncarnation"] + "w" + b36(b["ordinal"]))) for b in births),
                timelyBirths=native["durableAckCount"], copy0=summary["documents"][0],
                copy1=summary["documents"][1], exactFirst=first["passes"],
                firstUnderBudget=scored["firstPageHttpArrivalBudget"]["withinBudget"],
                exactSecond=scored["searchSteps"]["second"]["valid"]["passes"],
                exactLinked=ops["search"]["successful"], timelyLinked=ops["search"]["successfulInWindow"],
                overloaded=ops["search"]["unavailable"]["overloaded"],
                storedExecutions=sum(o["retainedOpens"] for o in opened),
                storedRosterSeats=sum(o["membersBeforeOpen"] * o["retainedOpens"] for o in opened),
                searchHttp=len(rows), leaderStarts=len(h), maxProbeStarts=max_ascii_claims,
                minHanLeaders=max(0,len(h)-max_ascii_claims),
                won200=len(successful), minHanWon200=max(0,len(successful)-1),
                retries=len(retry), retry200=sum(r["status"] == 200 for r in retry),
                missedRetain=len(dropped), twiceNoRetain=sum(charge(r,claims)==2 for r in dropped),
                failedAfterRetainSQL=len(via_retain),
                claimCalls=sum(charge(r, claims) for r in h),
                retainCalls=sum(charge(r, retains) for r in h),
                claimMs=round(sum(charge(r, claims, 1) for r in h),2),
                retainMs=round(sum(charge(r, retains, 1) for r in h),2),
                retryClaimMs=round(sum(charge(r, claims, 1) for r in retry),2),
                noRetainNormalMs=round(sum(p[4] for r in dropped for p in r["permits"] if p[0]=="normal"),2),
                failedLeaderNormalMs=round(sum(p[4] for r in dropped+via_retain for p in r["permits"] if p[0]=="normal"),2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("control", type=Path, help="parent of the frozen offer archives")
    args = parser.parse_args()
    result = [prices(args.control, *pair) for pair in ARMS]
    csv_out = csv.DictWriter(sys.stdout, fieldnames=result[0].keys(), lineterminator="\n")
    csv_out.writeheader()
    csv_out.writerows(result)
