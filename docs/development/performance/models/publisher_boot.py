"""Track first observations since publisher boot without treating sampled delays as exact events."""
import csv
import json
import sys
from datetime import datetime
from pathlib import Path

MARK = "Book topology {"
STAGES = ("population", "discovery", "enrollment", "engine", "reconciled", "adopted",
          "repair_complete", "ack", "restart", "held")


def count(value):
    return int(value) if str(value).isdigit() and len(str(value)) <= 8 else 0


def records(path):
    boot = 0
    active = None
    partial = 0
    decode = json.JSONDecoder()
    with path.open(encoding="utf-8", errors="replace") as source:
        for line in source:
            if not line.startswith(MARK):
                continue
            try:
                event = decode.raw_decode("{" + line.split(MARK, 1)[1])[0]
                stamp = datetime.fromisoformat(event["utc"])
                stage = event["name"]
            except (ValueError, KeyError, TypeError):
                partial += 1
                continue
            if stage == "publisher booted":
                if active is not None:
                    yield boot, active
                boot += 1
                active = []
                start = stamp
            elif active is not None and stage in (
                "seed publication observed", "both owners cover the seed",
                "Subject activation proof", "native Book readiness before reference", "Subject activation follow-up",
            ):
                active.append((round((stamp - start).total_seconds(), 3), stage, event))
    if partial:
        raise ValueError("Dropped topology records")
    if active is not None:
        yield boot, active


def summarize(rows):
    seen = {}
    last = None
    active_rows = retained = None
    both = ready = None
    proofs = {}
    samples = ambiguous = changed_clock = 0
    receipts = writers = passes = prefix = trace_samples = nonstock = 0
    revisions = duration = saves = 0
    previous = None
    prior = 0
    for t, stage, e in rows:
        changed_clock |= int(t < prior)
        prior = t
        if stage == "both owners cover the seed" and both is None:
            both = t
        if stage == "Subject activation proof":
            proof = e.get("publication", [])
            active_rows = len(proof)
            retained = None
            if len(proof) == 1:
                retained = int(proof[0].get("retained_engine_cut") is True
                               and proof[0].get("fenced_pass") is True)
        if stage == "Subject activation follow-up":
            moment = e["moment"]
            if moment not in ("native", "reference", "drain") or moment in proofs:
                raise ValueError("Unrecognized or duplicate activation reading")
            items = e["rows"]
            proof = items[0] if len(items) == 1 else {}
            proofs[moment] = dict(s=t, rows=len(items), active=int(proof.get("phase") == "active"),
                                  fenced=int(proof.get("fenced_pass") is True), retained=int(proof.get("retained") is True),
                                  released=int(proof.get("released") is True),
                                  completed=int(proof.get("complete") is True), ack=proof.get("ack_after"),
                                  read_ms=e["elapsed"])
        if stage == "native Book readiness before reference" and ready is None:
            if e.get("readiness", {}).get("status") == "ready":
                ready = t
        if stage != "seed publication observed":
            continue
        samples += 1
        trace_samples += int(bool(e.get("traces")))
        discovery = e.get("rows", [])
        subjects, cuts = e.get("subjects", []), e.get("sourceCuts", [])
        if len(subjects) > 1 or len(cuts) > 1 or len(discovery) > 1:
            ambiguous += 1
            previous = None
            continue
        subject = subjects[0] if subjects else {}
        cut = cuts[0] if cuts else {}
        repairs = e.get("repairWriters", [])
        writers = max(writers, sum(count(item.get("writers")) for item in repairs))
        receipts = max(receipts, sum(count(item.get("receipts")) for item in repairs))
        prefix = max(prefix, min(93, count(subject.get("raw_subject_prefix"))))
        nonstock += int(bool(subject) and (subject.get("ack_protocol"), subject.get("subscription_protocol")) != (0, 0))
        p, phase = count(subject.get("pass")), subject.get("phase")
        unfenced = subject.get("fenced_pass") is False
        passes = max(passes, p)
        revision = count(subject.get("revision"))
        revisions = max(revisions, revision)
        scanning = phase == "subject" and p > 0 and unfenced
        if scanning and previous and previous[0] == p and revision >= previous[1] and t > last:
            saves += revision - previous[1]
            duration += t - last
        previous = (p, revision) if scanning else None
        flags = (
            bool(discovery and discovery[0].get("complete") == discovery[0].get("homes") == 20480),
            e.get("physicalDiscovery") is True and e.get("discoveryRows") is True,
            cut.get("coverage_after") == cut.get("receiver_after") == 4096 and cut.get("coverage_sealed") is True,
            phase == "engine",
            phase == "reconciled",
            cut.get("state") == "adopted" and cut.get("bound") is True,
            cut.get("complete") is True,
            cut.get("ack_after") == 4096,
            p >= 2 and unfenced,
            subject.get("fenced_pass") is True,
        )
        for key, yes in zip(STAGES, flags, strict=True):
            if yes:
                seen.setdefault(key, (last, t))
        last = t
    out = dict(samples=samples, ambiguous_samples=ambiguous, reversed_clock=changed_clock,
               nonstock_samples=nonstock, trace_samples=trace_samples, last_sample_s=last,
               prefix_cap93=prefix, max_pass_seen=passes, max_revision_seen=revisions,
               max_repair_writers=writers, max_receipts=receipts,
               sampled_scan_revisions=saves, sampled_scan_s=round(duration, 3))
    for key in STAGES:
        out[key + "_prior_s"], out[key + "_first_s"] = seen.get(key, (None, None))
    out.update(both_fresh_s=both, active_rows_at_read=active_rows, retained_at_read=retained,
               native_book_ready_s=ready, ready_unobserved=int(ready is None))
    for moment in ("native", "reference", "drain"):
        for key in ("s", "rows", "active", "fenced", "retained", "released", "completed", "ack", "read_ms"):
            out[moment + "_" + key] = proofs.get(moment, {}).get(key)
    return out


def main(args):
    writer = None
    for i, arg in enumerate(args, 1):
        src = Path(arg)
        try:
            for boot, entries in records(src / "run.log" if src.is_dir() else src):
                record = dict(log_no=i, boot_no=boot, **summarize(entries))
                if writer is None:
                    writer = csv.DictWriter(sys.stdout, fieldnames=record)
                    writer.writeheader()
                writer.writerow(record)
        except (OSError, TypeError, ValueError, AttributeError):
            raise SystemExit(f"Unreadable log or changed topology schema in input {i}") from None
    if writer is None:
        raise SystemExit("Pass one or more run logs or folders with a publisher boot")


if __name__ == "__main__":
    main(sys.argv[1:])
