"""C2. Size native rebuild obligations using adjacent aggregate CSVs, no service access."""
import argparse
import csv
from math import ceil
from pathlib import Path

HERE = Path(__file__).resolve().parent
GB, GIB, TIB = 10**9, 2**30, 2**40
PAGE, CACHE = 8192, 8 * GIB
CONTEXT = 100_000 + 4096
# Heap, line pointer and the two distinct (route, id, prefix, generation, kind) leaves.
COPY = 46 + 28 + 2 * 44


def load(folder, name):
    with (folder / (name + ".csv")).open() as src:
        return list(csv.DictReader(src))


def save(name, rows):
    with (HERE / ("fleet_" + name + ".csv")).open("w", newline="") as dst:
        writer = csv.DictWriter(dst, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        for row in rows:
            writer.writerow({k: round(v, 4) if isinstance(v, float) else v for k, v in row.items()})


def model(folder):
    floors = {int(r["objects"]): int(r["pending_selected_compound"])
              for r in load(folder, "placement_rejections")}
    vote = {r["case"]: int(float(r["other_vote_B"])) for r in load(folder, "vote_compact")}
    allocation = next(r for r in load(folder, "placement_relation_totals")
                      if r["group"] == "role" and r["relation"] == "search.discovery_copy")
    measured = int(allocation["total_delta"]) / int(allocation["live_delta"])
    fleet, replay, retirement, dispatch = [], [], [], []
    for parent in load(folder, "placement_budget"):
        if parent["case"] != "proxy_compound":
            continue
        n = int(parent["objects"])
        books, votes, subjects = 6 * n // 100, 40 * n // 100, n // 10
        roots = subjects + CONTEXT
        bodies = int(parent["unique_payloads"])
        # Separate lower screen. Four Book history pairs and one retained receipt,
        # 18 Book-related events, two full Discovery locator sets. No packed codec.
        pg_floor = (floors[n] + bodies + votes * (vote["native_spread"] - 128)
                    + books * (4 * (132 + 104) + 120 + 18 * 104) + 2 * roots * COPY)
        active = float(parent["subjects"]) + float(parent["discovery"])
        # Replace actor, half-actor surcharge and 128 non-Book allowance. Give the
        # parent its steady locators and pay only the additional generation here.
        pg = float(parent["steady"]) - active + votes * (vote["native_spread"] - 320)
        pg_peak = 1.10 * (pg + roots * COPY) + float(parent["wal"]) + float(parent["temp"])
        # Both successors coexist with predecessors. One shard of each generation per node.
        for p in (2, 4):
            for skew in (0, 40):
                weight = skew * p + (100 - skew)
                share = weight / (100 * p)
                node = 2.75 * active * share + float(parent["translog"])
                slots = (125 * (subjects + 2 * books + CONTEXT) * weight + 10000 * p - 1) // (10000 * p)
                fleet.append(dict(objects=n, primaries_each=p, concentrated=skew / 100,
                                  pg_floor_gb=pg_floor / GB, pg_peak_proxy_gb=pg_peak / GB,
                                  pg_raw_tib=pg_peak / (.8 * TIB), top_discovery_slots=slots,
                                  top_search_peak_gb=node / GB, raw_tib_each=node / (.8 * TIB),
                                  fleet_raw_tib_equal_nodes=(pg_peak + p * node) / (.8 * TIB)))
        for book_events, keys in ((1, 1), (18, 1), (18, 2)):
            # Every changed vote key owns one complete envelope. Events of a Book
            # might share a position, so count only one position per distinct birth.
            changes = votes * keys
            envelopes = books + changes
            rows = books * book_events + changes
            heap = 76 * books * book_events + 160 * changes
            cold = max(0, ceil(heap / PAGE) * PAGE - CACHE)
            batches = ceil(envelopes / 64)
            replay.append(dict(objects=n, events_per_book=book_events, changed_keys_per_pair=keys,
                               events=rows, minimum_positions=envelopes, minimum_home_batches=batches,
                               event_heap_floor_gb=heap / GB, key_leaves_floor_gb=28 * rows / GB,
                               cold_heap_floor_gb=cold / GB, events_s_one_hour=rows / 3600,
                               batches_s_one_hour=batches / 3600, cold_mib_s_one_hour=cold / (3600 * 2**20)))
        for case, count in (("books_only", books), ("all_roots", roots)):
            pages = ceil(count / 100)
            # Price a day between cutovers with 15 minutes of protected grace.
            page_ms = (86400 - 900) * 1000 / pages
            retirement.append(dict(objects=n, case=case, rows=count, locator_floor_gb=count * COPY / GB,
                                   role_allocation_proxy_gb=count * measured / GB, pages=pages,
                                   hours_zero_sql=pages * .1 / 3600,
                                   hours_05ms_per_delete=(pages * .1 + count * .0005) / 3600,
                                   rows_s_for_day=count / (86400 - 900),
                                   ms_per_page_for_day=page_ms,
                                   pages_per_tick_zero_sql=ceil(100 / page_ms),
                                   ms_per_24_pages_after_wait=24 * page_ms - 100))
            # One active and one retiring generation, no Accounts or other maintenance.
            # The last page may end outside the dispatch window. Always count the final
            # delay before a fresh empty observation, even when the last page was full.
            for cost in (0, 1, 4, 5, 9, 20):
                batch = min(24, ceil(100 / cost)) if cost else 24
                ticks = ceil(pages / batch)
                elapsed = pages * cost + ticks * 100
                dispatch.append(dict(objects=n, case=case, assumed_page_ms=cost,
                                     pages_per_turn=batch, turns=ticks,
                                     hours_after_grace=elapsed / 3600000,
                                     hours_with_grace=elapsed / 3600000 + .25,
                                     extra_ms_per_turn_for_day=(85500000 - elapsed) / ticks))
    save("dispatch", dispatch)
    save("placement", fleet)
    save("replay", replay)
    save("retirement", retirement)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inputs", type=Path, default=HERE)
    model(parser.parse_args().inputs)
