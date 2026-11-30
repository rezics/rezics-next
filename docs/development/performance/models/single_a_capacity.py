"""Reproduce the conditional REZICS single-A resource model offline with Python 3.
The embedded workload contains only public input identities, widths and cost parameters.
Use --full for all counters. Results are model outputs. No network or databases are opened.
"""
from collections import Counter, defaultdict, deque
from dataclasses import dataclass, field
from heapq import heappop, heappush
from itertools import count
from math import ceil
import hashlib
import json

# Public inputs checked against the original four-process A return.
TITLES = [
    ('01a2030e-8f4c-7592-bd6e-c91211bbf4f5', 1),
    ('01a20313-e1f0-7351-b290-653171338a48', 1),
    ('01a20316-a560-76a9-acf8-d944d40e1f2c', 1),
    ('01a20310-6936-7689-8d2c-42e9c90ce807', 2),
    ('01a2030e-a6a2-72ae-b69e-92dfbeb0fb43', 1),
    ('01a2030e-e6c5-72b6-8f21-f882693e834d', 1),
    ('01a20311-e397-7199-8fbf-1986ad1e2d84', 2),
    ('01a2030d-cc8a-715e-bd87-76f4cef9b851', 1),
    ('01a20339-52ba-705c-918d-03f8d216b2bf', 1),
    ('01a20312-a386-7307-9813-28a5edf28ece', 1),
    ('01a20312-783a-7015-bb88-d18424df1dc0', 1),
    ('01a20314-596a-74ed-85b0-ccdf39d7616e', 3),
    ('01a20314-a29c-7139-85f8-e99728807c7c', 1),
    ('01a20315-e93a-74ad-a27d-4534f4427c80', 1),
    ('01a20314-c3fd-7556-81b8-ad16714c17a6', 5),
    ('01a2030d-90a7-7487-8541-e2402321a27c', 3),
    ('01a2030e-fa5a-7584-bb29-a4aa3e9204d3', 1),
    ('01a20317-a750-70bc-a6cb-b6efa46e782a', 1),
    ('01a20315-821c-7282-93a4-d85022389baf', 2),
    ('01a20316-d812-7763-a078-4b84d860cdb0', 1),
    ('01a20318-6e15-735a-a867-5441b8e181fa', 1),
    ('01a20313-c242-7135-8a8a-5cec2026e138', 1),
    ('01a20312-0184-74c7-b6a2-7b060f320f72', 1),
    ('01a20315-929f-7016-9d5c-622f89aff9a4', 1),
    ('01a20314-d48b-760e-8ca3-8edfb7fbf319', 2),
    ('01a20318-6859-72af-9cd8-c1a036bd7f82', 2),
    ('01a20310-4f55-71c3-8c3f-47e9da478323', 1),
    ('01a20315-d845-773e-9fd1-05bb762c5afb', 11),
    ('01a20315-5a4e-710d-b0d1-7c1d0866d6c8', 1),
    ('01a20312-748c-748a-b7d7-0c6168c46b13', 2),
    ('01a20310-2dad-7235-99da-f1bf70143bbe', 1),
    ('01a20318-7dda-7036-8fa5-cd21a506eacd', 1),
    ('01a20315-66f2-74ec-b663-00e6a181d004', 1),
    ('01a20312-ded2-71c5-b9e2-98d6e415b666', 2),
    ('01a20317-916d-7464-b722-11dd8307aa50', 1),
    ('01a20312-1067-71cf-8689-8d7f6392acfc', 1),
    ('01a2030e-e1a5-75db-916e-02e87176e048', 1),
    ('01a20313-44a0-76ae-9895-99626f0e9b0c', 1),
    ('01a20312-a5ee-7755-a0ed-a17ea1d453ce', 1),
    ('01a2030f-98e2-7003-9458-0d7f47ad069f', 1),
    ('01a2030f-e380-7196-9720-2c24d355d12f', 1),
    ('01a20318-2ea3-7607-8934-1250853d17a7', 1),
    ('01a20313-6b2c-76e5-9809-81dd2b1fc925', 1),
    ('01a2030d-bb46-779b-bf37-a6de8af08baa', 1),
    ('01a20318-ca3c-745e-9b1f-0eb7737c2f4e', 1),
    ('01a2030e-6d06-71d9-ab3f-4985702d5bec', 2),
    ('01a2030f-bc17-70b1-8488-6f4021b8201a', 1),
    ('01a20310-4bfa-74b3-85f9-8b1074f0b1d1', 1),
    ('01a2030f-3aa5-7377-bb0c-68eca64d12b6', 2),
    ('01a20317-9dc8-73ec-b860-b0c9e0c86496', 4),
    ('01a20318-260e-771f-9937-2d68ac6fb3a8', 1),
    ('01a20315-3b13-779d-a8c7-b9d16abddd78', 1),
    ('01a20313-dcd8-705c-8629-4ec7d6485ef0', 1),
    ('01a20310-0480-77c0-9b4c-ca1fb1674a10', 2),
    ('01a20317-bcc4-71ae-9ea9-3d73d284b8e1', 1),
    ('01a20317-b847-7122-8d35-ed7458bd789b', 1),
    ('01a20310-e184-7352-9571-95baf8817b24', 1),
    ('01a20315-02cb-768d-aa13-bee0f4b488b7', 1),
    ('01a20312-407d-74aa-9af5-204dec805713', 1),
    ('01a20313-fd2e-723d-83c7-1b477b2bab0c', 1),
    ('01a2030d-ba9c-777d-8360-41f347d41a0d', 1),
    ('01a2030d-b82c-759c-b1ff-8d16a3167c01', 1),
    ('01a20318-0e64-76db-be8a-4d4defc7b7bc', 2),
    ('01a20312-11fc-726f-9030-9bd294bc177b', 1),
    ('01a20311-5ae4-726f-9502-0f2d02c17871', 1),
    ('01a20315-e692-7716-9c4e-96bada333b83', 1),
    ('01a20317-d629-7398-bd32-95bbb16242f2', 1),
    ('01a20311-2cd0-7746-a02c-a1bae501434b', 2),
    ('01a2030f-207f-71da-9393-7db5dec47cfb', 1),
    ('01a20314-f442-7157-b51c-b7db3dc21219', 1),
    ('01a2030e-88c7-74c8-b11f-054656976c74', 1),
    ('01a20314-5b1e-73b7-a1b1-d6b704da3a61', 8),
]
SCPU = {'http': 50.28, 'authority': 0.57, 'pg': 49.02, 'os': 38.66}
DETAIL_COVERAGE = {'selected_scalar_indices': [8, 9, 11, 27, 32, 37, 48, 52, 58], 'positive_global_links_indices': [8, 27, 32]}
ISSUER_ORDER = ['subject', 'subject', 'subject', 'search', 'subject', 'subject', 'create', 'subject', 'subject', 'search', 'subject', 'subject', 'subject', 'subject', 'search', 'subject', 'create', 'subject', 'subject', 'subject']

