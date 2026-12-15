"""Accounting and counterexamples for the offline demand tools."""
import csv
import json
import math
import re
import tempfile
import unittest
from collections import Counter
from dataclasses import replace
from pathlib import Path

import admission_observations
import birth_overlap
import capacity_service
import creation_budget
import creation_cycles
import delivery_cost
import discovery_scope
import native_screen
import offer_screen
import origin_work
import parallel_service
import receiver_offers
import relation_turns
import split_workers
import publication_windows
import publication_work
import repair_routing
import scheduled_service
import session_states
import shared_demand
import window_service
import writer_admission
import writer_rate
from book_schedule import recurring_peaks, replay
from single_a_demand import COUNTERS, reduce_arm
from unified_capacity import (
    HERE, LANES, ORDER, TARGET, Design, Scenario, context_pressure, current, frontier,
    inverse, mix, recovery, sample_table,
)


class TestDemand(unittest.TestCase):
    def test_clean_body_substitution_preserves_failed_and_late_time(self):
        # Of the 100 physical originals, only 90 arrive on time. Only 1 s
        # of the full 5 s is eligible for replacement, even at zero cost.
        budget = creation_budget.sensitivity(seats=4, births=100, timely=90, paid=5000, clean_body=1000, opened=200)
        self.assertAlmostEqual(budget['limit_ms'], 36)
        self.assertAlmostEqual(budget['retained_fraction'], -0.4)
        unsampled = creation_budget.sensitivity(seats=4, births=100, timely=90, paid=5000,
                                                clean_body=1000, opened=None)
        self.assertEqual(unsampled['retained_fraction'], budget['retained_fraction'])
        self.assertIsNone(unsampled['waiting_ms'])
        self.assertIsNone(unsampled['without_waiting_s'])
        self.assertAlmostEqual(budget['body_100x_s'], 360000 / 4010)
        self.assertAlmostEqual(budget['without_waiting_s'], 75)
        with self.assertRaises(ValueError):
            creation_budget.sensitivity(seats=4, births=90, timely=100, paid=5000, clean_body=1000, opened=200)

    def test_activity_prices_all_offer_samples_even_when_no_session_is_visible(self):
        visible = [4, 0, 1, 1, 0, 0, 0, 0, 2, 0]
        rows = [[99, 99, None, None, visible], [100, 102, None, None, visible],
                [125, 129, None, None, None], [1100, 1101, None, None, visible]]
        result = session_states.observations(rows, 100, 1, 'create', 4)
        self.assertEqual((result['samples'], result['present'], result['observer_p95']), (2, 1, 4))
        self.assertEqual((result['seen'], result['commitwal'], result['running']), (2, .5, 1))
        self.assertEqual(result['max_gap'], 973)
        with self.assertRaises(ValueError):
            session_states.observations(rows, 100, 1, 'search', 4)
        with self.assertRaises(ValueError):
            session_states.observations(rows[::-1], 100, 1, 'create', 4)
        visible[0] = 5
        with self.assertRaises(ValueError):
            session_states.observations(rows, 100, 1, 'create', 4)

    def test_predicates_separate_pair_count_from_number_of_samples(self):
        key = ['semantic', 'ordinary_link_delivery', 'relation']
        probes = [[100, 3, [[*key, '1', '1', '3', '3']]], [190, 1, [[*key, '1', '0', '0', '1']]],
                  [250, 3, []], [1100, 4, []]]
        row, = session_states.reviewed_predicates(probes, 100, 1)
        self.assertEqual((row['samples'], row['simultaneous'], row['observed']), (3, 2, 2))
        self.assertEqual((row['overlapping'], row['pairs'], row['peak']), (1, 3, 3))
        def heap(name, inserted, updated=0):
            return dict(schemaname='semantic', relname=name, n_tup_ins=str(inserted), n_tup_upd=updated, n_tup_del=0)
        untouched = heap('constant', 1)
        before = [untouched, heap(key[1], 1)]
        after = [untouched, heap(key[1], 1, 1), heap('source', 2)]
        written = session_states.written_heaps(before, after)
        self.assertEqual(written, {('semantic', key[1]), ('semantic', 'source')})
        with self.assertRaises(ValueError):
            session_states.written_heaps(after, [untouched, heap(key[1], 5), heap('source', 2)])
        probes[0][2].append(['semantic', 'source', 'relation', '1', '1', '1', '2'])
        probes[2][2].extend([['semantic', 'constant', 'relation', '1', '1', '1', '2'],
                             ['semantic', 'source', 'page', '1', '1', '1', '2']])
        summary, = session_states.reviewed_predicates(probes, 100, 1, written=written)
        self.assertEqual(summary, dict(samples=3, simultaneous=2, written=2, overlapping=1))
        for invalid in [['1', '1', '3', '2'], ['2', '1', '1', '2'], ['1', '1', '6', '4']]:
            with self.assertRaises(ValueError):
                list(session_states.reviewed_predicates([[100, 3, [[*key, *invalid]]]], 100, 1))

    def test_receipt_counters_must_share_an_epoch_and_keep_the_holder_separate(self):
        def snapshot(scans, fetches):
            empty = dict(schemaname='semantic', seq_tup_read='0', idx_scan='0', n_tup_ins='0', n_tup_del='0')
            return dict(tables=[
                dict(**empty, relname='ordinary_link_delivery', seq_scan=str(scans), idx_tup_fetch='0'),
                dict(**empty, relname='outbound_link', seq_scan='0', idx_tup_fetch=str(fetches)),
            ])

        first = snapshot(8, 10)
        priced = writer_admission.lookup_counts(first, snapshot(10, 19))
        self.assertEqual((priced['receipt_scans'], priced['holder_fetch'], priced['holder_scans']), (2, 9, 0))
        for restored in [snapshot(7, 19), snapshot(12, 9)]:
            with self.assertRaises(ValueError):
                writer_admission.lookup_counts(first, restored)

    def test_writer_admission_does_not_bill_the_prior_follower_wait(self):
        timing = dict.fromkeys(writer_admission.PHASES, 0)
        timing.update(elapsed=120, before_command=70, transaction_body=40, commit=10)
        charge = writer_admission.price_phases(timing, 2, 60)
        self.assertEqual(charge['prior_ms'], 30)
        self.assertEqual(charge['before_command_ms'], 5)
        self.assertEqual(charge['transaction_body_ms'], 20)
        for paid in (40, 125):
            with self.assertRaises(ValueError):
                writer_admission.price_phases(timing, 2, paid)
        with self.assertRaises(ValueError):
            writer_admission.price_phases({**timing, 'commit': 11}, 2, 61)

    def test_parked_wait_can_overflow_into_ordinary_but_not_the_reverse(self):
        plan = (6, 10, 10, 32, 10, 10)
        work = dict(relation=10, publisher=30, subject=50, subject_visibility=40,
                    discovery=50, discovery_visibility=150)
        self.assertEqual(split_workers.price_limits(work, plan), (66.667, 100))
        work.update(discovery=150, discovery_visibility=50)
        self.assertEqual(split_workers.price_limits(work, plan), (66.667, 66.667))
        with self.assertRaises(ValueError):
            split_workers.price_limits(work, (6, 10, 10, 32, 11, 10))

    def test_writer_price_counts_failure_time_and_rejects_width_leaks(self):
        sample = dict(width=4, widths=[0, 1, 0, 0, 3, 0, 0], total=4, clean=2, retried=1,
                      conflicts=2, paid=96, cleanMs=40, retriedMs=50)
        fees = writer_admission.charge(sample, 3, 30)
        self.assertEqual(fees['ms_per_birth'], 32)
        self.assertEqual(fees['clean_ms'], 20)
        self.assertEqual(fees['retry_excess_per_birth'], 10)
        self.assertEqual(fees['other_ms_per_birth'], 2)
        for override in [dict(widths=[0, 1, 0, 0, 2, 1, 0]), dict(paid=89),
                         dict(conflicts=0), dict(clean=1), dict(retriedMs=float('nan'))]:
            with self.assertRaises(ValueError):
                writer_admission.charge({**sample, **override}, 3, 30)

    def test_pause_excludes_only_the_issuers_proven_setup_position(self):
        def sample(births, progress):
            return dict(changes=[dict(type=origin_work.BIRTH, events=births, originals=births)],
                        checkpoints=[dict(consumer='reader', positions=progress)])

        f = origin_work.verify_pause
        before, ready, close = sample(7, 8), sample(8, 9), sample(11, 9)
        f(before, ready, close, 4, 1)
        f(ready, None, close, 3, 0)
        for barrier, end in [(None, close), (ready, sample(11, 10)), (sample(9, 9), close)]:
            with self.assertRaises(ValueError):
                f(before, barrier, end, 4, 1)

    def test_full_scalar_occupancy_never_counts_as_a_page_turn(self):
        def interval(active, batch=0):
            def grant(n):
                return dict(ms=1000*n, count=0, peak=n, entered=n)
            return [dict(time=0, grants={}), dict(time=1000, grants={
                'semantic_links/active': grant(active), 'semantic_links/page': grant(batch)})]

        row = relation_turns.turns(interval(6), 0, 1000, 6)
        self.assertEqual((row['links_scalar'], row['links_batch'], row['busy']), (6, 0, 6))
        self.assertEqual(relation_turns.turns(interval(5, 1), 0, 1000, 6)['links_batch'], 1)
        with self.assertRaises(ValueError):
            relation_turns.turns(interval(6, 1), 0, 1000, 6)
        with self.assertRaises(ValueError):
            relation_turns.turns(interval(5), 0, 5000, 6)

    def test_window_members_do_not_multiply_sends_or_cross_schedule_changes(self):
        reply = dict(calls=1, members=8, ms=320, single=40, max=40, failed=1)
        trace = [dict(time=0), dict(time=1000, arm=2, gap=48, windows={'subject/send': reply})]
        _, rows = publication_windows.completions(trace, 0, 1000, 2, 48)
        counted = rows['subject/send']
        self.assertEqual((counted['members'], counted['ms'], counted['single']), (8, 320, 40))
        with self.assertRaises(ValueError):
            publication_windows.completions(trace, 0, 1000, 2, 0)
        for invalid in [dict(reply, members=9), dict(reply, single=39), dict(reply, failed=9),
                        dict(reply, calls=2, ms=319), dict(reply, ms=float('inf'))]:
            with self.assertRaises(ValueError):
                publication_windows.validate('discovery/send', invalid)

    def test_empty_or_repeated_owners_cannot_pay_for_a_second_executor(self):
        links = dict(owner='semantic_links', active=1, page=0)
        page = dict(owner='semantic_subject_page_publication', active=0, page=1)
        split_workers.inventory('relation', [links, page])
        for workers in ([links], [links, page, page], [links, dict(page, page=0)],
                        [links, page, dict(links, owner='subject')]):
            with self.assertRaises(ValueError):
                split_workers.inventory('relation', workers)

    def test_shifted_subject_still_pays_its_own_contended_worker_thread(self):
        original = dict(relation_sessions=7, worker_sessions=18)
        for sessions, label, decision in [(7, 'S', (6, False)), (10, 'S', (9, True)), (4, 'P', (3, False))]:
            self.assertEqual(split_workers.allocation(dict(original, relation_sessions=sessions), label), decision)
        for sessions, label in [(7, 'S'), (10, 'P'), (4, 'S')]:
            with self.assertRaises(ValueError):
                split_workers.allocation(dict(original, relation_sessions=sessions), label, placement=True)
        base = dict(series='test', arm=0, period='through', mode='S', births=100, span_ms=1200,
                    cpu_ms=500, runqueue_ms=50, grant_ms=20, subject_busy='', discovery_busy='',
                    links_busy='', page_busy='')
        child = dict(base, executor='relation', subject_busy=.4, subject_ordinary=10, subject_visibility=15,
                     links_busy=.2, page_busy=.1, cpu_ms=700, runqueue_ms=450)
        parent = dict(base, executor='publisher', discovery_busy=.5, discovery_ordinary=8, discovery_visibility=8)
        measured = split_workers.serving_limits([parent, child])
        self.assertEqual(measured['subject_ms'], 120)
        self.assertEqual(measured['joint'], round(1000 / 11.5, 3))
        self.assertEqual(measured['without_runnable_delay'], round(1000 / (120/14), 3))
        for wrong in [[child, child], [child, dict(parent, subject_busy=1)],
                      [dict(child, runqueue_ms=-1), parent], [dict(child, births=91), parent]]:
            with self.assertRaises(ValueError):
                split_workers.serving_limits(wrong)

    def test_sender_returns_outlive_retained_holders_but_are_absent_in_old_reports(self):
        empty = dict(births=2, confirmations=2, holders=0, both=0)
        counts = origin_work.settlements
        self.assertEqual(counts(empty, 2)['holder_acknowledgements'], '')
        used = dict(empty, holderAcknowledgements=2)
        self.assertEqual(counts(used, 2, 'P')['holder_acknowledgements'], 2)
        for mode, n in [('P', 3), ('P', -1), ('P', True), ('L', ''), ('O', 1), ('S', 2)]:
            with self.assertRaises(ValueError):
                counts(dict(empty, holderAcknowledgements=n), 2, mode)

    def test_process_totals_cannot_be_mistaken_for_one_serving_thread(self):
        cost = parallel_service.scheduler_interval
        baseline = [1000, 200_000_000, 0, 3]
        observed = cost([baseline, [2000, 950_000_000, 0, 74]], 1020, 1975)
        self.assertEqual((observed['busy'], observed['runqueue_ms'], observed['slices']), (0.75, '', 71))
        self.assertEqual(cost([baseline, [2000, 950_000_000, 63_500_000, 74]], 1000, 2000)['runqueue_ms'], 63.5)
        for bad in (None, [baseline], [baseline, [2000, 1_900_000_000, 0, 77]],
                    [baseline, [2000, 199_000_000, 0, 88]], [baseline, [2000, 210_000_000, 0, 2]]):
            with self.assertRaises(ValueError):
                cost(bad, 1000, 2000)

    def test_an_unconfirmed_copy_group_cannot_return_individual_members(self):
        counts = split_workers.copy_counts('G', [4, 22, 3, 16, 2, 10])
        self.assertEqual((counts['committed'], counts['unconfirmed'], counts['returned']), (3, 6, 10))
        self.assertEqual(split_workers.copy_counts('H', [2, 4, 0, 0, 0, 0])['returned'], 0)
        for counters in ([4, 22, 3, 16, 3, 10], [1, 33, 0, 0, 0, 0], [1, 1, 1, 1, 1, 1], [1, 3, 0, 0, 1, 3]):
            with self.assertRaises(ValueError):
                split_workers.copy_counts('G', counters)
        with self.assertRaises(ValueError):
            split_workers.copy_counts('H', [1, 2, 1, 2, 1, 2])

    def test_receiving_an_inverse_can_leave_all_sources_outstanding(self):
        prior = dict.fromkeys(receiver_offers.FIELDS, 0)
        # The second grant rechecked and lost eligibility after it waited.
        current = dict(prior, attempts=2, full=2, delayed=2, stale=1, granted=1, inputs=17)
        self.assertEqual(receiver_offers.difference(prior, current, 'F')['covered'], 0)
        for patch in [dict(covered=18), dict(attempts=3), dict(delayed=1), dict(inputs=-1), dict(granted=True)]:
            with self.assertRaises(ValueError):
                receiver_offers.difference(prior, dict(current, **patch), 'F')
        with self.assertRaises(ValueError):
            receiver_offers.difference(prior, current, 'P')

    def test_retained_delivery_requires_an_intersection_within_the_original_population(self):
        self.assertEqual(origin_work.settlements(None, 2)['retained_holders'], '')
        evidence = dict(births=3, confirmations=3, holders=1, both=1)
        self.assertEqual(origin_work.settlements(evidence, 3)['retained_both'], 1)
        for changed in (dict(both=0), dict(both=2), dict(both=True), dict(births=2)):
            with self.assertRaises(ValueError):
                origin_work.settlements(dict(evidence, **changed), 3)

    def test_paused_receivers_cannot_trade_incomplete_progress_for_another_lanes_advance(self):
        names = ['search_1', 'search_2', *sorted(delivery_cost.ALL - {'search'})]

        def snapshot(*distances):
            return dict(checkpoints=[dict(consumer=k, positions=str(v)) for k, v in zip(names, distances, strict=True)])

        before, drained = snapshot(*([1] * 7)), snapshot(*([4] * 7))
        closed = snapshot(1, 1, *([2] * 5))
        delivery_cost.verify('index', before, closed, drained, 3, 1)
        for invalid in [snapshot(2, 1, *([2] * 5)), snapshot(1, 1, 1, *([2] * 4))]:
            with self.assertRaises(ValueError):
                delivery_cost.verify('index', before, invalid, drained, 3, 1)
        with self.assertRaises(ValueError):
            delivery_cost.verify('index', before, closed, snapshot(3, 5, *([4] * 5)), 3, 1)

    def test_no_offer_or_recovery_credit_for_a_disappearing_table_counter(self):
        prior = dict(tables=[dict(schemaname='core', relname='witness', n_tup_ins='3', n_tup_upd='0', n_tup_del='0')])
        with self.assertRaises(ValueError):
            delivery_cost.physical(prior, dict(tables=[]))

    def test_a_notification_can_have_more_slots_than_positions_and_a_partial_consumer(self):
        before = dict(changes=[], checkpoints=[])
        drained = dict(changes=[
            dict(type=origin_work.BIRTH, events=1, originals=1),
            dict(type='companion', events=2, originals=0),
            dict(type=origin_work.SEARCH, events=1, originals=1),
        ], checkpoints=[dict(consumer='both', positions='2'), dict(consumer='one', positions='1')])
        seen = origin_work.fanout(before, drained, 1)
        self.assertEqual([seen[k] for k in ('events', 'positions', 'consumers', 'partial', 'advances')],
                         [4, 2, 1, 1, 3])
        with self.assertRaises(ValueError):
            origin_work.fanout(before, drained, 2)
        with self.assertRaises(ValueError):
            origin_work.fanout(drained, before, 0)

    def test_wal_volume_cannot_invent_checkpoint_or_image_observations(self):
        def point(bytes_written, images):
            cycle = dict.fromkeys(creation_cycles.SETTINGS, 'fixed')
            cycle.update(dict.fromkeys(creation_cycles.COUNTERS, 0), w_epoch='a', c_epoch='b')
            cycle.update(fpi_bytes=images, done=2)
            return dict(cluster_wal_bytes=str(2**54 + bytes_written), cycle=cycle)

        first, last = point(0, 200), point(101, 250)
        result = creation_cycles.pressure([first, last], 3)
        self.assertEqual(result['wal_bytes'], 101)
        self.assertEqual(result['done'], 0)
        self.assertEqual(result['other_bytes_per_birth'], 17)
        for key in ('c_epoch', 'w_epoch', 'compression', 'max_wal'):
            mismatch = dict(last, cycle={**last['cycle'], key: 'changed'})
            with self.assertRaises(ValueError):
                creation_cycles.pressure([first, mismatch], 3)
        with self.assertRaises(ValueError):
            creation_cycles.pressure([first, point(101, 302)], 3)
        last.pop('cycle')
        with self.assertRaises(ValueError):
            creation_cycles.pressure([first, last], 3)
        first.pop('cycle')
        historical = creation_cycles.pressure([first, last], 3)
        self.assertIsNone(historical['done'])
        self.assertIsNone(historical['other_bytes_per_birth'])

    def test_wal_sync_cost_excludes_background_and_refuses_resets(self):
        initial = dict(backend_type='client backend', context='normal', writes=1, fsyncs=1,
                       write_time=.2, fsync_time=2., stats_reset='same', timing='on')
        last = dict(initial, writes=5, fsyncs=4, fsync_time=9.)
        counts = origin_work.wal([initial, dict(initial, backend_type='walwriter')],
                                 [last, dict(last, backend_type='walwriter')])
        self.assertEqual((counts['fsyncs'], counts['fsync_time']), (3, 7))
        for changed in (dict(stats_reset='new'), dict(timing='off'), dict(fsyncs=0), dict(writes=-1)):
            with self.assertRaises(ValueError):
                origin_work.wal([initial], [dict(last, **changed)])

    def test_sweep_observations_do_not_turn_absent_counters_into_free_maintenance(self):
        prices = {k: 10 for k in scheduled_service.COUNTERS}
        with self.assertRaises(ValueError):
            scheduled_service.native({'tables': []})
        workers = [{'schemaname': 'dbos', 'relname': table[5:], col: '5'}
                   for table, col in scheduled_service.COUNTERS.values() if table.startswith('dbos.')]
        self.assertEqual(scheduled_service.native({'tables': workers})['installed'], 0)
        with self.assertRaises(ValueError):
            scheduled_service.native({'tables': [*workers, workers[0]]})
        with self.assertRaises(ValueError):
            scheduled_service.changes(prices, dict(prices, installed=9))
        self.assertEqual(scheduled_service.changes(prices, dict(prices, steps=12))['steps'], 2)
        with self.assertRaises(KeyError):
            scheduled_service.heads({}, False)
        self.assertEqual(scheduled_service.heads({}, True), [0, 0, 0])

    def test_zero_sequential_scans_require_a_unique_counter(self):
        relation = dict(schemaname='semantic', relname='subject', seq_scan='0', seq_tup_read='0',
                        idx_scan='451', idx_tup_fetch='360')
        measure = parallel_service.access_counts
        self.assertEqual(measure({'tables': [relation]}, 'semantic.subject')['idx_scan'], 451)
        for rows in ([], [relation, relation], [dict(relation, schemaname='other')]):
            with self.assertRaises(ValueError):
                measure({'tables': rows}, 'semantic.subject')

    def test_idle_handoff_cannot_borrow_from_a_later_opening_or_a_different_listener(self):
        model = parallel_service.handoff
        self.assertEqual(model({1: [0, 1, 9], 2: [1]}, 12), (3, 3.5, 11))
        self.assertEqual(model({1: [0, 1, 9]}, 12, width=2), (2, 8/3, 8))
        self.assertEqual(model({1: [0, 1, 99]}, 1000), (3, 40/3, 20))
        self.assertEqual(model({1: [0, 15, 30]}, 10), (3, 0, 0))

    def test_faster_service_can_reduce_the_number_of_group_members(self):
        both = parallel_service.cross_handoff({1: [0, 1, 8, 10]}, 3, {1: [0, 1, 9]}, 12)
        self.assertEqual([both[k] for k in ('earlier_previous', 'current_previous',
                                            'earlier_current', 'current_current')], [2, 2, 3, 4])
        with self.assertRaises(ValueError):
            parallel_service.cross_handoff({2: [0]}, 1, {1: [0]}, 2)

    def test_unobserved_writes_and_shared_reads_cannot_establish_both_dependencies(self):
        key = 'core.partition_pkey:page'
        observed = dict(round=0, distinct=True, arrived=2, changes=2,
                        retries=0, first=[key], second=[], shared=[key])
        missed = dict(round=1, distinct=True, arrived=1, retries=1)
        records = ['Birth overlap ' + json.dumps(row) for row in (observed, missed)]
        result = list(birth_overlap.reduce_pairs('proof', 100, birth_overlap.read(records)))
        self.assertEqual((result[0]['both'], result[0]['one'], result[0]['shared_reads']), (0, 1, 1))
        self.assertEqual((result[1]['pairs'], result[1]['observed']), (1, 0))
        with self.assertRaises(ValueError):
            birth_overlap.read(['Birth overlap ' + json.dumps(dict(observed, placement='near', gap=1000))])

    def test_lower_retry_share_can_hide_slower_clean_service_and_failed_work(self):
        a = dict(seconds=1, listener=1, created=20, clean=10, retried=10, visits=30,
                 clean_ms=30, retried_ms=70, data_slots=1.1)
        b = dict(a, clean=18, retried=2, clean_ms=50, retried_ms=80, data_slots=1.2)
        before, after = writer_rate.measure([a]), writer_rate.measure([b])
        self.assertEqual(before['other'], 5)
        delta = writer_rate.changes(before, after)
        self.assertAlmostEqual(sum(delta.values()), 0)
        self.assertGreater(delta['retry'], 0)
        self.assertLess(delta['clean'], 0)
        self.assertLess(delta['other'], 0)
        for bad in [dict(clean=11), dict(data_slots=.1), dict(clean_ms=math.nan)]:
            with self.assertRaises(ValueError):
                writer_rate.measure([dict(a, **bad)])

    def test_only_the_failing_admission_can_attribute_full_waiting_room(self):
        from listener_overlap import Visit
        reason = 'normal/entry/lane_queue_full'
        v = Visit(1, 'detail', 10, 1, 0, 0, 0, 503, {}, {reason: 1}, reason, [])
        sample = dict(reason=reason, source='acquire', permits=4, capacity=6, normalCapacity=5, active=4,
                      held={'birth': 1, 'first': 1, 'linked': 1}, following={'birth': 2},
                      followers=2, waiting=1, continuing=1, other=0, returning=1)
        observed, unknown = list(admission_observations.rooms([(v, sample), (v._replace(kind='birth'), None)]))
        self.assertEqual([observed[k] for k in ('held_unknown', 'following_write', 'held_search')], [1, 2, 1])
        self.assertEqual((unknown['source'], unknown['followers']), ('unsampled', ''))
        # The original leader may have returned while its roster is still
        # executing. Two listeners can issue the same local ordinal.
        snapshot = dict(sample, search=[[7, True]])
        first = v._replace(kind='first', grants={'normal/entry': 1}, decisions=['book_rank/first/pit_opened'])
        peer = first._replace(listener=2, decisions=['book_rank/first/session_reused'])
        arrivals = {(1, 7): first, (2, 7): peer}
        row, = admission_observations.rooms([(v, snapshot)], arrivals)
        self.assertEqual((observed['returned_opened'], row['returned_opened'], row['live_reused']), ('', 1, 0))
        for bad in ([], [[7, False], [7, False]], [[8, False]], [[7, 1]]):
            with self.assertRaises(ValueError):
                list(admission_observations.rooms([(v, dict(sample, search=bad))], arrivals))
        for invalid in (dict(reason='bad'), dict(returning=0), dict(following={'birth': 3}), dict(active=3)):
            with self.assertRaises(ValueError):
                list(admission_observations.rooms([(v, {**sample, **invalid})]))

    def test_writer_comparison_keeps_every_refusal_and_detects_a_third_pass(self):
        from listener_overlap import Visit
        visit = Visit(1, 'birth', 1, 30, 22, 19, 8, 201, {}, {}, None, [])
        placed = dict(width=2, queued=True, passed=2, skipped=1, nearHead=True, near=False)
        rows = list(admission_observations.placements([
            (visit, placed, 1), (visit._replace(status=503, data=0), None, 0)]))
        self.assertEqual([r['visits'] for r in rows], [1, 1])
        self.assertEqual((rows[0]['head_near'], rows[0]['near'], rows[0]['retried_ms']), (1, 0, 19))
        for broken in (None, dict(placed, passed=3), dict(placed, nearHead=False)):
            with self.assertRaises(ValueError):
                list(admission_observations.placements([(visit, broken, 0)]))

    def test_rank_service_avoids_nested_double_counting_and_detects_eviction(self):
        def capture(calls, evictions):
            q = dict(operation='book-rank', toplevel=True, calls=calls, planning=1, execution=calls * 4,
                     hits=300 * calls, custom=0, generic=calls)
            return dict(info=dict(stats_reset=1, dealloc=evictions),
                        queries=[q, dict(q, toplevel=False), dict(q, operation=None)])
        result = parallel_service.rank_statements(capture(1, 0), capture(9, 0))
        self.assertEqual((result['calls'], result['execution'], result['planning']), (8, 32, 0))
        self.assertEqual(parallel_service.price_rank_interval(capture(1, 0), capture(9, 0)), ('complete', result))
        self.assertEqual(parallel_service.price_rank_interval(capture(1, 0), capture(9, 1)), ('evicted', None))
        reset = capture(9, 1)
        reset['info']['stats_reset'] = 2
        with self.assertRaises(ValueError):
            parallel_service.price_rank_interval(capture(1, 0), reset)
        for current in (capture(9, 1), capture(0, 0)):
            with self.assertRaises(ValueError):
                parallel_service.rank_statements(capture(1, 0), current)

    def test_listener_cost_includes_refused_writers_and_closing_tail(self):
        fields = ['listener', 'kind', 'at', 'status', 'command', 'retries', 'bearer', 'data', 'normal',
                  'elapsed', 'queued', 'sqlBusy', 'rejection']
        command = dict(phases_ms={'before_command': 1, 'commit': 4}, elapsed_ms=5)
        success = [1, 'birth', 1999, 201, command, 1, 1, 3, 4, 5, 0, 2, None]
        denied = [1, 'birth', 1000, 503, command, 0, 1, 0, 0, 5, 1, 0, 'normal/entry/lane_queue_full']
        trace = dict(fields=fields, rows=[success, denied, [2, 'birth', 2000, *success[3:]],
                                         [1, 'linked', 1000, *success[3:]], [1, 'next', 1001, *success[3:]]],
                     listeners=[dict(listener=1, rows=4), dict(listener=2, rows=1)])
        bill = parallel_service.writer_intervals(trace, 2, 1000, 1)
        self.assertEqual((bill[1]['paid'], bill[1]['search'], bill[1]['detail']), (3, 3, 3))
        self.assertEqual((bill[1]['created'], bill[1]['refused'], bill[1]['bearer'], bill[1]['commit']), (1, 1, 2, 4))
        self.assertFalse(bill[2])
        self.assertEqual((bill[1]['clean'], bill[1]['retried'], bill[1]['retried_data']), (0, 1, 3))
        with self.assertRaises(ValueError):
            parallel_service.writer_intervals(trace, 2, 1000, 1, Counter())
        parts = Counter()
        capture = {**trace, 'fields': [*fields, 'conflicts'], 'rows': [[*row, None] for row in trace['rows']]}
        site = dict(count=1, data=2)
        capture['rows'][0][-1] = {'dependency/commit': site}
        parallel_service.writer_intervals(capture, 2, 1000, 1, parts)
        self.assertEqual(parts[(201, 'dependency', 'commit'), 'data'], 2)
        for update in ({'data': 4}, {'data': -1}, {'data': 0, 'count': 2}):
            site.update(update)
            with self.assertRaises(ValueError):
                parallel_service.writer_intervals(capture, 2, 1000, 1, Counter())
        with self.assertRaises(ValueError):
            parallel_service.writer_intervals(trace, 1, 1000, 1)
        with self.assertRaises(ValueError):
            parallel_service.writer_intervals(dict(trace, rows=trace['rows'][:-1]), 2, 1000, 1)
        command['elapsed_ms'] += 1
        with self.assertRaises(ValueError):
            parallel_service.writer_intervals(trace, 2, 1000, 1)

    def test_only_complete_isolated_costs_can_size_active_grants(self):
        arm = dict(profile='create-only', births=100, relation_sessions=0, drained=1, stable=1)
        owners = ['subject', 'discovery', 'semantic_links', 'semantic_subject_page_publication', 'other']
        rows = [dict(owner=k, active=1, page=.5, transport=4, ready=2, span_ms=1000) for k in owners]
        bill = parallel_service.grant_bill(arm, rows, 800)
        self.assertEqual((bill['grants_100'], bill['pair_100'], bill['worker_cpu_ms']), (7.5, 3, 8))
        for change in (dict(drained=0), dict(stable=0)):
            incomplete = parallel_service.grant_bill({**arm, **change}, rows, 800)
            self.assertEqual((incomplete['grant_ms'], incomplete['grants_100'], incomplete['pair_100']), (75, '', ''))
        for change in (dict(profile='book-journey'), dict(relation_sessions=7), dict(births=0)):
            with self.assertRaises(ValueError):
                parallel_service.grant_bill({**arm, **change}, rows, 800)
        for invalid in (rows[1:], rows + rows[-1:], rows[:-1] + [{**rows[-1], 'span_ms': 950}]):
            with self.assertRaises(ValueError):
                parallel_service.grant_bill(arm, invalid, 800)

    def test_relay_occupancy_includes_unfinished_grants_and_excludes_parked_time(self):
        def sample(t, active, entered, ms):
            return dict(time=t, grants={
                'subject/active': dict(count=active, peak=1, entered=entered, ms=ms),
                'subject/transport': dict(count=1-active, peak=1, entered=1, ms=1000-ms),
            })
        series = [sample(0, 1, 1, 0), sample(1000, 1, 0, 1000), sample(2000, 0, 0, 500)]
        row, = parallel_service.occupied(series, 11, 1983)
        self.assertEqual((row['active'], row['transport'], row['span_ms']), (.75, .25, 2000))
        series[-1]['grants']['subject/active']['peak'] = 2
        with self.assertRaises(ValueError):
            list(parallel_service.occupied(series, 0, 2000))
        del series[-1]['grants']['subject/active']
        with self.assertRaises(ValueError):
            list(parallel_service.occupied(series, 0, 2000))

    def test_parallel_command_rate_uses_commits_and_requires_the_reverse(self):
        rows = [dict(mode=m, round=i, width=w, count=10, committed=9, failed=1, retries=12,
                     elapsedMs=500, p50=5, p95=20, wal=7000, phaseMs=dict(commit=100))
                for i in (0, 1) for w in ((1, 2, 4, 8) if not i else (8, 4, 2, 1))
                for m in (('expanded', 'envelope') if not i else ('envelope', 'expanded'))]
        result = list(parallel_service.command_trials('trial', rows))
        self.assertEqual((len(result), result[0]['committed_s'], result[0]['total_cpu_ms']), (16, 18, ''))
        with self.assertRaises(ValueError):
            list(parallel_service.command_trials('trial', rows[:-1]))
        rows[-1]['background'] = 1
        with self.assertRaises(ValueError):
            list(parallel_service.command_trials('trial', rows))

    def test_pressure_separates_file_reclaim_from_stall_and_rejects_a_reset(self):
        def sample(i, count):
            memory = dict(anon=2**21, file=(3 - i) * 2**20, kernel=0, pgscan=count,
                          pgmajfault=1, workingset_refault_file=count)
            stalls = {k: dict(some=i * 10000, full=0) for k in ('cpu', 'memory', 'io')}
            return dict(time=i * 1000, resources=dict(current=5 * 2**20, stallUs=stalls,
                        total=memory, application=memory, postgres=memory))

        rows = [sample(i, i * 64) for i in range(3)]
        result = capacity_service.pressure(rows, 1, 1999)
        self.assertEqual(result['total_file_mib'], 3)
        self.assertEqual(result['postgres_pgscan'], 128)
        self.assertEqual(result['memory_some_pct'], 1)
        self.assertEqual(result['memory_full_pct'], 0)
        with self.assertRaises(ValueError):
            capacity_service.pressure([rows[0], sample(1, 129), rows[2]], 0, 2000)
        del rows[1]['resources']['stallUs']['memory']
        with self.assertRaises(ValueError):
            capacity_service.pressure(rows, 0, 2000)

    def test_write_screen_uses_all_commits_and_each_drain_in_the_same_series(self):
        def row(offer, n, ms, cpu):
            return dict(series='combined', listeners=2, sessions=40, pool_policy='shared', worker_sessions=10,
                        relation_sessions=0, writers=100, buffers='256MB', statements=0,
                        seconds=20, collector='inline', profile='create-only', drained=1,
                        stable=1, births=n, units=n, through_ms=ms, rate=offer, total_cpu_ms=cpu,
                        application_cpu_ms=cpu / 4, postgres_cpu_ms=cpu / 2, remaining_cpu_ms=cpu / 4)

        a, b = row(15, 240, 24000, 36000), row(105, 1200, 30000, 90000)
        total, app, db, other = capacity_service.write_screen(a, b)
        self.assertEqual((total['low_per_s'], total['high_per_s']), (10, 40))
        self.assertEqual((total['cpu_ms_per_birth'], total['constant_cores'], total['cores_at_100']),
                         (50, 1, 6))
        self.assertEqual(sum(c['cores_at_100'] for c in (app, db, other)), 6)
        for changed in (dict(series='wrong'), dict(profile='book-journey'), dict(drained=0),
                        dict(units=1199), dict(stable=0), dict(sessions=16), dict(pool_policy='separate'),
                        dict(writers=240), dict(worker_sessions=16), dict(relation_sessions=4), dict(through_ms=120000)):
            with self.assertRaises(ValueError):
                list(capacity_service.write_screen(a, {**b, **changed}))

    def test_cpu_ledger_never_double_counts_children_or_hides_a_reset(self):
        def point(t, total, app, pg):
            return dict(time=t, cpuUs=dict(total=total, application=app, postgres=pg))
        rows = [point(100, 501, 200, 100), point(600, 802, 300, 200), point(1100, 1201, 400, 400)]
        self.assertEqual(capacity_service.service(rows, 110, 990),
                         ((-10, 110), 1000, dict(total=700, application=200, postgres=300, remaining=200)))
        for middle in (point(600, 803, 199, 180), dict(time=600), point(99, 501, 201, 101)):
            with self.assertRaises(ValueError):
                capacity_service.service([rows[0], middle, rows[-1]], 100, 1100)
        with self.assertRaises(ValueError):
            capacity_service.service(rows, 100, 3000)
        with self.assertRaises(ValueError):
            capacity_service.service([rows[0], point(1100, 501, 201, 101)], 100, 1100)

    def test_quantity_cannot_explain_a_higher_per_call_charge_or_a_missing_switch(self):
        # A change to the number of cheap rollbacks need not explain an
        # increase in statement time. Retain both contributions with signs.
        quantity, duration = repair_routing.split(4, 4, 2, 6)
        self.assertEqual((quantity, duration), (-4, 6))
        self.assertEqual(repair_routing.split(2, 6, 4, 4), (4, -6))
        self.assertEqual(repair_routing.split(0, 0, 4, 8), (8, 0))
        with self.assertRaises(ValueError):
            repair_routing.split(0, 2, 4, 8)
        common = {key: 1 for key in repair_routing.CONTROLS}
        arms = [dict(**common, rate=105, stable=1, drained=1,
                     proof=dict(order='BAAB', index=i, width=n))
                for i, n in enumerate((None, 16, 4, 4, 16))]
        repair_routing.check_order(arms, 'BAAB')
        for last in ([], [arms[1]], [dict(arms[4], rate=100)], [dict(arms[4], drained=0)]):
            with self.assertRaises(ValueError):
                repair_routing.check_order(arms[:4] + last, 'BAAB')

    def test_publisher_charges_only_whole_intervals_and_detects_restarts(self):
        def sample(t, cpu):
            return dict(time=t, usage=dict(user=cpu, system=500),
                        observations={'subject/sql': dict(calls=2, ms=9, conflicts=1),
                                      'discovery/bulk': dict(calls=1, ms=2)})
        rows = [sample(t, t) for t in (1000, 2000, 3000, 4000)]
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'publisher.ndjson'
            path.write_text(''.join(json.dumps(r) + '\n' for r in rows) + '{"time":')
            points = publication_work.snapshots(path)
        result = publication_work.publisher(points, 1020, 2910)
        self.assertEqual((result['start_error_ms'], result['end_error_ms']), (-20, 90))
        self.assertEqual((result['sql'], result['conflicts'], result['engine']), (4, 2, 2))
        self.assertEqual((result['worker_cpu_ms'], result['sampled_s']), (2, 2))
        # Charge a failed commit as well as an earlier statement failure.
        # The coarser relay SQL category used to hide competing receivers.
        for lane in ('semantic_links', 'semantic_subject_page_publication', 'effects'):
            points[2]['observations'][lane + '/commit'] = dict(calls=1, ms=3, conflicts=1)
        parts = Counter()
        split = publication_work.publisher(points, 1020, 2910, parts=parts)
        self.assertEqual(parts['subject', 'sql', 'ms'], 18)
        self.assertEqual(parts['links', 'commit', 'ms'], 3)
        self.assertEqual(parts['page', 'commit', 'conflicts'], 1)
        self.assertEqual((split['relay_sql'], split['conflicts']), (3, 5))
        self.assertEqual([split[role + '_conflicts'] for role in
                          ('subject', 'discovery', 'links', 'page', 'other')], [2, 0, 1, 1, 1])
        # A sample without attribution cannot certify zero authority conflicts.
        with self.assertRaises(ValueError):
            publication_work.publisher(points, 1020, 2910, Counter())
        for point in points[1:3]:
            point['observations']['subject/sql']['sites'] = {'concurrent/authority': 1}
            for kind, charges in point['observations'].items():
                if kind.endswith('/commit'):
                    charges['sites'] = {'dependency/commit': 1}
        sites = Counter()
        publication_work.publisher(points, 1020, 2910, sites)
        self.assertEqual(sum(sites.values()), 5)
        self.assertEqual(sites['subject', 'concurrent', 'authority'], 2)
        self.assertEqual(sites['links', 'dependency', 'commit'], 1)
        points[2]['observations']['semantic_links/commit']['sites'] = {'dependency/inbound': 1}
        with self.assertRaises(ValueError):
            publication_work.publisher(points, 1020, 2910, Counter())
        points[2]['observations']['semantic_links/commit']['conflicts'] = 2
        with self.assertRaises(ValueError):
            publication_work.publisher(points, 1020, 2910)
        points[2] = sample(3000, 3000)
        with self.assertRaises(ValueError):
            publication_work.publisher(points, 1020, 6500)
        points[1] = sample(2000, 800)
        with self.assertRaises(ValueError):
            publication_work.publisher(points, 1020, 2910)

    def test_unbalanced_actions_cannot_pay_for_missing_writes(self):
        timely = {'subject': 12_105, 'search': 2_208}
        self.assertEqual(window_service.fixed_mix(timely, 320, 20), 160)
        self.assertEqual(window_service.fixed_mix({'subject': 750, 'search': 150}, 100, 1), 1000)
        self.assertEqual(window_service.fixed_mix({'subject': 750, 'search': 0}, 100, 1), 0)

    def test_publication_and_on_time_receipts_must_belong_to_the_same_original(self):
        self.assertEqual(window_service.acknowledged(546, 452, 551), (447, 452))
        self.assertEqual(window_service.acknowledged(546, 452, 551, 448), (448, 448))
        self.assertEqual(window_service.acknowledged(320, 323, 323), (320, 320))
        with self.assertRaises(ValueError):
            window_service.acknowledged(546, 452, 551, 446)
        with self.assertRaises(ValueError):
            window_service.acknowledged(550, 552, 551)

    @classmethod
    def setUpClass(cls):
        cls.table = sample_table()

    def test_charge_shared_name_coverage_before_avoiding_any_repairs(self):
        self.assertEqual(discovery_scope.savings(0)["edges"], -8192)
        self.assertEqual(discovery_scope.savings(1)["edges"], 32768)
        self.assertEqual(discovery_scope.savings(4), {
            "enrollments": 1238, "scans": 428, "acknowledgements": 684, "edges": 155648,
        })
        self.assertEqual(discovery_scope.savings(4, 16)["enrollments"], 1264)
        self.assertEqual(discovery_scope.readers(inventory=225, extra=480)["required_closes"], 405)
        with self.assertRaises(ValueError):
            discovery_scope.savings(-1)

    def test_contexts_survive_the_last_lease_on_each_older_generation(self):
        self.assertEqual(discovery_scope.readers(inventory=2, extra=720)["required_closes"], 422)
        self.assertEqual(discovery_scope.readers(inventory=2, extra=1800)["required_closes"], 1502)
        self.assertEqual(discovery_scope.generations(spacing_ms=1000), {
            "peak": 303, "fits": False, "minimum_spacing_ms": 1011,
        })
        self.assertTrue(discovery_scope.generations(spacing_ms=1011)["fits"])
        self.assertFalse(discovery_scope.generations(spacing_ms=2000, simultaneous=2)["fits"])
        self.assertIsNone(discovery_scope.generations(spacing_ms=2000, inventory=299)["minimum_spacing_ms"])

    def test_stock_prices_fail_at_higher_offers(self):
        with (HERE / "offer_pressure.csv").open() as ledger:
            rows = list(csv.DictReader(ledger))
        offers = offer_screen.read(rows)
        with (HERE / "offer_stages.csv").open() as ledger:
            steps = list(csv.DictReader(ledger))
        self.assertEqual(sum(int(v["stock_final_unproved"]) for v in steps), 113)
        self.assertEqual([int(v["restart_before_cutoff"]) for v in steps], [4, 35, 66])
        self.assertEqual(sum(int(v["restart_first_under_100"]) for v in steps), 0)
        self.assertEqual(sum(int(v["offered"]) for v in rows), 4000)
        self.assertEqual(sum(int(v["failed"]) for v in rows), 796)
        middle = offer_screen.screen(offers["middle"], offers["low"])
        upper = offer_screen.screen(offers["upper"], offers["low"])
        self.assertAlmostEqual(middle["relative_error_pct"], -44.83, places=2)
        self.assertAlmostEqual(upper["error_slots"], 11.8335, places=4)
        self.assertLess(upper["relative_error_pct"], -77)
        for field, value in (("missing", "1"), ("hold_ms", "nan"), ("seconds", "21"), ("failed", "-1")):
            with self.assertRaises(ValueError):
                offer_screen.read([{**rows[0], field: value}, *rows[1:]])
        for bad in (rows[1:], rows + [rows[0]]):
            with self.assertRaises(ValueError):
                offer_screen.read(bad)

    def test_order_tracks_mounted_profile(self):
        source = (HERE.parents[3] / "scripts/performance/mixed-api.js").read_text()
        slots = re.search(r"const capacitySlots =\s*'([^']+)';", source).group(1).split()
        codes = {"subject": "D", "search": "S", "create": "C"}
        self.assertEqual("".join(codes[key] for key in slots), ORDER)
        self.assertEqual(mix(TARGET), (900, 300, 100))
        self.assertEqual(mix((0, 1, 0)), (1, 2, 0))

    def test_every_original_and_queue_are_separate(self):
        row = current(self.table["candidate"])
        self.assertAlmostEqual(row["normal"], 296.5381, places=4)
        self.assertAlmostEqual(row["observed_slots"], 31.9591, places=4)
        self.assertEqual(row["observed_correct_per_second"], [105.1, 6.8, 1.4])
        self.assertGreater(row["normal_distinct"], row["normal"])
        self.assertEqual(self.table["DS"]["detail"]["missing"], 1)
        self.assertEqual(self.table["DC"]["create"]["late"], 18)

    def test_reduce_clips_occupancy_and_counts_failed_permits(self):
        with tempfile.TemporaryDirectory() as temp:
            arm = Path(temp)
            def write(name, value):
                (arm / (name + ".json")).write_text(json.dumps(value))
            config = dict.fromkeys(("fsync", "synchronous_commit", "full_page_writes"), "on")
            caps = {"permits": 32, "connections": 40, "bearer": 4}
            write("summary", {"caps": caps, "listenerCount": 2, "config": config})
            op = dict(arrivalBudget=dict(offered=4), successful=2, successfulInWindow=1, failed=1)
            report = dict(windowStartMs=100, durationSeconds=1, droppedByK6=0, operations={"subject": op})
            write("report", report)
            def start(at, status, normal=0):
                holds = [["normal", None, None, 2, normal]] if normal else []
                return dict(at=at, status=status, route="detail", leaseMs=5, sql=dict(read=[2, 0]),
                            permits=[*holds, ["bearer", None, None, 0, 9]])
            def node(*rows):
                return {"files": {"request-work.json": {"requests": rows}}}
            write("all-listeners", [node(start(90, 200, 10), start(1090, 200, 30)),
                                    node(start(200, 200), start(300, 503, 7))])
            row, = reduce_arm("run", arm, "D")
            self.assertEqual(row[COUNTERS.index("occupied_ms")], 2 + 8 + 7)
            with (arm / "data.csv").open("w") as stream:
                csv.writer(stream).writerows([COUNTERS, row])
            cell = sample_table(arm / "data.csv")[arm.name]["detail"]
            self.assertEqual([cell[k] for k in ("normal_ms", "error_normal_ms", "bearer_ms")], [30, 7, 18])
            self.assertEqual([cell[k] for k in ("leaders", "http_ok", "late", "missing")], [1, 2, 1, 1])
            write("report", dict(report, droppedByK6=1))
            with self.assertRaises(ValueError):
                list(reduce_arm("run", arm, "D"))

    def test_prices_and_limits(self):
        t = self.table
        base = Scenario(visits=(787.5, 157.5, 105))
        two = inverse(t, base)
        four = inverse(t, replace(base, listeners=4))
        self.assertEqual(two["limiting_resource"], "normal")
        self.assertAlmostEqual(two["ceiling_rps"], 1076.91, places=2)
        self.assertEqual(two["ceiling_rps"], four["ceiling_rps"])
        self.assertLess(four["resources"]["listener"]["load"], two["resources"]["listener"]["load"])
        self.assertFalse(inverse(t, replace(base, listeners=1))["inside"])
        self.assertFalse(inverse(t, replace(base, read_us=250))["inside"])
        self.assertFalse(inverse(t, replace(base, other_pits=275))["inside"])
        self.assertFalse(inverse(t, base, Design(publication_ms=28))["inside"])
        self.assertFalse(inverse(t, base, Design(hot_fraction=1))["inside"])
        threshold = frontier(t, base, "fallback", 1)
        self.assertAlmostEqual(threshold, 0.005951, places=6)
        self.assertFalse(inverse(t, replace(base, fallback=threshold * 1.01))["inside"])
        for change in (dict(imbalance=0.9), dict(read_us=math.nan), dict(visits=(0, 0, 0))):
            with self.assertRaises(ValueError):
                inverse(t, replace(base, **change))

    def test_home_churn_and_writer(self):
        changed = native_screen.changed_home_exposure
        self.assertEqual(changed(0), 0)
        self.assertEqual(changed(1), 0)
        self.assertEqual(changed(5, 0), 0)
        self.assertEqual(changed(5, 1), 0.8)
        self.assertAlmostEqual(changed(6300), 0.489464, places=6)
        for count in (2, 16, 4096):
            expected = sum(1 - (4095 / 4096) ** i for i in range(count)) / count
            self.assertAlmostEqual(changed(count), expected)
        self.assertAlmostEqual(native_screen.hot_writer(105, 0.4, 22), 0.8658, places=4)
        self.assertIsNone(native_screen.hot_writer(0, 0.4, 22))
        self.assertEqual(native_screen.hot_writer(105, 0.4, 22, other_ms=20), 0)

    def test_prices_must_change_with_load(self):
        result = native_screen.summary()
        compact = result["price_scenarios"]["compact_writer"]
        self.assertAlmostEqual(compact["max_ms"], 1.507281, places=6)
        self.assertLess(compact["originals_per_second"], 1000)
        groups = result["held_out"]
        self.assertEqual(len(groups), 6)
        self.assertEqual(sum(abs(v["relative_error"]) > 0.2 for v in groups.values()), 3)
        self.assertAlmostEqual(sum(sum(v["timely_per_second"]) * 20 for v in groups.values()), 10458)

    def test_recovery_and_lifetime(self):
        ctx = context_pressure(6, 60)
        self.assertEqual(ctx["fill_seconds"], 50)
        self.assertEqual(ctx["allowed_lifetime"], 40)
        self.assertIsNone(context_pressure(2, 60)["fill_seconds"])
        self.assertIsNone(recovery(105, 30, 28, 2, 1)["drain_seconds"])
        self.assertAlmostEqual(recovery(105, 30, 14, 2, 1)["drain_seconds"], 83.208, places=3)

    def test_finite_issuer_and_concentrated_fallback(self):
        t = self.table
        short = replay(t, rate=1000, seconds=20, vus=400)
        self.assertTrue(all(not lane["meets_volume"] for lane in short["lanes"].values()))
        even = replay(t)
        burst = replay(t, pattern="clustered")
        fixed = replay(t, fallback=1, residual=0.005)
        self.assertEqual(even["slow_calls"], burst["slow_calls"])
        self.assertEqual(even["calls"], [56700, 18900, 6300])
        self.assertLess(fixed["peak_vus"], 150)
        self.assertEqual(burst["peak_vus"], 150)
        for case in [even, burst, short, fixed]:
            for key in LANES:
                lane = case["lanes"][key]
                self.assertEqual(lane["offered"], lane["timely"] + lane["late"] + lane["failed"] + lane["dropped"])
        self.assertGreater(sum(v["dropped"] for v in burst["lanes"].values()), 5000)
        self.assertTrue(all(v["meets_volume"] for v in fixed["lanes"].values()))
        self.assertEqual(recurring_peaks(t)["per_listener_peak"], [13, 13])
        self.assertFalse(recurring_peaks(t, rate=2000)["permits_sufficient"])

    def test_independent_mixed_visits(self):
        result = shared_demand.summary(shared_demand.load())
        latest = result["profiles"][shared_demand.CURRENT]
        self.assertEqual(latest["offered"], 588)
        self.assertEqual(latest["late"], 79)
        self.assertLess(latest["statements"]["max_error_percent"], 0.07)
        self.assertGreater(latest["process_cpu_ms"]["max_error_percent"], 100)
        self.assertLess(result["release_max_error_percent"], 6)


if __name__ == "__main__":
    unittest.main()
