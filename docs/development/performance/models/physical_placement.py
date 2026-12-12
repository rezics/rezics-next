"""Reproduce single-device lower bounds and sensitivity cases from aggregate measurements.

Use --table to print a CSV. The three input CSVs are historical A measurements.
The default uses the frozen catalogue. A replacement catalogue must keep this
object mix, units and schema or the enumerated relations and keys need revision.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import sys
from collections import Counter
from decimal import Decimal
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
MiB, GiB = 2**20, 2**30
TABLES = ('per100', 'frontier', 'populations', 'rejections', 'placement_budget',
          'retained_growth', 'shard_pressure', 'locality', 'device', 'wal', 'recovery')


def export(selected_table, name, rows):
    if name == selected_table:
        writer = csv.DictWriter(sys.stdout, fieldnames=rows[0], lineterminator='\n')
        writer.writeheader()
        for row in rows:
            writer.writerow({key: round(v, 7) if isinstance(v, float) else v for key, v in row.items()})


def load_evidence():
    totals = {'role': Counter(), 'processes': Counter()}
    for table, fields in [('windows', ('ack', 'timely', 'sample_seconds', 'global_wal_position_delta')),
                          ('relation_totals', ('total_delta', 'live_delta'))]:
        with (HERE / f'placement_{table}.csv').open() as f:
            for r in csv.DictReader(f):
                prefix = r['relation'] + '.' if table == 'relation_totals' else ''
                for k in fields:
                    total = prefix + (k.removesuffix('_delta') if prefix else k)
                    totals[r['group']][total] += float(r[k]) if k == 'sample_seconds' else int(r[k])
    return totals


def catalogue(path):
    # Per-object counts and fixed widths from mixed-record-placement.sql.
    mix = {'book': [6, 1516], 'reply': [20, 196], 'adoption': [2, 120], 'active_vote': [40, 48],
           'cited_subject': [4, 297], 'chapter_release': [2, 60], 'private_checkpoint': [12, 184],
           'thread_with_opening': [4, 298], 'retained_post_revision': [10, 92]}
    fixed = sum(count * width for count, width in mix.values())
    rows = []
    for n in (10**9, 3*10**9, 10**10):
        rows.append({'records': n, 'documents_per_subject_projection': n//10,
                     'floor_without_book_inventory_bytes': 14144*(n//100),
                     'fixed_floor_bytes': fixed*(n//100)})
    if path:
        measurements = json.loads(path.read_text())
        for wanted, measured in zip(rows, measurements, strict=True):
            if measured['units_and_fixed_bytes_per_object'] != mix or any(
                    value != Decimal(measured[k]) for k, value in wanted.items()):
                raise ValueError('Changed object mix or fixed fields. Review the physical paths.')
    return rows, {k: v[0] for k, v in mix.items()}


# Historical A inventory. No discovery of live host state.
disk = 2**40
usable = disk * 4 // 5
shared = 678_211_915_776 - math.ceil(1_082_035_662_848 / 5)
segment = {'subjects': 1_005_398 / 4096, 'discovery': 1_055_043 / 4096}
pair = {'mono': (61_358_080 + 180_576_256 + 91_381_760 + 168_968_192) / 524288,
        'leaf': (61_620_224 + 183_336_960 + 91_668_480 + 171_155_456) / 524288}

# Fixed, physically present primary-key widths only. Distinct full keys require distinct leaves.
# Counts are per object of the indicated type in mixed-record-placement.sql.
components = {
    'book': [('semantic.subject', 20, 1), ('semantic.revision', 24, 1),
             ('semantic.record_source_set', 20, 1), ('semantic.record_source_set_member', 20, 1),
             ('semantic.fact', 40, 1), ('semantic.term_head', 20, 1), ('access.resource_initialization', 20, 2),
             ('semantic.erasure_locator', 28, 15), ('semantic.erasure_source_record', 36, 15)],
    'cited_subject': [('semantic.subject', 20, 1), ('semantic.revision', 24, 1), ('semantic.fact', 40, 1),
                      ('semantic.term_head', 20, 1), ('semantic.candidate', 36, 1)],
    'thread_with_opening': [('content.thread', 20, 1), ('content.post', 20, 1), ('content.revision', 20, 1)],
    'reply': [('content.post', 20, 1), ('content.revision', 20, 1)],
    'retained_post_revision': [('content.revision', 20, 1)],
    'active_vote': [('content.reaction', 36, 1)],
    'private_checkpoint': [('library.hosted_reading', 36, 1), ('library.hosted_reading_fence', 36, 1)],
    'adoption': [('community.publication', 20, 1), ('community.publication_head', 36, 1)],
    'chapter_release': [('content.hosted_version_revision', 36, 1)],
}


def aligned(size):
    return 8 * math.ceil(size / 8)


def leaf(key):
    return 4 + aligned(8 + key)


def calculate(table, input_path=None):
    summary = load_evidence()
    scales, units = catalogue(input_path)
    hist = ['core.history_seal', 'core.history_locator', 'core.record_history_source_set',
            'core.record_history_source_set_copy']
    by_relation = {}
    for kind, parts in components.items():
        for rel, key, n in parts:
            entry = by_relation.setdefault(rel, dict(relation=rel, rows=0, fixed_key_bytes=key, pk_bytes_per_row=leaf(key)))
            entry['rows'] += units[kind] * n
    for row in by_relation.values():
        row['heap_headers'] = row['rows'] * 28
        row['pk_leaves'] = row['rows'] * row['pk_bytes_per_row']
    export(table, 'per100', list(by_relation.values()))
    all_rows = sum(v['rows'] for v in by_relation.values())
    all_pk = sum(v['pk_leaves'] for v in by_relation.values())
    other = [v for k, v in by_relation.items() if '.erasure_' not in k]
    other_overhead = sum(v['heap_headers'] + v['pk_leaves'] for v in other)

    # Stronger conditional envelope. Every pair is pending, source UUID and position present.
    # One distinct locator and one source record per route/account/store/role/key.
    # Single-byte varlena header, >=4 store bytes, >=5 role bytes, compact inline ASCII.
    # Origin key is a canonical UUID, slash and >=1 decimal digit. 'priority' is deliberately omitted.
    store, role, state, origin = 5, 6, 8, 39
    locator_heap = 4 + aligned(24 + 37 + 24 + store + role + state)
    source_heap = 4 + aligned(24 + 37 + 24 + store + role + origin)
    pair_parts = {
        'locator_heap': locator_heap, 'source_heap': source_heap,
        'locator_pk': leaf(28 + store + role), 'source_pk': leaf(36 + store + role + origin),
        'locator_event': leaf(36 + store + role), 'locator_source': leaf(44 + store + role),
        'locator_work': leaf(30 + store + role), 'source_origin': leaf(36 + store + role + 37),
    }
    pending_pair = sum(pair_parts.values())
    # Unconditional B-trees with distinct keys by construction. None of the erasure relations recur here.
    other_paths = {
        'post_author': 24 * leaf(4 + 16 + 16 + 8 + 16),
        'post_time': 24 * leaf(4 + 16 + 8 + 16),
        'revision_time': 34 * leaf(4 + 16 + 8 + 16),
        'reading_activity': 12 * leaf(4 + 16 + 8 + 16 + 8 + 8 + 16 * 4),
    }
    core_floor = int(scales[0]['floor_without_book_inventory_bytes']) * 100 // int(scales[0]['records'])
    noninventory = core_floor + other_overhead
    selected = noninventory + sum(other_paths.values())
    # Additional per-Book 2 facts and 2 membership rows in the compound profile, all base widths are unchanged.
    extra_book = 2 * (65 + 28 + leaf(40) + 52 + 28 + leaf(20))

    # Physical populations and rejection thresholds. A fixture proof is kept separate from the compound shape.
    # 100k Book authors spread over homes without repeats until the account/home pairs are exhausted.
    pop, floors, budgets, locality, shards, retention, post_growth, resource = [], [], [], [], [], [], [], []
    context_roots = 100_000 + 4096  # Additional Account and Space roots in the compound Discovery generation.
    ops = {'core.receipt': 1, 'core.outbox': 18, 'core.history_event_consumer': 21}
    packed_ops = {'core.receipt': 256, 'core.outbox': 96, 'core.history_event_consumer': 16}
    for scale in scales:
        n = int(scale['records'])
        baskets = n // 100
        book, cited, roots = 6 * baskets, 4 * baskets, int(scale['documents_per_subject_projection'])
        seals = min(book, 100_000 * 4096)
        pop.append(dict(objects=n, **{k: count * baskets for k, count in units.items()},
                        semantic_revisions=roots, first_post_revisions=24*baskets, post_revisions_total=34*baskets,
                        hosted_version_revisions=2*baskets, version_rows_total=46*baskets,
                        one_label_source_sets=book, one_label_members=book, one_label_pairs=15*book,
                        compound_source_sets=book, compound_members=3*book, compound_locators=23*book,
                        compound_source_records=23*book, book_history_seals=seals, book_history_locators=4*book,
                        book_history_sets=book, book_history_copies=4*book,
                        receipts=book, outbox=18*book, event_consumers=21*book,
                        subject_roots=roots, discovery_subject_roots=roots,
                        discovery_all_roots=roots+context_roots, compound_subject_docs=3*book+cited,
                        compound_discovery_docs=3*book+cited+context_roots,
                        compound_with_deleted_subject=math.ceil((3*book+cited)*1.25),
                        compound_with_deleted_discovery=math.ceil((3*book+cited+context_roots)*1.25)))
        fixed = scale['fixed_floor_bytes']
        basic = fixed + baskets * (28*all_rows + all_pk)
        one = baskets * selected + 15 * book * pending_pair
        compound = baskets * selected + book * (extra_book + 23 * pending_pair)
        floors.append(dict(objects=n, nominal=disk, dedicated80=usable, historical_shared80=shared,
                           bytes_per_object=usable/n, fixed=fixed, heap=fixed+baskets*28*all_rows,
                           heap_and_primary=basic, without_inventory_heap_primary=baskets*noninventory,
                           pending_selected_one_label=one, pending_selected_compound=compound,
                           pair_only_mono=15*book*pair['mono'], one_label_mono_and_rest=baskets*selected+15*book*pair['mono'],
                           pair_break_even_80=(usable-baskets*noninventory)/(15*book),
                           compound_pair_break_even_80=(usable-baskets*noninventory-book*extra_book)/(23*book),
                           max_post_body_if_alone=usable/(34*baskets), max_chapter_body_if_alone=usable/(2*baskets),
                           max_root_if_two_equal_indexes_alone=usable/(2*roots),
                           max_root_if_three_equal_indexes_alone=usable/(3*roots)))
        # A retained version adds one physical post revision. Growth is independent of the base logical denominator.
        for factor in (1, 8, 64):
            added = 10*baskets*(factor-1)
            post_growth.append(dict(base_objects=n, retained_factor=factor, extra_objects=added,
                                    total_post_revisions=34*baskets+added,
                                    extra_heap_pk=added*(92+28+leaf(20)), extra_payload_256=added*256,
                                    extra_page_index=added*leaf(44)))

        # Three envelopes in bytes, never capacity claims. Dedicated body bytes are already compressed and unique.
        # 1. Catalog plus selected PG paths, measured pair proxy and intentionally favorable paired segment factor.
        # 2. Compound native proxy, retaining the observed Book History shape using measured allocation slopes.
        # 3. Hypothetical packed replacement with all inverse indexes and metadata charged against explicit ceilings.
        # Compressed body and chapter prices are illustrative unique stored means.
        for name, body, chapter, shape in [
            ('proxy_small', 0, 0, 'simple'),
            ('proxy_compound', 256, 8192, 'native'),
            ('packed', 256, 8192, 'packed'),
            ('packed_larger_index', 256, 8192, 'packed'),
            ('packed_short', 64, 1024, 'packed'),
            ('packed_metadata', 0, 0, 'packed'),
        ]:
            packed = shape == 'packed'
            if packed:
                # All non-Book content metadata includes its owner/authorization, revision and inverse paths.
                native = baskets * (6*224+4*256+4*128+24*176+34*96+40*48+12*96+2*128+2*160)
                erasure = book * (23*16 + 96)
                # Four Book artifact associations, a set and a seal. Non-Book allowance per logical object.
                history = book * (4*48+96) + 24*seals + (n-book)*48
                journal = book * sum(ops[r] * packed_ops[r] for r in ops)
                pg_other = 0
            else:
                native = baskets*selected + (0 if shape == 'simple' else book*extra_book)
                erasure = book * (15 if shape == 'simple' else 23) * pair['mono']
                # The role window has 418 durable scored writes plus ten independent successful probes.
                # Only four named History relations are scaled. Never scale event-consumer rows as durable artifacts.
                history = 0 if shape == 'simple' else (
                    sum(summary['role'][r+'.total'] for r in hist[1:]) * book / 428
                    + summary['role'][hist[0]+'.total'] * seals / 428)
                journal = 0 if shape == 'simple' else book * sum(
                    ops[r] * summary['role'][r+'.total'] / summary['role'][r+'.live'] for r in ops)
                # Price omitted PG payloads / secondary indexes as a sensitivity on the selected non-inventory core.
                pg_other = 0 if shape == 'simple' else native * 0.50 + (n-book)*128
            # Same physical units for both families. Stress allocation uses 2x the small paired segment B/root.
            factor = 2 if shape == 'native' or name == 'packed_larger_index' else 1
            sub = roots * segment['subjects'] * factor
            disc = (roots + (0 if shape == 'simple' else context_roots)) * segment['discovery'] * factor
            # Explicit per-actor/space fixed native allowance, including Access and privacy state.
            owners = 0 if shape == 'simple' else 4096*context_roots
            bodies = 34*baskets*body + 2*baskets*chapter
            primary = native + erasure + history + journal + owners + pg_other + bodies
            steady = primary + sub + disc
            # One additional largest family live. Old readers charged via retained segments, separate merge scratch.
            rebuild, retained_segments = max(sub, disc), .25*(sub+disc)
            merge = .25*(sub+disc+rebuild)
            maintenance = .10*primary
            # 15 minutes of the 1,000/s replacement's WAL budget plus a fixed translog / temp allowance.
            wal = 900*100*(12+2*3+.005*20)*8192
            translog, temp = 4*GiB, 8*GiB
            peak = steady+rebuild+retained_segments+merge+maintenance+wal+translog+temp
            budgets.append(dict(objects=n, case=name, source_and_paths=native, book_inventory=erasure,
                                history=history, other_native=pg_other, unique_payloads=bodies,
                                subjects=sub, discovery=disc, steady=steady, overlap=rebuild,
                                pinned_segments=retained_segments, merges=merge, owner_maintenance=maintenance,
                                wal=wal, translog=translog, temp=temp, peak=peak,
                                required_raw_tib_at_80=peak/.8/2**40, deficit_vs_80=peak-usable,
                                one_pg_replica_plus_search_replica_extra=steady,
                                durable_journal=journal, account_space_allowance=owners,
                                second_rebuild_extra=1.25*min(sub,disc),
                                simultaneous_full_primary_rewrite_extra=.90*primary,
                                room_for_all_other_data_after_bodies_and_search=usable-bodies-sub-disc))
        # Live-document pressure is separate from the compact paired segment sample.
        # Two additional physical documents per Book per family from mixed process observations. Cited roots only.
        for shape, docs in [('simple',roots), ('compound_subjects',3*book+cited),
                            ('compound_discovery',3*book+cited+context_roots), ('three_each',3*roots+context_roots)]:
            for p in (1, 2, 3, 4, 8, 16, 64):
                for hotspot in (0, .4):
                    share = hotspot+(1-hotspot)/p
                    concentrated = Fraction(str(hotspot))
                    peak_docs = math.ceil(Fraction(5, 4)*docs*(concentrated+(1-concentrated)/p))
                    # Full visits retained at independent 0.3% abandonment for 300s with 0.1s active lifetime.
                    shards.append(dict(objects=n, shape=shape, shards_per_family=p, extra_concentrated=hotspot,
                                       max_share=share, docs_per_family=docs, peak_slot_docs=peak_docs,
                                       exceeds_lucene=peak_docs>2**31-129, max_to_mean=share*p,
                                       query_shard_pages_per_s=300*p, book_writes_s_top_shard=100*share,
                                       open_contexts_if_unshared=150*p*(.1+.003*300),
                                       page20_fused=20+p, page20_fanout=20*p))
        # Four additional D paths. Blocks densely pack the same popularity bands across each path.
        # Factor 1/16 means 128 bytes per Subject on each of four separate 8KiB pages.
        for size in (32, 1024, 8192, 16384, 32768):
            cache = size*MiB
            for hot_share, traffic in [(1,1),(.1,.9),(.01,.9),(0,0)]:
                for factor in (1/16, 1/4, 1, 4):
                    working = roots*8192*factor
                    fit = min(1, cache/working)
                    hit = 0 if not hot_share else (
                        min(1,fit/hot_share)*traffic + (max(0,fit-hot_share)/(1-hot_share)*(1-traffic) if hot_share<1 else 0))
                    locality.append(dict(objects=n, effective_cache_mib=size, resident_bytes_per_key=8192*factor,
                                         working_set_gib=working/GiB, hot_gib=hot_share*working/GiB,
                                         hot_fraction=hot_share, hot_request_fraction=traffic,
                                         ideal_hit=hit, extra_misses_at_1000_s=900*4*(1-hit),
                                         extra_device_ms_35us=900*4*(1-hit)*.035,
                                         extra_device_ms_70us=900*4*(1-hit)*.070))
    frontier = []
    for case in budgets:
        if case['case'] != 'packed':
            continue
        n = case['objects']
        primary = case['steady']-case['subjects']-case['discovery']
        index_peak = sum(case[k] for k in ('subjects','discovery','overlap','pinned_segments','merges'))
        margin = usable - case['peak']
        # A new Book has a fresh account/home pair, the full journal, both readers and associated scratch.
        extra_book_peak = 1.10*(224+23*16+96+4*48+96+24+sum(ops[r] * packed_ops[r] for r in ops)) + 1.5*segment['subjects']+2.75*segment['discovery']
        frontier.append(dict(objects=n, packed_peak=case['peak'], paired_search_peak=index_peak,
                             other_peak=case['peak']-index_peak, available=margin,
                             max_index_multiplier=1+margin/index_peak, compressed_primary=primary,
                             max_primary_per_object=(primary+margin/1.1)/n,
                             max_bodies_per_object=(case['unique_payloads']+margin/1.1)/n,
                             new_book_peak_price=extra_book_peak,
                             hours_if_100_new_books_s=max(0,margin)/extra_book_peak/360000,
                             paired_peak_no_other_data=usable-index_peak,
                             max_chapter_B_after_256_per_post=(usable-.34*n*256)/(.02*n)))
    export(table, 'frontier', frontier)
    export(table, 'populations', pop)
    export(table, 'rejections', floors)
    export(table, 'placement_budget', budgets)
    export(table, 'retained_growth', post_growth)
    export(table, 'shard_pressure', shards)
    export(table, 'locality', locality)

    # C1 device sensitivity. Device milliseconds are serial equivalents, independent of service latencies.
    # Native demand was rejected separately. This begins at the replacement hypothesis only.
    for rate in (1000, 1050):
        d, s, c = .9*rate, .3*rate, .1*rate
        reads = d + 4*s + 8*c + 2*3*c + .005*(8*d+32*s+16*c)
        writes = (20+12)*c + 2*(7+3)*c + .005*(40+20)*c
        syncs = c+2*c+.005*c
        for us in (35, 70, 250):
            base = 60+(reads*us + 79*writes + 220*syncs)/1000
            for p in (1, 2, 3, 4, 8, 16):
                # Two additional misses per S page per extra shard, and optionally list traffic.
                for lists in (0, 25):
                    more = s*2*(p-1)+lists*(20+p)
                    spare = 800-base-more*us/1000
                    resource.append(dict(originals_s=rate, read_us=us, indexed_list_pages_s=lists,
                                         search_shards=p, design_device_ms_s=base, extra_reads_s=more,
                                         spare_ms_s=spare, extra_D_misses_allowed=spare*1000/us/d,
                                         min_ideal_hit_for_four_D_pages=max(0,1-spare*1000/us/d/4)))
    export(table, 'device', resource)
    for source, wal_s in [
        ('observed_role_spans', summary['role']['global_wal_position_delta']/summary['role']['sample_seconds']),
        ('observed_processes_spans', summary['processes']['global_wal_position_delta']/summary['processes']['sample_seconds']),
        ('replacement_1000', 100*(12+2*3+.005*20)*8192),
        ('replacement_1050', 105*(12+2*3+.005*20)*8192),
        ('twice_replacement_1000', 2*100*(12+2*3+.005*20)*8192),
    ]:
        for seconds in (900,3600):
            retention.append(dict(source=source, seconds=seconds, wal_bytes_s=wal_s, retained_gib=seconds*wal_s/GiB))
    export(table, 'wal', retention)
    recovery = []
    for rate in (100,105):
        for grants, family in ((3,'subjects'), (2,'discovery')):
            for cost in (14, 28):
                for concentrated in (.4, .8):
                    service = min(grants*1000/cost, 1000/cost/concentrated)
                    left = .8*service-rate
                    recovery.append(dict(creates_s=rate, family=family, grants=grants, grant_ms=cost,
                                         hot_work_fraction=concentrated, service_ceiling=service, at80=.8*service,
                                         debt_after_30s=30*rate,
                                         clear_seconds=30*rate/(service-rate) if service>rate else None,
                                         clear_at80_seconds=30*rate/left if left>0 else None))
    export(table, 'recovery', recovery)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--table', choices=TABLES, default='rejections')
    parser.add_argument('--catalogue', type=Path, help='JSON result of mixed-record-placement.sql')
    args = parser.parse_args()
    calculate(args.table, args.catalogue)