@dataclass(frozen=True)
class Prices:
    # A candidate physical service curve for ONE queue on the single mixed device.
    read_page_us: int = 35  # complete 8 KiB random transfer, including the command
    write_page_us: int = 79  # 8 KiB heap, checkpoint, index or maintenance write
    wal_page_us: int = 79  # one 8 KiB sequential WAL equivalent
    durable_flush_us: int = 220  # barrier service in the same FIFO
    registry_reads: int = 12  # cold pages / 100 ms physical refresh, before reader becomes visible
    registry_base_us: int = 1000
    changed_occurrence_us: int = 40
    predicate_per_old_and_new_image_us: int = 10
    max_changed_per_book: int = 3
    source_to_registry_slack_pages: int = 2
    root_write_pages: int = 1
    selected_titles: int = 70
    detail_factor_pages: int = 1
    detail_hits_per_100: int = 94
    detail_coverage: str = "ninety-four-percent"
    offered_rate: int = 1000
    visibility_probe: bool = False
    probe_families: tuple = ("Subject","Discovery")
    span_ms: int = 4800
    calendar: str = "clustered"
    audit_cycles: bool = False
    period_ms: int = 4800  # 10 complete rank rotations; 480 independent durable Books
    active_ms: int = 4450  # per-period clustered arrivals, then an explicitly verified drain gap
    burst_bin_ms: int = 4
    cold_extra: int = 0  # extra physical descent pages per selected point seek in both phases
    hot_mode: str = "two-of-five"
    live_registry: str = "coupled"  # alternative: new reader already live, exact fallback during rebuilding
    retry: bool = True
    late_change_interval: int = 240  # full exact restart if closing discovers lost applicability
    transfer_historical_relay: bool = False
    # These reservations are continuously unavailable to modeled route work.
    common_cpu_cores: int = 1
    protected_fg_permits_per_replica: int = 1
    protected_fg_sessions_per_replica: int = 1
    protected_worker_sessions: int = 2


@dataclass
class Resource:
    capacity: int
    cutoff: int
    in_window_us: int = 0
    held: int = 0
    high: int = 0
    max_queue: int = 0
    waiting: deque = field(default_factory=deque)
    occupied_us: int = 0
    queued_us: int = 0
    marked: int = 0
    holders: Counter = field(default_factory=Counter)

    def mark(self, now):
        elapsed = now - self.marked
        self.in_window_us += self.held * (min(now,self.cutoff)-min(self.marked,self.cutoff))
        self.occupied_us += self.held * elapsed
        self.queued_us += len(self.waiting) * elapsed
        self.marked = now


