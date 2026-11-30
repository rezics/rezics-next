"""Price an immutable bounded RAM table below the two live selection cuts."""
from collections import Counter
from pathlib import Path
import argparse
import json
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from single_a_capacity import Plant, Prices


class Resident(Plant):
    def __init__(self, prices, edit_every):
        super().__init__(prices)
        self.edit_every = edit_every
        self.selected = sorted(set(range(72)) - self.excluded_detail)
        self.versions = Counter()
        self.frames = {}
        self.filling = set()
        self.primary_versions = {}
        self.summary_versions = {}
        self.stats = Counter()
        self.actor = None

    def tagged(self, generator, actor):
        # The scheduler runs one generator at a time. Scope routing to this instruction.
        while True:
            self.actor = actor
            try:
                instruction = next(generator)
            except StopIteration:
                return
            finally:
                self.actor = None
            yield instruction

    def detail(self, i, db):
        try:
            yield from self.tagged(super().detail(i, db), ("Detail", i, db))
        finally:
            self.primary_versions.pop(i, None)
            self.summary_versions.pop(i, None)

    def create(self, i, home, db):
        yield from self.tagged(super().create(i, home, db), ("Create", i, db))

    def affected(self, i):
        if self.edit_every and abs(i) % self.edit_every == 0:
            return self.selected[(abs(i) // self.edit_every) % len(self.selected)]
        return None

    def publish(self, home, additions):
        for item in additions:
            if item.kind == "birth":
                key = self.affected(item.originals[0])
                if key is not None:
                    self.versions[key] += 1
                    self.stats["committed_dependency_edits"] += 1
        super().publish(home, additions)

    def cpu(self, owner, op, us):
        yield from super().cpu(owner, op, us)
        if owner != "Detail" or op != "complete-dto-and-send":
            return
        _, ordinal, replica = self.actor
        key = ordinal % 72
        if key in self.excluded_detail:
            return
        yield from super().cpu(owner, "compare-live-versions-at-disclosure", 50)
        while not (self.primary_versions[ordinal] == self.summary_versions[ordinal] == self.versions[key]):
            self.stats["crossed-cut-exact-restarts"] += 1
            def canonical_read():
                self.primary_versions[ordinal] = self.versions[key]
                yield from super(Resident, self).cpu(owner, "full-native-primary-restart", 6750)
                yield from super(Resident, self).io(owner, "native-primary-restart-pages", reads=4)
                self.summary_versions[ordinal] = self.versions[key]
                yield from super(Resident, self).cpu(owner, "full-native-summary-restart", 6750)
                yield from super(Resident, self).io(owner, "native-summary-restart-pages", reads=3)
            yield from self.reserve(replica, owner, canonical_read())
            yield from super().cpu(owner, "compare-live-versions-at-disclosure", 50)

    def io(self, owner, op, reads=0, writes=0, wal=0, flush=0):
        if owner == "Create" and op == "dirty-data-and-durable-barrier":
            _, original, _ = self.actor
            yield from self.cpu(owner, "derive-dependent-image-key", 100)
            if self.affected(original) is not None:
                yield from self.cpu(owner, "update-selected-version", 250)
                writes += 1
                wal += 1
        if owner == "Detail" and op == "selected-pages-later-summary":
            _, ordinal, _ = self.actor
            if ordinal % 72 not in self.excluded_detail:
                self.summary_versions[ordinal] = self.versions[ordinal % 72]
        if owner != "Detail" or op != "selected-pages-primary":
            yield from super().io(owner, op, reads, writes, wal, flush)
            return
        _, ordinal, replica = self.actor
        key = ordinal % 72
        if key in self.excluded_detail:
            yield from super().io(owner, op, reads, writes, wal, flush)
            return
        address = (replica, key)
        yield from self.cpu(owner, "bounded-memory-copy-and-check", 50)
        current = self.versions[key]
        self.primary_versions[ordinal] = current
        if self.frames.get(address) == current:
            self.stats["resident_copies"] += 1
            return
        # Cold requests pay native reconstruction. An overtaken fill never becomes resident.
        acquire = address not in self.filling
        if acquire:
            self.filling.add(address)
        self.stats["exact_cold_reconstructions"] += 1
        yield from self.cpu(owner, "fresh-native-fill-and-packet", 9750)
        yield from super().io(owner, "full-stock-range-plus-maximum-frame", reads=14)
        if acquire:
            self.filling.remove(address)
            if self.versions[key] == current:
                self.frames[address] = current
            else:
                self.stats["withdrawn_during_fill"] += 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--flush-us", type=int, default=250)
    parser.add_argument("--edit-every", type=int, default=20,
                        help="one enrolled historical key changes on every Nth original; zero disables those edits")
    parser.add_argument("--full", action="store_true")
    args = parser.parse_args()
    if args.flush_us <= 0 or args.edit_every < 0:
        parser.error("The flush price must be positive and the edit interval nonnegative.")
    prices = Prices(detail_coverage="63-title-structural", calendar="issuer", offered_rate=1050,
                    span_ms=60_000, visibility_probe=True, durable_flush_us=args.flush_us)
    plant = Resident(prices, args.edit_every)
    result = plant.solve()
    assert not plant.filling and all(key in plant.selected for _, key in plant.frames)
    assert plant.stats["resident_copies"] + plant.stats["exact_cold_reconstructions"] == 41343
    result["resident_model"] = {
        "edit_every": args.edit_every, "flush_us": args.flush_us,
        "reserved_frame_bytes_across_replicas": 4 * 63 * 2 * 8 * 8192,
        "stats": dict(plant.stats),
        "scope": "Only immutable selected bytes. The live owner cuts, full Search, publication queues and durable transactions remain paid. A true dependency version and capture must exist.",
    }
    if args.full:
        print(json.dumps(result, indent=2, sort_keys=True))
        return
    traffic = result["strict_window_score"]
    counts = {name: row["before_exclusive_end"] for name, row in traffic.items()}
    client_peak = result["main_VU_peak_1_active_until_response"]
    print(json.dumps({
        "correct_before_60s": counts,
        "candidate_rate_if_all_offers_admitted": sum(counts.values()) / 60,
        "required_simultaneous_clients": client_peak,
        "within_150_clients": client_peak <= 150,
        "CPU_including_reserve": result["CPU_cores_including_continuous_reserve"],
        "device_demand": result["single_device_occupancy"],
        "resident_model": result["resident_model"],
    }, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
