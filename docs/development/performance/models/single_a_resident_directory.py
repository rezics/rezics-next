"""Model a positive-only directory placed before a speculative Detail payload read."""
import argparse
from bisect import bisect_left
import json
from pathlib import Path
import sys
from uuid import UUID

sys.path.insert(0, str(Path(__file__).resolve().parent))
from single_a_capacity import Prices, TITLES
from single_a_resident_detail import Resident


class PositiveDirectory(Resident):
    """A negative dispatcher goes to the complete stock owner and reveals no answer."""
    def __init__(self, prices, edit_every, lookup_us=50, keep_failed_page=False):
        super().__init__(prices, edit_every)
        self.lookup_us = lookup_us
        self.loaded = set()
        self.keep_failed_page = keep_failed_page
        self.keys = sorted(UUID(TITLES[i][0]).bytes for i in self.selected)
        assert len(self.keys) == 63

    def enrolled(self, subject, language, public):
        if not public or language != "zh-Hant,en":
            return False
        key = UUID(subject).bytes
        index = bisect_left(self.keys, key)
        return index < len(self.keys) and self.keys[index] == key

    def io(self, owner, op, reads=0, writes=0, wal=0, flush=0):
        if owner == "Detail" and op == "selected-pages-primary":
            _, ordinal, db = self.actor
            if db not in self.loaded:
                # The directory is immutable for this experiment. Concurrent first
                # reads each pay a fill unless a previous read already installed it.
                yield from super().io(owner, "load-positive-key-directory", reads=1)
                self.loaded.add(db)
                self.stats["directory-loads"] += 1
            yield from super().cpu(owner,"lookup-opt-in-key",self.lookup_us)
            if not self.enrolled(TITLES[ordinal % len(TITLES)][0], "zh-Hant,en", True):
                self.stats["direct-to-stock"] += 1
                # Keep every owner/stock operation on the parent path, including
                # both independent current reads and their six physical pages.
                if not self.keep_failed_page:
                    return
        yield from super().io(owner,op,reads,writes,wal,flush)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seconds", type=int, default=60)
    parser.add_argument("--rate", type=int, default=1050)
    parser.add_argument("--flush-us", type=int, default=250)
    parser.add_argument("--lookup-us", type=int, default=50)
    parser.add_argument("--edit-every", type=int, default=20)
    parser.add_argument("--keep-failed-page", action="store_true",
                        help="pay the identical directory cost and retain each speculative missed payload read")
    parser.add_argument("--full", action="store_true")
    args = parser.parse_args()
    if min(args.seconds, args.rate, args.flush_us) <= 0 or min(args.lookup_us, args.edit_every) < 0:
        parser.error("Invalid duration, rate or price.")
    prices = Prices(detail_coverage="63-title-structural", calendar="issuer", offered_rate=args.rate,
                    span_ms=args.seconds * 1000, visibility_probe=True, durable_flush_us=args.flush_us)
    plant = PositiveDirectory(prices, args.edit_every, args.lookup_us, args.keep_failed_page)
    result = plant.solve()
    assert not (plant.filling or plant.primary_versions or plant.summary_versions)
    result["directory"] = {"keys_bytes": 16 * len(plant.keys), "lookup_us": args.lookup_us,
                           "keep_failed_page": args.keep_failed_page, "operations": dict(plant.stats)}
    if args.full:
        print(json.dumps(result, indent=2, sort_keys=True))
        return
    counts = {k: v["before_exclusive_end"] for k, v in result["strict_window_score"].items()}
    print(json.dumps({"correct_in_window": counts, "required_clients": result["main_VU_peak_1_active_until_response"],
                      "rate_if_all_arrivals_admitted": sum(counts.values()) / args.seconds,
                      "device_demand": result["single_device_occupancy"], "directory": result["directory"]},
                     indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