class Clock:
    def __init__(self,cutoff):
        self.now = 0
        self.cutoff = cutoff
        self.seq = count()
        self.events = []
        self.resources = {}
        self.busy = Counter()
        self.names = {}
        self.active = {}
        self.period = 0
        self.samples = {}
        self.traces = defaultdict(hashlib.sha256)
        self.sample_state = None
        self.last_state = None
        self.last_trace = None
        self.trace_bytes = bytearray()
        self.state_history=deque(maxlen=4)
        self.trace_history=deque(maxlen=4)

    def resource(self, name, capacity):
        self.resources.setdefault(name, Resource(capacity,self.cutoff))

    def at(self, when, generator, label=None):
        if label is not None:
            self.names[generator] = label
        heappush(self.events, (when, next(self.seq), generator))

    def boundary(self,b):
        ids=lambda gen:(self.names[gen],self.active[gen][0]-b,self.active[gen][1]) if gen in self.active else (self.names[gen],None,0)
        live=sorted((ids(g) for g in self.active),key=str)
        timers=sorted(((t-b,ids(g)) for t,_,g in self.events if g in self.active or self.names.get(g,"").startswith(("turn/","refresh/"))),key=str)
        resources={k:{"holders":sorted(((ids(g),n) for g,n in r.holders.items()),key=str),
                      "fifo":[ids(g) for g in r.waiting]}
                   for k,r in self.resources.items() if r.held or r.waiting}
        return {"jobs":live,"timers":timers,"resources":resources,"ordinary":self.sample_state(b)}

    def run(self):
        boundary=self.period
        while self.events:
            if self.period:
                while self.events[0][0] >= boundary:
                    state=self.boundary(boundary)
                    digest=hashlib.sha256(json.dumps(state,sort_keys=True,separators=(",",":")).encode()).hexdigest()
                    completed_trace=bytes(self.trace_bytes)
                    self.samples[boundary//self.period]={"sha256":digest,"active_jobs":len(state["jobs"]),
                        "equal_state_lags":[i for i,old in enumerate(reversed(self.state_history),1) if state==old],
                        "equal_trace_lags":[i for i,old in enumerate(reversed(self.trace_history),1) if completed_trace==old],
                        "equals_previous_full_state":state==self.last_state,
                        "equals_previous_event_bytes":completed_trace==self.last_trace,
                        "complete_resource_event_bytes":len(completed_trace),
                        "waiting_fifos":{k:len(v["fifo"]) for k,v in state["resources"].items() if v["fifo"]},
                        "paid":{k:len(v["holders"]) for k,v in state["resources"].items()},
                        "unpublished":len(state["ordinary"]["books"]),
                        "cumulative_paid_us":{k:r.occupied_us+r.held*(boundary-r.marked) for k,r in self.resources.items()
                              if not k.startswith("stripe-") or k=="stripe-0"}}
                    self.last_state,self.last_trace=state,completed_trace
                    self.state_history.append(state)
                    self.trace_history.append(completed_trace)
                    self.trace_bytes.clear()
                    boundary+=self.period
            self.now, _, gen = heappop(self.events)
            if self.period:
                self.active.setdefault(gen,[self.now,0])
            while True:
                try:
                    kind, key = next(gen)
                except StopIteration:
                    self.names.pop(gen,None)
                    self.active.pop(gen,None)
                    break
                if self.period:
                    self.active[gen][1]+=1
                    token=(self.now%self.period,self.names[gen],kind,key)
                    encoded=repr(token).encode()+b"\n"
                    self.traces[self.now//self.period].update(encoded)
                    self.trace_bytes.extend(encoded)
                if kind == "wait":
                    self.at(self.now + key, gen)
                    break
                r = self.resources[key]
                r.mark(self.now)
                if kind == "take":
                    if r.held == r.capacity:
                        r.waiting.append(gen)
                        r.max_queue = max(r.max_queue, len(r.waiting))
                        break
                    r.held += 1
                    r.holders[gen] += 1
                    r.high = max(r.high, r.held)
                else:
                    assert kind == "give" and r.held > 0
                    r.holders[gen] -= 1
                    if not r.holders[gen]:
                        del r.holders[gen]
                    if r.waiting:
                        waiting = r.waiting.popleft()
                        r.holders[waiting] += 1
                        self.at(self.now,waiting)
                    else:
                        r.held -= 1
        for r in self.resources.values():
            r.mark(self.now)
            assert r.held == 0 and not r.waiting


def nearest(v, q):
    return round(sorted(v)[ceil(q * len(v)) - 1] / 1000, 4)


@dataclass(frozen=True)
class Position:
    kind: str
    originals: tuple
    ready: int


class Plant:
    def __init__(self, p):
        self.p = p
        self.t = Clock(p.span_ms*1000)
        t = self.t
        t.resource("cpu", 12 - p.common_cpu_cores)
        t.resource("device", 1)
        t.resource("global-pulse", 1)
        t.resource("dynamic-writers", 4)
        t.resource("worker-db", 10 - p.protected_worker_sessions)
        t.resource("engine-transport", 6)  # proposed bounded external sender slots
        for replica in range(4):
            t.resource(f"permit-{replica}", 8 - p.protected_fg_permits_per_replica)
            t.resource(f"fg-db-{replica}", 10 - p.protected_fg_sessions_per_replica)
        self.counters = Counter()
        self.lat = defaultdict(list)
        self.resource_by_route = defaultdict(Counter)
        self.stream = defaultdict(list)
        self.cp = {lane: defaultdict(int) for lane in ("Subject", "Discovery")}
        self.inflight = {lane: set() for lane in self.cp}
        self.grants = {"Subject": 3, "Discovery": 2}  # four permanently protected competitors
        self.commits = {}
        self.native_commits = {}
        self.birth_home = {}
        self.build_images = 0
        self.probe_results=[]
        self.probe_finished=True
        self.probe_searches=Counter()
        self.max_probe_poll_us=0
        self.probe_family={}
        self.last_position = {}
        self.visible = set()
        self.lane_effect = {lane: {} for lane in self.cp}
        cover = DETAIL_COVERAGE
        self.excluded_detail=set(cover["selected_scalar_indices"])|set(cover["positive_global_links_indices"])
        assert len(self.excluded_detail)==9
        self.admitted = {k for k, _ in sorted(TITLES, key=lambda z: (z[1], z[0]))[:p.selected_titles]}
        self.reader = 0
        self.registry = 0
        self.changed = 0
        self.reader_durations = []
        self.max_lag = dict.fromkeys(self.cp, 0)
        self.max_total_lag = dict.fromkeys(self.cp, 0)
        self.max_issued = Counter()
        self.ready = {lane: [] for lane in self.cp}
        self.in_ready = {lane: set() for lane in self.cp}
        self.pending = {lane: 0 for lane in self.cp}
        self.awaiting_refresh = {lane: {} for lane in self.cp}
        self.last_effect = 0
        self.last_foreground = 0
        self.last_grant_release = 0
        self.control = Counter()
        self.per_home_serial = defaultdict(list)
        self.offered=defaultdict(list)
        self.completions=defaultdict(dict)
        self.refresh_captured={lane:{} for lane in self.cp}

    def cpu(self, owner, op, us):
        self.t.busy["cpu", owner, op] += us
        yield ("take", "cpu")
        yield ("wait", us)
        yield ("give", "cpu")

    def io(self, owner, op, reads=0, writes=0, wal=0, flush=0):
        p = self.p
        counts = (("read-page", reads, p.read_page_us), ("write-page", writes, p.write_page_us),
                  ("wal-page", wal, p.wal_page_us), ("flush", flush, p.durable_flush_us))
        cost = sum(n * price for _, n, price in counts)
        if not cost:
            return
        for kind, n, _ in counts:
            self.counters[owner, kind] += n
        self.t.busy["device", owner, op] += cost
        yield ("take", "device")
        yield ("wait", cost)
        yield ("give", "device")

    def reserve(self, pool, owner, inner):
        yield ("take", pool)
        start = self.t.now
        yield from inner
        self.resource_by_route[owner][pool] += self.t.now - start
        yield ("give", pool)

    def detail(self, i, db):
        owner = "Detail"
        miss = (i % 72 in self.excluded_detail if self.p.detail_coverage=="63-title-structural"
                else i % 100 >= self.p.detail_hits_per_100)
        self.counters[owner, "exact-miss" if miss else "factor-hit"] += 1
        yield from self.cpu(owner, "route-and-key", 450)
        for cut, observe, project in (("primary", 850, 700), ("later-summary", 800, 450)):
            def phase():
                yield from self.cpu(owner, "live-selection-" + cut, observe)
                yield from self.io(owner, "selected-pages-" + cut, reads=self.p.detail_factor_pages*int(cut == "primary") + self.p.cold_extra)
                yield from self.cpu(owner, "render-revision-facts-" + cut, project)
                if miss:
                    # The failed lookup is paid. Reconstruct the full exact owner data at each cut.
                    yield from self.cpu(owner, "exact-miss-" + cut, 4725)
                    yield from self.io(owner, "exact-native-key-range-" + cut, reads=3)
            yield from self.reserve(db, owner, phase())
        yield from self.cpu(owner, "complete-dto-and-send", 800)

    def search(self, i, db):
        owner = "Search"
        key, n = TITLES[i % len(TITLES)]
        yield from self.cpu(owner, "parse-open", 800)
        for cut in ("opening", "closing"):
            # The actual engine reader and current owner evidence are independently obtained on each cut.
            # The absence of a matching, complete root immediately incurs the full exact route.
            generation = self.reader
            ready = self.registry == generation
            late_change = cut == "closing" and self.p.late_change_interval and i % self.p.late_change_interval == 12
            if key not in self.admitted or not ready or late_change:
                yield from self.cpu(owner, "spent-ineligible-probe", 450)
                reason = "registry-absent" if not ready else "changed-predecessor" if late_change else "family-miss"
                self.counters[owner, reason] += 1
                if cut == "closing":
                    self.counters[owner, "late-fallback"] += 1
                yield from self.exact_search(db)
                return
            def observation():
                yield from self.cpu(owner, "live-authority-and-dependencies-" + cut, 950)
                yield from self.cpu(owner, "complete-occurrence-root-" + cut, 700)
                yield from self.io(owner, "root-on-actual-reader-" + cut, reads=1+self.p.cold_extra)
            yield from self.reserve(db, owner, observation())
            yield from self.cpu(owner, "original-scorer-statistics-" + cut, 550)
            yield from self.cpu(owner, "raw-occurrence-score-fields-proofs-" + cut, 900*n)
            yield from self.io(owner, "per-occurrence-" + cut, reads=2*n)
            # One retained reader per observation gives a coherent scorer; handoff does not pin the next cut.
        self.counters[owner, "covered-both-cuts"] += 1
        yield from self.cpu(owner, "full-order-evidence-and-delivery", 700)

    def exact_search(self, db,owner="Search"):
        # Reserve one DB capacity unit across distinct fresh owner transactions; no transaction reuse.
        # Archived CPU categories are transferred as a sensitivity assumption. The modeled waiting is new.
        def whole():
            for cut in ("open", "close"):
                for component in ("http", "authority", "pg", "os"):
                    yield from self.cpu(owner, f"full-{component}-{cut}", round(500*SCPU[component]))
                yield from self.io(owner, "full-exact-cold", reads=32)
                yield ("wait", 46000)  # assumed unheld-CPU wall; reserved FG session and permit remain occupied
        yield from self.reserve(db, owner, whole())

    def create(self, i, home, db):
        owner = "Create"

        def prepare():
            start = self.t.now
            yield from self.cpu(owner, "immutable-prepare", 3000)
            # A second short borrow overlaps the first, but its two session-ms still count.
            yield from self.reserve(db, owner, iter([("wait", 2000)]))
            yield from self.cpu(owner, "spent-probes-and-contingency", 2000)
            yield ("wait", max(0, 11000 - (self.t.now-start)))
        yield from self.reserve(db, owner, prepare())

        slot=i%480
        if i<0:
            local_ix=20
        elif self.p.hot_mode=="two-of-five":
            local_ix=(slot//5)*2+int(slot%5==2) if home==0 else (slot//5)*3+{1:0,3:1,4:2}[slot%5]
        else:
            local_ix=slot if home==0 or self.p.hot_mode=="dispersed" else slot-192
        fallback = local_ix % 100 == 50
        failed = self.p.retry and local_ix % 100 in range(55,60)
        serial_us = 40000 if fallback else 18000 if home == 0 else 28000
        gate = f"stripe-{home%64}"
        self.t.resource(gate, 1)

        def tx():
            if failed:
                self.counters[owner, "failed-attempt"] += 1
                before = self.t.now
                yield from self.cpu(owner, "aborted-complete-attempt", 9000)
                yield from self.io(owner, "aborted-before-retake", reads=1, writes=1, wal=1)
                yield ("wait", max(0,serial_us-(self.t.now-before)))
            before = self.t.now
            yield from self.cpu(owner, "fresh-authority-and-guard", 1100)
            yield from self.cpu(owner, "all-aliases-and-digest", 700)
            yield from self.io(owner, "keyed-proof-and-reservation", reads=2+self.p.cold_extra)
            yield from self.cpu(owner, "canonical-closure", 2800)
            yield from self.cpu(owner, "ordered-outbox", 1800)
            for _ in range(5):
                yield from self.reserve("global-pulse",owner,self.cpu(owner,"one-sequence-pulse",60))
            yield from self.cpu(owner, "deferred-check-and-repair", 1500)
            yield from self.cpu(owner, "native-commit", 800)
            if fallback:
                self.counters[owner, "full-stock"] += 1
                yield from self.cpu(owner, "exact-unsupported-receipt-path", 12000)
            yield from self.io(owner, "dirty-data-and-durable-barrier", writes=6, wal=8, flush=1)
            # Native body plus COMMIT and turnover. CPU/device contention above this floor remains charged.
            yield ("wait", max(0,serial_us-(self.t.now-before)))
            self.native_commits[i] = self.t.now
            self.birth_home[i]=home
            self.changed += self.p.max_changed_per_book
            self.publish(home, [Position("birth", (i,), self.t.now)])

        # A stable home-to-stripe map is physical serialization, even across distinct homes.
        # Park before taking the dynamic writer and data lease. Stripe wait for a slot is charged.
        def protected():
            begin = self.t.now
            yield from self.reserve("dynamic-writers",owner,self.reserve(db,owner,tx()))
            self.per_home_serial["hot" if home == 0 else "dispersed"].append(self.t.now-begin)
            self.control["all-on-hot-stripe"] += int(home % 64 == 0)
        yield from self.reserve(gate,owner,protected())
        yield from self.cpu(owner, "receipt-and-send", 2000)

    def http(self, owner, i, home=0):
        start = self.t.now
        rep = i % 4
        db = f"fg-db-{rep}"
        if owner == "Detail":
            work = self.detail(i, db)
        elif owner == "Search":
            work = self.search(i, db)
        else:
            work = self.create(i, home, db)
        yield from self.reserve(f"permit-{rep}", owner, work)
        self.lat[owner].append(self.t.now-start)
        self.completions[owner][i]=self.t.now
        self.last_foreground = max(self.last_foreground, self.t.now)
        if owner == "Create":
            self.commits[i] = self.t.now
            assert self.native_commits[i] <= self.t.now

    def queue_home(self, lane, home):
        if home in self.inflight[lane] or home in self.in_ready[lane]:
            return
        cp = self.cp[lane][home]
        if cp < len(self.stream[home]):
            head = self.stream[home][cp]
            self.in_ready[lane].add(home)
            heappush(self.ready[lane], (head.ready, home))

    def publish(self, home, additions):
        self.stream[home].extend(additions)
        for lane in self.cp:
            self.pending[lane] += len(additions)
            self.max_total_lag[lane] = max(self.max_total_lag[lane], self.pending[lane])
            self.max_lag[lane] = max(self.max_lag[lane], len(self.stream[home]) - self.cp[lane][home])
            self.queue_home(lane, home)
        self.wake_relays()

    def wake_relays(self):
        for lane in self.cp:
            while self.ready[lane] and len(self.inflight[lane]) < self.grants[lane]:
                _, home = heappop(self.ready[lane])
                self.in_ready[lane].remove(home)
                self.inflight[lane].add(home)
                self.max_issued[lane] = max(self.max_issued[lane], len(self.inflight[lane]))
                start = self.cp[lane][home]
                end = min(len(self.stream[home]), start + 64)
                assert start < end
                rows=self.stream[home][start:end]
                label="turn/"+repr((lane,home%4096,tuple((r.kind,tuple(i%480 for i in r.originals),r.ready%4800000) for r in rows)))
                self.t.at(self.t.now,self.turn(lane,home,start,end),label)

    def turn(self, lane, home, start, end):
        grant_start = self.t.now
        positions = self.stream[home][start:end]
        births = [row.originals[0] for row in positions if row.kind == "birth"]
        self.counters[lane, "turns"] += 1
        self.counters[lane, "raw-positions"] += len(positions)
        self.counters[lane, "birth-items"] += len(births)
        self.counters[lane, "primary-turns"] += bool(births)
        def apply():
            yield from self.cpu(lane, "indexed-ready-capture", 420 if lane == "Subject" else 300)
            yield from self.cpu(lane, "validate-every-event-and-position", 50*len(positions))
            yield from self.io(lane, "ordered-log-and-independent-cp", reads=1+self.p.cold_extra)
            if births:
                yield from self.cpu(lane, "selected-source-and-typed-engine-item", (890 if lane=="Subject" else 720)*len(births))
                yield from self.io(lane, "source-and-engine-pages", reads=len(births), writes=len(births))
                yield ("take", "engine-transport")
                yield ("wait", (1550 if lane == "Subject" else 1200) + 250*len(births))
                yield ("give", "engine-transport")
                yield from self.cpu(lane, "item-and-shard-verification", 280*len(births))
                yield from self.io(lane, "owner-wal-and-effect-fences", writes=len(births),
                                   wal=(5 if lane=="Subject" else 4)*len(births),flush=8*len(births))
                if self.p.retry and any(i % 480 in (40, 41, 42, 43) for i in births):
                    self.counters[lane, "failed-covered-attempts"] += 1
                    yield from self.cpu(lane, "ambiguous-outcome-and-version-reread", 850)
                    yield from self.io(lane, "retry-item", reads=2,writes=1,wal=1)
                    yield ("wait", 3000)
            yield from self.cpu(lane, "conditional-contiguous-cp-and-marker", 370)
            yield from self.io(lane, "durable-checkpoint", writes=1, wal=1, flush=max(1,len(births)))
        yield from self.reserve("worker-db", lane, apply())
        if self.p.transfer_historical_relay and births:
            # Separate sensitivity, never the price assigned to the joint point.
            transferred = 466729 if lane == "Subject" else 297289
            yield ("wait", max(0, transferred*len(births) - (self.t.now-grant_start)))
        assert self.cp[lane][home] == start
        self.cp[lane][home] = end
        self.pending[lane] -= len(positions)
        if lane == "Subject" and births:
            # Four NEW physical writer positions per primary Subject turn, not four Book copies.
            new_end = len(self.stream[home]) + 4
            for i in births:
                self.last_position[i] = new_end
            self.publish(home, [Position("writer", tuple(births), self.t.now)] * 4)
            self.counters[lane, "generated-writer-positions"] += 4
        for pos in positions:
            if pos.kind == "writer":
                for i in pos.originals:
                    last = self.last_position[i]
                    if start < last <= end and i not in self.lane_effect[lane]:
                        self.awaiting_refresh[lane].setdefault(i, self.t.now)
        self.resource_by_route[lane]["grant"] += self.t.now-grant_start
        self.last_grant_release = max(self.last_grant_release, self.t.now)
        self.inflight[lane].remove(home)
        self.queue_home(lane, home)
        self.wake_relays()

    def probe_poll(self,lane,i,db,pool,limit):
        # The fresh label cannot hit a frozen title. Use a complete stock family query.
        while self.t.now < limit:
            started = self.t.now
            visible=i in self.lane_effect[lane]
            yield from self.reserve(pool,"ProbeSearch",self.exact_search(db,owner="ProbeSearch"))
            self.probe_searches[lane]+=1
            duration = self.t.now - started
            self.max_probe_poll_us = max(self.max_probe_poll_us, duration)
            if duration > 5_000_000 and started + 5_000_000 < limit:
                raise ValueError("Probe exceeded its HTTP deadline. Its retry and cancellation work must be priced.")
            if visible and self.t.now <= limit:
                self.probe_family[lane]=self.t.now
                return
            yield ("wait",min(250000,max(0,limit-self.t.now)))
        self.probe_family[lane]=None

    def probe_loop(self,end):
        i=-1
        while self.t.now<end:
            db="fg-db-0"
            yield from self.reserve("permit-0","ProbeCreate",self.create(i,4095,db))
            ack=self.t.now
            self.commits[i]=ack
            self.probe_family={}
            for lane in self.p.probe_families:
                self.t.at(self.t.now,self.probe_poll(lane,i,db,"permit-0",ack+30000000),f"probe/{lane}/{i}")
            # Only the observer waits here. Each parallel family owns its own network transaction.
            while len(self.probe_family)!=len(self.p.probe_families):
                yield ("wait",100)
            assert all(t is not None for t in self.probe_family.values())
            self.probe_results.append({"id":i,"ack_us":ack,"observed_us":max(self.probe_family.values()),
                                      "family_ms":{lane:(t-ack)/1000 for lane,t in self.probe_family.items()}})
            yield ("wait",5000000)
            i-=1
        self.probe_finished=True

    def refresh(self, lane, tick, end, count_creates):
        # One close-to-visible generation per lane/100 ms. A timer alone cannot certify a reader.
        when = self.t.now
        due = self.awaiting_refresh[lane]
        self.awaiting_refresh[lane] = {}
        self.refresh_captured[lane] = due
        if lane == "Discovery":
            changes = self.changed
            self.build_images = changes
            self.changed = 0
            if self.p.live_registry == "independent":
                self.reader = tick
            yield from self.cpu("Registry", "reader-manifest-and-inverse-inputs",
                                self.p.registry_base_us + self.p.changed_occurrence_us*changes)
            # Complete public match on both old and new bounded images for every enrolled title.
            checks = 2 * changes * self.p.selected_titles
            self.counters["Registry","full-public-predicate-images"] += checks
            yield from self.cpu("Registry", "compiled-old-and-new-membership",
                                self.p.predicate_per_old_and_new_image_us*checks)
            yield from self.io("Registry", "bounded-inputs-and-built-pages",
                               reads=self.p.registry_reads+self.p.source_to_registry_slack_pages,
                               writes=self.p.root_write_pages+ceil(changes/64), wal=1)
            self.reader = self.registry = tick
            self.build_images=0
            self.reader_durations.append(self.t.now-when)
        yield from self.cpu(lane, "engine-refresh-and-verify-visible-versions", 700+90*len(due))
        yield from self.io(lane, "refresh-merge-and-visible-readback", reads=1+ceil(len(due)/8), writes=2)
        for i in due:
            self.lane_effect[lane][i] = self.t.now
            if i in self.lane_effect["Subject"] and i in self.lane_effect["Discovery"]:
                assert i not in self.visible
                self.visible.add(i)
                self.lat["both-public"].append(self.t.now-self.commits[i])
                self.last_effect = self.t.now
        self.refresh_captured[lane] = {}
        next_time = when + 100000
        if self.t.now > next_time:
            self.counters[lane, "overrun-100ms-refresh"] += 1
        next_time = max(next_time, self.t.now)
        if next_time < end or len(self.lane_effect[lane]) < count_creates+len(self.probe_results) or not self.probe_finished:
            self.t.at(next_time,self.refresh(lane,tick+1,end,count_creates),f"refresh/{lane}/{(tick+1)%48}")

    def background_io(self):
        yield from self.io("Other","maintenance-and-competing-wal",reads=12,writes=18,wal=2,flush=2)

    def owner_state(self,boundary):
        born=lambda i:i%480
        streams={}
        for h,rows in self.stream.items():
            base=min(self.cp[lane][h] for lane in self.cp)
            if base==len(rows):
                continue
            streams[h%4096]=([self.cp[lane][h]-base for lane in self.cp],
                 [(r.kind,tuple(born(i) for i in r.originals),r.ready-boundary) for r in rows[base:]])
        books=sorted((born(i),durable-boundary,self.commits[i]-boundary if i in self.commits else None,
                    tuple(self.lane_effect[lane][i]-boundary if i in self.lane_effect[lane] else None for lane in self.cp))
                    for i,durable in self.native_commits.items() if i not in self.visible)
        target_fences=sorted((born(i),self.birth_home[i],self.last_position[i]-len(self.stream[self.birth_home[i]])) for i in self.last_position if i not in self.visible)
        return {"streams":streams,"books":books,"inflight_target_fences":target_fences,"building_images":self.build_images,
                "wake":{lane:sorted((t-boundary,h%4096) for t,h in heap) for lane,heap in self.ready.items()},
                "inflight":{lane:sorted(h%4096 for h in homes) for lane,homes in self.inflight.items()},
                "to_refresh":{lane:sorted((born(i),t-boundary) for i,t in pending.items()) for lane,pending in self.awaiting_refresh.items()},
                "refreshing":{lane:sorted((born(i),t-boundary) for i,t in due.items()) for lane,due in self.refresh_captured.items()},
                "reader_mod_48":self.reader%48,"registry_mod_48":self.registry%48,"changes":self.changed}

    def schedule(self):
        p=self.p
        end=p.span_ms*1000
        if p.audit_cycles:
            self.t.period=p.period_ms*1000
            self.t.sample_state=self.owner_state
        rates={"Detail":750,"Search":150,"Create":100}
        periods={"Detail":3600,"Search":720,"Create":480}
        def offer(owner,i,at):
            slot=i%480
            hot=slot%5 in (0,2) if p.hot_mode=="two-of-five" else slot<192
            h=0 if hot and p.hot_mode!="dispersed" else 1+slot
            self.offered[owner].append(at)
            self.t.at(at,self.http(owner,i,h),f"http/{owner}/{i%periods[owner]}")
        if p.calendar=="issuer":
            raw = ISSUER_ORDER
            names={"subject":"Detail","search":"Search","create":"Create"}
            for ix in range(p.span_ms*p.offered_rate//1000):
                owner=names[raw[ix%len(raw)]]
                offer(owner,len(self.offered[owner]),ix*1000000//p.offered_rate)
        else:
            assert p.span_ms==p.period_ms
            for owner,rate in rates.items():
                qty=rate*p.period_ms//1000
                for i in range(qty):
                    at=(i*p.active_ms*1000//qty)//(p.burst_bin_ms*1000)*(p.burst_bin_ms*1000)
                    offer(owner,i,at)
        totals={o:len(self.offered[o]) for o in rates}
        if p.visibility_probe:
            self.probe_finished=False
            self.t.at(0,self.probe_loop(end),"probe/main")
        for lane,offset in (("Subject",27000),("Discovery",0)):
            self.t.at(offset,self.refresh(lane,1,end,totals["Create"]),f"refresh/{lane}/1")
        for t in range(0,end,50000):
            self.t.at(t,self.background_io(),f"background/{(t//50000)%96}")
        return end,totals

    def solve(self):
        end,totals=self.schedule()
        self.t.run()
        assert all(len(self.lat[o])==n for o,n in totals.items())
        assert len(self.visible)==totals["Create"]+len(self.probe_results)
        assert all(cp[h]==len(stream) for cp in self.cp.values() for h,stream in self.stream.items())
        assert all(not self.inflight[l] and not self.in_ready[l] and self.pending[l]==0 for l in self.cp)
        assert not self.changed and self.reader==self.registry
        assert len(self.native_commits)==len(self.commits)==totals["Create"]+len(self.probe_results)
        assert self.counters["Subject","generated-writer-positions"]==4*self.counters["Subject","primary-turns"]
        assert self.counters["Subject","raw-positions"]==self.counters["Discovery","raw-positions"]
        assert self.counters["Subject","raw-positions"]==totals["Create"]+len(self.probe_results)+self.counters["Subject","generated-writer-positions"]
        out={"originals":totals,"queries_covered_each_cut":self.counters["Search","covered-both-cuts"],
             "counters":{o:{k:n for (own,k),n in sorted(self.counters.items()) if own==o}
                         for o in sorted({key[0] for key in self.counters})},
             "period_ms":self.p.period_ms,"span_ms":self.p.span_ms,"calendar":self.p.calendar,"drained_before_next_period":self.t.now<end,
             "final_event_ms":round(self.t.now/1000,3),"empty_slack_ms":round((end-self.t.now)/1000,3),
             "last_foreground_ms":self.last_foreground/1000,"last_grant_release_ms":self.last_grant_release/1000,
             "last_both_public_ms":self.last_effect/1000,
             "CPU_cores_including_continuous_reserve":self.p.common_cpu_cores+sum(v for (r,_,_),v in self.t.busy.items() if r=="cpu")/end,
             "single_device_occupancy":sum(v for (r,_,_),v in self.t.busy.items() if r=="device")/end,
             "registry_build_max_ms":max(self.reader_durations)/1000,
             "max_total_pending_positions":self.max_total_lag,"max_pending_positions_on_one_home":self.max_lag,
             "max_protected_grants_used":dict(self.max_issued),
             "latency_ms":{k:{"p50":nearest(v,.5),"p95":nearest(v,.95),"p99":nearest(v,.99),"max":max(v)/1000}
                           for k,v in self.lat.items()},
             "mean_occupancy":{k:round(r.occupied_us/end,6) for k,r in self.t.resources.items() if not k.startswith("stripe-") or k=="stripe-0"},
             "max_waiting":{k:r.max_queue for k,r in self.t.resources.items() if not k.startswith("stripe-") or k=="stripe-0"},
             "per_route_resource_ms":{}}
        def grader(postreply_us):
            events=sorted((t,delta) for owner,starts in self.offered.items() for i,start in enumerate(starts)
                          for t,delta in ((start,1),(self.completions[owner][i]+postreply_us,-1)))
            live=peak=0
            for _,delta in events:
                live+=delta
                peak=max(peak,live)
            return {"main_VU_peak":peak,
                    "timely":{o:sum(t+postreply_us<end for t in rows.values()) for o,rows in self.completions.items()}}
        out["postreply_client_grading_sensitivity_ms"]={d:grader(d*1000) for d in (0,1,5,25)}
        out["main_VU_peak_1_active_until_response"]=out["postreply_client_grading_sensitivity_ms"][0]["main_VU_peak"]
        out["publication_intervals"]=[]
        for border in range(10_000_000,end+1,10_000_000):
            since=border-10_000_000
            both={i:max(self.lane_effect[l][i] for l in self.cp) for i in self.visible}
            pending=[t for i,t in self.native_commits.items() if t<border<=both[i]]
            out["publication_intervals"].append({"end_s":border//1_000_000,
                "durables":sum(since<=t<border for t in self.native_commits.values()),
                "Subject_public":sum(since<=t<border for t in self.lane_effect["Subject"].values()),
                "Discovery_public":sum(since<=t<border for t in self.lane_effect["Discovery"].values()),
                "both_public":sum(since<=t<border for t in both.values()),"outstanding_at_cut":len(pending),
                "oldest_durable_waiting_ms":(border-min(pending))/1000 if pending else 0})
        out["visibility_probe"]={"iterations":self.probe_results,"full_stock_family_reads":dict(self.probe_searches)}
        out["strict_window_score"]={owner:{"offered":len(times),"before_exclusive_end":sum(t<end for t in times.values()),
            "late_through_drain":sum(t>=end for t in times.values())} for owner,times in self.completions.items()}
        out["lane_latency_ms"]={lane:{"p95":nearest([t-self.commits[i] for i,t in observed.items()],.95),
             "p99":nearest([t-self.commits[i] for i,t in observed.items()],.99)} for lane,observed in self.lane_effect.items()}
        if self.p.audit_cycles:
            out["wrap_receipts"]={k:dict(v,preceding_resource_trace_sha256=self.t.traces[k-1].hexdigest()) for k,v in self.t.samples.items()}
            out["consecutive_identical_boundaries"]=[k for k,v in self.t.samples.items() if k>1 and v["equals_previous_full_state"]]
            out["consecutive_identical_whole_traces"]=[k for k in self.t.samples if k>1 and self.t.samples[k]["equals_previous_event_bytes"]]
        out["in_window_mean_occupancy"]={k:r.in_window_us/end for k,r in self.t.resources.items() if not k.startswith("stripe-") or k=="stripe-0"}
        period_pairs=[]
        for k,sample in self.t.samples.items():
            for lag in sample["equal_state_lags"]:
                if k>=2*lag+1 and lag in self.t.samples[k-lag]["equal_state_lags"] and all(
                    lag in self.t.samples[j]["equal_trace_lags"] for j in range(k-lag+1,k+1)):
                    period_pairs.append((lag,k))
        if period_pairs:
            lag,to=min(period_pairs)
            left,right=self.t.samples[to-lag],self.t.samples[to]
            b0,b1=(to-lag)*self.t.period,to*self.t.period
            paired={o:sum(b0<=t<b1 for t in per_id.values()) for o,per_id in self.completions.items()}
            paired["durable"]=sum(b0<=t<b1 for t in self.native_commits.values())
            paired.update({lane+"-public":sum(b0<=t<b1 for t in per_id.values()) for lane,per_id in self.lane_effect.items()})
            paired["both-public"]=sum(b0<=max(self.lane_effect[l][i] for l in self.cp)<b1 for i in self.visible)
            out["steady_period"]={"repeating_blocks":lag,"start_ms":b0/1000,"end_ms":b1/1000,"closed_outputs":paired,
                "mean_occupancy":{k:(n-left["cumulative_paid_us"].get(k,0))/(b1-b0) for k,n in right["cumulative_paid_us"].items()},
                "committed_pending_both_at_start_end":[left["unpublished"],right["unpublished"]]}
        out["published_at_end"]={lane:sum(t<end for t in v.values()) for lane,v in self.lane_effect.items()}
        out["both_public_at_end"]=sum(max(self.lane_effect[l][i] for l in self.cp)<end for i in self.visible)
        out["service_price_units"]={"cpu_operation":"core-ms","device":"serialized device-ms","permit":"elapsed permit-ms","fg":"data-session-ms (sum overlapping borrows)","stripe":"exclusive gate-ms","grant":"elapsed lane grant-ms"}
        out["true_home_price_ms"]={name:{"n":len(v),"mean":sum(v)/len(v)/1000,"p99":nearest(v,.99),"max":max(v)/1000} for name,v in self.per_home_serial.items()}
        out["cold_arrivals_on_hot_stripe_per_s"]=(self.control["all-on-hot-stripe"]-len(self.per_home_serial.get("hot",[])))*1000000/end
        out["peak_resource_units"]={k:r.high for k,r in self.t.resources.items() if not k.startswith("stripe-") or k=="stripe-0"}
        out["maximum_active_pending_request_memory_model_bytes"]=(
            sum(min(self.t.resources[f"permit-{r}"].capacity,self.t.resources[f"permit-{r}"].high) for r in range(4))*2*1024*1024
            +sum(self.t.resources[f"permit-{r}"].max_queue for r in range(4))*16*1024
            +sum(self.max_total_lag.values())*4096)
        out["legal_homes_and_history"]={"home_count":len(self.stream),"highest_home":max(self.stream),"durable_originals":len(self.native_commits),"retained_ordered_positions":sum(map(len,self.stream.values()))}
        assert min(self.stream)>=0 and max(self.stream)<4096
        out["device_physical_unit_counts"]={kind:sum(n for (owner,key),n in self.counters.items() if key==kind) for kind in ("read-page","write-page","wal-page","flush")}
        # Auditable accounting: the device and core tickets cover every priced physical service unit.
        assert sum(v for (r,_,_),v in self.t.busy.items() if r=="cpu")==self.t.resources["cpu"].occupied_us
        assert sum(v for (r,_,_),v in self.t.busy.items() if r=="device")==self.t.resources["device"].occupied_us
        for owner in set(self.resource_by_route)|{own for _,own,_ in self.t.busy}:
            n=totals.get(owner,totals["Create"] if owner in self.cp else 1)
            d=out["per_route_resource_ms"][owner]={}
            for pool,total in self.resource_by_route[owner].items():
                name=pool.split("-")[0] if pool.startswith(("permit-","fg-db-","stripe-")) else pool
                d[name]=d.get(name,0)+total/(n*1000)
            for r in ("cpu","device"):
                d[r]=sum(v for (resource,own,_),v in self.t.busy.items() if resource==r and own==owner)/(n*1000)
        out["operation_cpu_ms_per_period"]={o:{name:v/1000 for (kind,owner,name),v in self.t.busy.items() if kind=="cpu" and owner==o}
                                             for o in sorted({own for _,own,_ in self.t.busy})}
        return out



def main():
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--profile", choices=("release", "historical", "steady", "burst"), default="release")
    parser.add_argument("--full", action="store_true", help="show all physical, queue and route observations")
    parser.add_argument("--read-us", type=int, default=35)
    parser.add_argument("--flush-us", type=int, default=220)
    parser.add_argument("--cold-extra", type=int, default=0)
    parser.add_argument("--search-titles", type=int, default=70)
    parser.add_argument("--reader-publication", choices=("coupled", "independent"), default="coupled",
                        help="publish the native reader with its membership proof, or earlier")
    parser.add_argument("--hot-mode", choices=("two-of-five", "frontloaded", "dispersed"),
                        default="two-of-five", help="placement of the true hot-home originals")
    args = parser.parse_args()
    if min(args.read_us,args.flush_us)<=0 or args.cold_extra<0 or not 0<=args.search_titles<=72:
        parser.error("invalid physical price or coverage")
    profiles = {
        "release": dict(calendar="issuer", offered_rate=1050, span_ms=60000, visibility_probe=True),
        "historical": dict(calendar="issuer", offered_rate=1000, span_ms=20000,
                           visibility_probe=True, probe_families=("Subject",)),
        "steady": dict(calendar="issuer", offered_rate=1000, span_ms=43200, audit_cycles=True),
        "burst": dict(calendar="clustered", span_ms=4800),
    }
    prices = Prices(detail_coverage="63-title-structural", selected_titles=args.search_titles,
                    cold_extra=args.cold_extra, read_page_us=args.read_us, durable_flush_us=args.flush_us,
                    live_registry=args.reader_publication, hot_mode=args.hot_mode,
                    **profiles[args.profile])
    result=Plant(prices).solve()
    if args.full:
        print(json.dumps(result,indent=2,sort_keys=True))
        return
    traffic=result["strict_window_score"]
    seconds=result["span_ms"]/1000
    print(json.dumps({"profile":args.profile,"scope":"Conditional single-A model; physical operations and exact native callbacks require matching measurement.",
                      "correct_model_rps":{k:v["before_exclusive_end"]/seconds for k,v in traffic.items()},
                      "total_correct_model_rps":sum(v["before_exclusive_end"] for v in traffic.values())/seconds,
                      "late_through_drain":{k:v["late_through_drain"] for k,v in traffic.items()},
                      "CPU_including_reserve":result["CPU_cores_including_continuous_reserve"],
                      "device_demand":result["single_device_occupancy"],"peak_main_VUs":result.get("main_VU_peak_1_active_until_response"),
                      "both_public_before_end":result.get("both_public_at_end"),"latency_ms":result["latency_ms"],
                      "probe_operations":result.get("visibility_probe",{}).get("full_stock_family_reads"),
                      "steady_period":result.get("steady_period")},indent=2,sort_keys=True))

if __name__ == "__main__":
    main()
