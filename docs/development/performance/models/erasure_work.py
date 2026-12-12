"""Author erasure on fixed pages. Count every command separately from its workflow checkpoint."""
import argparse
import csv
import hashlib
import json
from math import ceil
from pathlib import Path
import sys

PAGE = 100
BLOCK = 32
ORDER = ("individual", "grouped", "grouped", "individual")
BUDGET = 64


def price(revisions):
    """Each post lists the owned media to purge on each ordered revision. No failures or retries."""
    pages = ceil(len(revisions) / PAGE)
    extra = int(bool(revisions) and len(revisions) % PAGE == 0)
    commands = purges = groups = 0
    for start in range(0, len(revisions), PAGE):
        batch = 0
        for post in revisions[start:start+PAGE]:
            for offset in range(0, len(post)+1, PAGE):
                # A full revision page needs a subsequent seek, even at the exact end.
                batch += 1
                commands += 1
                if batch == BLOCK:
                    groups += 1
                    batch = 0
                for media in post[offset:offset+PAGE]:
                    if not 0 <= media <= 32:
                        raise ValueError("Invalid owned media count")
                    commands += 1
                    purges += media
                    batch += 1
                    if media or batch == BLOCK:
                        groups += 1
                        batch = 0
        groups += int(batch != 0)
    fixed = 2 + 4 * pages + extra
    return dict(posts=len(revisions), revisions=sum(map(len, revisions)), pages=pages,
                cleanup_receipts=commands, purge_steps=purges, blocks=groups, progress_events=pages+1,
                extra_status_reads=commands-groups, individual=fixed+commands+purges,
                grouped=fixed+int(pages > 0)+groups+purges)


def cases():
    for n in (0, 1, 29, 30, 31, 100, 532, 533):
        yield dict(case=f"single-{n}", **price([[0]]*n))
    yield dict(case="two-media-heavy", **price([[32], [32]]))
    for i in (0, 3, 31, 99, 100):
        first = [0]*101
        first[i] = 1
        yield dict(case=f"recovery-media-{i+1}", **price([first] + [[0]*3]*204))


def evidence(directory):
    f = directory / "c3-erasure.jsonl"
    raw = f.read_bytes() if f.exists() else b""
    rows = [json.loads(line) for line in raw.splitlines()]
    if rows and rows[0] != dict(tag="plan", posts=31, history=1, arms=list(ORDER), budget=BUDGET):
        raise ValueError("Changed author workload")
    if any(r.get("index") not in range(4) for r in rows if r["tag"] not in ("plan", "terminal")):
        raise ValueError("Unexpected execution")
    expected = price([[0]]*31)
    complete = 0
    tags = ("start", "opened", "ready", "accepted", "serving", "bound", "done", "charged", "verified", "closed")
    results = []
    for index, arm in enumerate(ORDER):
        run = [r for r in rows if r.get("index") == index]
        parts = {r["tag"]: r for r in run}
        if (any(r["arm"] != arm for r in run) or len(parts) != len(run)
                or any(a["ms"] > b["ms"] for a, b in zip(run, run[1:]))):
            raise ValueError("Invalid clock or arm sequence")
        def span(start, end):
            if start in parts and end in parts:
                return round(parts[end]["ms"] - parts[start]["ms"], 3)
        cost = parts.get("charged", {})
        failure = parts.get("failed", {})
        matches = (cost.get("outputs") == expected[arm] and cost.get("keys") == 1
                   and cost.get("history") == expected["progress_events"]
                   and cost.get("cleanup") == expected["cleanup_receipts"])
        passed = list(parts) == list(tags) and parts["closed"]["ok"] and matches
        complete += int(passed)
        results.append(dict(index=index+1, arm=arm, started=int(bool(run)), submitted=int("accepted" in parts),
                            terminal=int("done" in parts), verified=int("verified" in parts), passed=int(passed),
                            failed_stage=failure.get("stage"), fault=failure.get("fault"),
                            status=failure.get("status") if failure.get("fault") in ("post", "revision", "setup")
                            or failure.get("stage") in ("populate", "submit") else None,
                            predicted=expected[arm], outputs=cost.get("outputs"), bytes=cost.get("bytes"),
                            history=cost.get("history"), keys=cost.get("keys"), cleanup=cost.get("cleanup"),
                            submit_ms=span("ready","accepted"), launch_ms=span("accepted","serving"),
                            bound_to_done_ms=span("bound","done"), request_to_done_ms=span("ready","done"),
                            fixture_ms=span("start","closed"), sha256=hashlib.sha256(raw).hexdigest() if raw else None))
    if rows and rows[-1]["tag"] == "terminal" and rows[-1]["clean"] != complete:
        raise ValueError("Terminal count mismatch")
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifacts", type=Path)
    opts = parser.parse_args()
    results = evidence(opts.artifacts) if opts.artifacts else list(cases())
    w = csv.DictWriter(sys.stdout, list(results[0]), lineterminator="\n")
    w.writeheader()
    w.writerows(results)


if __name__ == "__main__":
    main()
