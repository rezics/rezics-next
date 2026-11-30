"""Run the positive-directory issuer with a separately leased SourceRecord observation."""
from collections import Counter, defaultdict
from dataclasses import dataclass, asdict
from hashlib import sha256
from pathlib import Path
import argparse
import json
import sys

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p / "docs/goals/performance.md").is_file())
MODELS = ROOT / "docs/development/performance/models"
sys.path.insert(0, str(MODELS))
from single_a_capacity import Plant, Position, Prices, nearest
from single_a_resident_directory import PositiveDirectory


@dataclass(frozen=True)
class HydrationPrice:
    cpu_us: int = 250  # checkout/BEGIN, routed point query, commit/return, ordered wire leaves together
    pages: int = 1    # additional device reads after cache across all owned points and their homes
    idle_us: int = 100   # non-CPU/non-device round trip while the source lease and HTTP permit are held
    residency: str = "cold"  # residual payload leaf/heap page versus one admitted bounded warm page
    evict_every: int = 0  # additional forced eviction on every Nth attempted Source read
    visible_changes: bool = False
    transient_every: int = 601
    # One family flag on every fifth side mutation. Each event changes one native owner point.
    shared_metadata_of_five: int = 2
    whole_frame_on_metadata: bool = False
    flush_us: int = 250
    tick_ms: int = 60_000
    offered_rate: int = 1050
    external_edits: bool = True
    # The operator claims one bounded native batch and one fresh result/absence per title.
    max_full_retries: int = 3


class Hydrated(PositiveDirectory):
    def __init__(self, h):
        prices = Prices(detail_coverage="63-title-structural", calendar="issuer", offered_rate=h.offered_rate,
                        span_ms=h.tick_ms, visibility_probe=True, durable_flush_us=h.flush_us)
        # Extra mutations have distinct commands, native locks, WAL and outbox positions.
        super().__init__(prices, 0, lookup_us=50)
        self.h = h
        self.metadata = Counter()
        self.hyd = Counter()
        self.checkout = defaultdict(Counter)
        self.declined = set()
        self.seen_initial = Counter()
        # Give every official title a distinct tuple. A shared point is an explicit stress shape.
        self.groups = {i: ("shared" if h.external_edits and i in self.selected else f"tuple-{i}") for i in range(72)}
        self.change_counts = Counter()
        self.metadata_leaves = Counter()
        self.structural_leaves = Counter()
        self.frozen_mismatches = set()
        self.page_cache = {}
        self.peak_buffer_pages = 0
        self.source_visit = 0
        self.source_error = {}
        self.side_durable = {}
        self.side_pending = {l:{} for l in self.cp}
        self.side_visible = {l:{} for l in self.cp}

    def publish(self, home, additions):
        super().publish(home, additions)
        for item in additions:
            if item.kind == "birth":
                i = item.originals[0]
                if self.h.external_edits and i >= 0 and i % 20 == 0:
                    self.t.at(self.t.now, self.edit(i//20), f"source-edit/{i}")

    def edit(self, n):
        key = self.selected[n % len(self.selected)]
        family = ("metadata" if n % 5 < self.h.shared_metadata_of_five
                  else "field-group-or-security" if n % 5 == 4 else "selector")
        # Single-A provisional placement. Shared Source and its distinct home stay physically hot.
        home = 4094 if family == "metadata" else 1000+key
        replica = n % 4
        pool = f"fg-db-{replica}"
        guard = f"stripe-{home%64}"
        self.t.resource(guard, 1)

        def tx():
            # Independent correct active writers/receipt and current authorization are assumed at these prices.
            yield from Plant.cpu(self, "SourceEdit", "owner-current-and-exact-receipt", 1400)
            yield from Plant.io(self, "SourceEdit", "route-current-and-owner-point", reads=2)
            yield from Plant.cpu(self, "SourceEdit", "derive-typed-keys-and-write-outbox", 1100)
            yield from Plant.io(self, "SourceEdit", "data-receipt-version-and-outbox",
                                writes=4, wal=5, flush=1)
            self.change_counts[family] += 1
            if family == "metadata":
                self.metadata["shared"] += 1
                self.metadata_leaves["shared"] += self.h.visible_changes
                if self.h.whole_frame_on_metadata:
                    # One logical raw dependency shared by the 63 frames. No 63 DB writes.
                    for holder in self.selected:
                        self.versions[holder] += 1
            else:
                self.versions[key] += 1
                self.structural_leaves[key] += self.h.visible_changes
                # Conservatively add bounded index-registry work on the three changed occurrences.
                self.changed += self.p.max_changed_per_book
            self.side_durable[n]=self.t.now
            self.publish(home, [Position("source-edit", (n,), self.t.now)])
        inner = self.reserve(pool,"SourceEdit",tx())
        inner = self.reserve("dynamic-writers","SourceEdit",inner)
        inner = self.reserve(guard,"SourceEdit",inner)
        yield from self.reserve(f"permit-{replica}","SourceEdit",inner)

    def turn(self, lane, home, start, end):
        edits=[row.originals[0] for row in self.stream[home][start:end] if row.kind=="source-edit"]
        before=self.t.now
        if edits:
            def effect():
                yield from Plant.cpu(self,lane,"additional-source-document-before-checkpoint",1000*len(edits))
                yield from Plant.io(self,lane,"source-document-and-engine-pages",reads=len(edits),writes=len(edits))
                yield ("take","engine-transport")
                yield ("wait",(1550 if lane=="Subject" else 1200)+250*len(edits))
                yield ("give","engine-transport")
                yield from Plant.cpu(self,lane,"verify-additional-source-effect",280*len(edits))
                yield from Plant.io(self,lane,"additional-source-effect-fences",writes=len(edits),
                                    wal=(5 if lane=="Subject" else 4)*len(edits),flush=8*len(edits))
            yield from self.reserve("worker-db",lane,effect())
            self.resource_by_route[lane]["grant"]+=self.t.now-before
        yield from super().turn(lane,home,start,end)
        for n in edits:
            self.side_pending[lane][n]=self.t.now

    def refresh(self,lane,tick,end,count_creates):
        captured=self.side_pending[lane]
        self.side_pending[lane]={}
        originals=len(self.offered["Create"])
        expected=(originals+19)//20 if self.h.external_edits else 0
        # The native scheduler keeps the normal 100ms timer alive until every extra effect has a readback.
        need_tick=len(self.side_visible[lane])+len(captured)<expected
        if captured:
            yield from Plant.cpu(self,lane,"refresh-readback-of-source-effects",90*len(captured))
            yield from Plant.io(self,lane,"refresh-readback-source-pages",reads=(len(captured)+7)//8)
        yield from super().refresh(lane,tick,end,originals+(1_000_000 if need_tick else 0))
        self.side_visible[lane].update({n:self.t.now for n in captured})

    def lease(self, db, stage, operation):
        queued = self.t.now
        yield ("take", db)
        acquired = self.t.now
        self.checkout[stage]["leases"] += 1
        self.checkout[stage]["queue_us"] += acquired-queued
        yield from operation()
        self.checkout[stage]["held_us"] += self.t.now-acquired
        self.checkout[stage]["max_held_us"] = max(self.checkout[stage]["max_held_us"],self.t.now-acquired)
        self.resource_by_route["Detail"][db] += self.t.now-acquired
        yield ("give", db)

    def selection(self, i, db, state, phase, stock):
        key = i % 72
        def select():
            state[phase] = self.versions[key]
            state["bytes-"+phase] = self.structural_leaves[key]
            if stock:
                yield from Plant.cpu(self,"Detail","stock-restart-"+phase,6750)
                yield from Plant.io(self,"Detail","stock-restart-"+phase,reads=4 if phase=="primary" else 3)
                return
            primary = phase=="primary"
            yield from Plant.cpu(self,"Detail","live-selection-"+phase,850 if primary else 800)
            yield from self.io("Detail","selected-pages-"+phase,reads=int(primary)+self.p.cold_extra)
            yield from Plant.cpu(self,"Detail","render-revision-facts-"+phase,700 if primary else 450)
            if key in self.excluded_detail:
                yield from Plant.cpu(self,"Detail","exact-miss-"+phase,4725)
                yield from Plant.io(self,"Detail","exact-native-key-range-"+phase,reads=3)
        yield from self.lease(db, ("exact-" if stock else "initial-")+phase, select)

    def source(self, i, db, state, reason, transient=False):
        key = i % 72
        def get():
            group = self.groups[key]
            state["metadata"] = self.metadata[group]
            state["metadata-bytes"] = self.metadata_leaves[group]
            state["source_error"] = self.source_error.get(key)
            self.hyd[reason] += 1
            self.source_visit += 1
            # Stable, bounded hot topology/seek pages are loaded on first touch on each replica;
            # the current physical tuple address is an optimistic single additional leaf/heap page.
            # No version here grants current authority or bypasses the ordinary native transaction.
            ids = [(db, "home", group), (db, "index", group), (db, "tuple", group)]
            requested = [(ids[0],0),(ids[1],0)]
            if self.h.evict_every and self.source_visit % self.h.evict_every==0:
                if self.page_cache.pop(ids[2],None) is not None:
                    self.hyd["forced-evictions"] += 1
            if self.h.residency=="resident":
                requested.append((ids[2],state["metadata"]))
            missing=[(addr,revision) for addr,revision in requested if self.page_cache.get(addr)!=revision]
            # Source selection, tuple/home read and exact emitted metadata are one ordinary native phase.
            yield from Plant.cpu(self,"Detail","source-transaction-and-render",self.h.cpu_us)
            residual = self.h.pages if self.h.residency=="cold" else 0
            self.hyd["residual-read-pages"] += residual
            self.hyd["raw-cache-fill-pages"] += len(missing)
            if any(a[1]=="tuple" for a,_ in missing):
                self.hyd["tuple-fills"]+=1
            yield from Plant.io(self,"Detail","current-tuple-and-owner",reads=len(missing)+residual)
            for addr,revision in missing:
                if addr[1]!="tuple" or self.metadata[group]==revision:
                    self.page_cache[addr]=revision
                else:
                    self.hyd["overtaken-fills"]+=1
            self.peak_buffer_pages=max(len(self.page_cache),self.peak_buffer_pages)
            if self.h.idle_us:
                yield ("wait",self.h.idle_us)
            if transient:
                yield from Plant.cpu(self,"Detail","declined-source-route-check",150)
                self.hyd["transient-declined"] += 1
        yield from self.lease(db,"source-"+reason,get)

    def summary(self, i, db, state, stock):
        yield from self.selection(i,db,state,"later-summary",stock)
        # This class had multiple actual summary transactions in a distinct archived cohort.
        # Reserve one extra independent native visit irrespective of the Source feature.
        if i % 72 in (8,27,32):
            def extra():
                yield from Plant.cpu(self,"Detail","extra-edition-summary-transaction",800)
                yield from Plant.io(self,"Detail","extra-edition-summary",reads=1)
            yield from self.lease(db,"extra-edition-summary",extra)

    def request(self, i, db):
        key = i % 72
        state = {}
        self.seen_initial[key] += 1
        yield from Plant.cpu(self,"Detail","route-and-key",450)
        yield from self.selection(i,db,state,"primary",False)
        transient = bool(self.h.transient_every and i % self.h.transient_every == 73)
        yield from self.source(i,db,state,"initial-stock" if key in self.excluded_detail else "initial-enrolled",transient)
        if state["source_error"]:
            self.declined.add(i)
            return
        # After the injected point attempt declines, stock reopens its full source chain.
        # A genuine moved/null owner is returned as stock's typed unavailability.
        if not transient:
            yield from self.summary(i,db,state,False)
        yield from Plant.cpu(self,"Detail","complete-dto-and-send",800)
        attempts = 0
        while True:
            # These CPU prices assume a linearizable native finish with live owner/cover/authority and current
            # source/read-state handles. Actual extra cold guard pages or a disclosure wait must be priced.
            yield from Plant.cpu(self,"Detail","linearizable-current-and-session-completion",50)
            valid_base = (not transient and state["primary"] == state.get("later-summary") == self.versions[key])
            valid_source = state["metadata"] == self.metadata[self.groups[key]]
            if valid_base and valid_source:
                assert state["bytes-primary"]==state["bytes-later-summary"]==self.structural_leaves[key]
                assert state["metadata-bytes"]==self.metadata_leaves[self.groups[key]]
                if state["bytes-primary"] or state["metadata-bytes"]:
                    self.frozen_mismatches.add(i)
                return
            if attempts == self.h.max_full_retries:
                self.declined.add(i)
                return
            attempts += 1
            if not valid_base:
                self.hyd["full-stock-restarts"] += 1
                yield from self.selection(i,db,state,"primary",True)
                yield from self.source(i,db,state,"full-restart")
                if state["source_error"]:
                    self.declined.add(i)
                    return
                yield from self.summary(i,db,state,True)
            else:
                self.hyd["metadata-only-repairs"] += 1
                yield from self.source(i,db,state,"metadata-repeat")
                if state["source_error"]:
                    self.declined.add(i)
                    return
                yield from self.summary(i,db,state,True)
            transient = False
            yield from Plant.cpu(self,"Detail","rerender-entire-DTO-and-send",800)

    def detail(self, i, db):
        try:
            yield from self.tagged(self.request(i,db),("Detail",i,db))
        finally:
            self.primary_versions.pop(i,None)
            self.summary_versions.pop(i,None)


def run(h):
    plant = Hydrated(h)
    end, offered = plant.schedule()
    plant.t.run()
    assert len(plant.visible)==len(plant.commits)==len(plant.native_commits)==offered["Create"]+len(plant.probe_results)
    assert all(cp[home]==len(stream) for cp in plant.cp.values() for home,stream in plant.stream.items())
    assert all(plant.pending[lane]==0 and not plant.inflight[lane] for lane in plant.cp)
    assert not plant.filling and not plant.primary_versions and not plant.summary_versions
    edits = sum(plant.change_counts.values())
    assert edits == (((offered["Create"]+19)//20) if h.external_edits else 0)
    raw = len(plant.commits)+edits+4*plant.counters["Subject","primary-turns"]
    assert all(plant.counters[lane,"raw-positions"]==raw for lane in plant.cp)
    assert all(len(plant.side_visible[lane])==len(plant.side_durable)==edits for lane in plant.cp)
    assert not plant.changed and plant.reader==plant.registry
    assert all(len(plant.lat[o])==n for o,n in offered.items())
    assert sum(plant.seen_initial.values())==offered["Detail"] and len(plant.seen_initial)==72
    assert plant.hyd["initial-stock"]+plant.hyd["initial-enrolled"]==offered["Detail"]
    assert plant.hyd["full-restart"]==plant.hyd["full-stock-restarts"]
    assert plant.hyd["metadata-repeat"]==plant.hyd["metadata-only-repairs"]
    use={r:v.occupied_us/end for r,v in plant.t.resources.items()}
    cpu=plant.p.common_cpu_cores+sum(v for (r,_,_),v in plant.t.busy.items() if r=="cpu")/end
    device=sum(v for (r,_,_),v in plant.t.busy.items() if r=="device")/end
    timeout=5_000_000  # scripts/performance/mixed-api.js release default; equality gets no credit
    timed_out={o:[plant.offered[o][i]+timeout for i,t in d.items()
                  if t-plant.offered[o][i]>=timeout] for o,d in plant.completions.items()}
    score={o:sum(t<end and t-plant.offered[o][i]<timeout and not (o=="Detail" and i in plant.declined) for i,t in d.items())
           for o,d in plant.completions.items()}
    def clients(extra):
        a=sorted((t,v) for o,arr in plant.offered.items() for i,start in enumerate(arr)
                 for t,v in ((start,1),(plant.completions[o][i]+extra,-1)))
        peak=live=0
        first=None
        for t, step in a:
            live+=step
            peak=max(peak,live)
            if live>150 and first is None: first=t
        return {"peak":peak,"first_excess_ms":first/1000 if first is not None else None}
    vu={ms:clients(ms*1000) for ms in (0,5,25)}
    work={k:sum(n for (_,kind),n in plant.counters.items() if kind==k) for k in ("read-page","write-page","wal-page","flush")}
    frozen_details=sum(t<end and t-plant.offered["Detail"][i]<timeout and i not in plant.declined and i not in plant.frozen_mismatches
                       for i,t in plant.completions["Detail"].items())
    all_valid=not plant.declined and not any(timed_out.values())
    first_timeout=min((t for times in timed_out.values() for t in times),default=None)
    intervals=[]
    for cut in range(10_000_000,end+1,10_000_000):
        a=cut-10_000_000
        intervals.append({"exclusive_end_s":cut/1e6,
            "main_completions":{o:sum(a<=t<cut for t in times.values()) for o,times in plant.completions.items()},
            "true_commits":sum(a<=t<cut for t in plant.native_commits.values()),
            "became_visible":{l:sum(a<=t<cut for t in obs.values()) for l,obs in plant.lane_effect.items()},
            "awaiting_lane":{l:sum(t<cut<=obs[i] for i,t in plant.native_commits.items()) for l,obs in plant.lane_effect.items()},
            "awaiting_source_event_lane":{l:sum(t<cut<=obs[i] for i,t in plant.side_durable.items())
                                          for l,obs in plant.side_visible.items()},
            "max_oldest_waiting_ms":max(((cut-t)/1000 for i,t in plant.native_commits.items() if t<cut<=
                max(plant.lane_effect[l][i] for l in plant.cp)),default=0)})
    return {"config":asdict(h),"model_sha256":{path.name:sha256(path.read_bytes()).hexdigest() for path in
                [Path(__file__),*(MODELS/n for n in ["single_a_capacity.py","single_a_resident_directory.py","single_a_resident_detail.py"])]},
            "offered":offered,"time_matched_model_completions_before_exclusive_end":score,"modeled_stock_typed_refusals":len(plant.declined),
            "official_oracle_scope":{"modeled_frozen_compatible_timely_Detail":frozen_details,
                "changed_visible_Detail_responses_including_drain":len(plant.frozen_mismatches),
                "native_full_body_grade_observed":False},
            "VU_limit_150_including_grading_ms":vu,"CPU_including_reserve":cpu,"device":device,"physical":work,
            "HTTP_deadline":{"ms":timeout/1000,"missed_including_drain":{o:len(v) for o,v in timed_out.items()},
                "first_issuer_timeout_ms":first_timeout/1000 if first_timeout is not None else None,
                "max_elapsed_ms":{o:max(plant.lat[o])/1000 for o in offered}},
            "conditional_time_matched_floors_and_150_clients":all_valid and vu[0]["peak"]<=150 and
                all(score[o]>=r*(end/1e6) for o,r in (("Detail",750),("Search",150),("Create",100))),
            "conditional_frozen_floors_and_150_clients":all_valid and not plant.frozen_mismatches
                and vu[0]["peak"]<=150 and frozen_details>=750*end/1e6
                and score["Search"]>=150*end/1e6 and score["Create"]>=100*end/1e6,
            "source_checkouts":dict(plant.checkout),"hydrations":plant.hyd,"mutation_types":plant.change_counts,
            "source_cache_active_slots_high":plant.peak_buffer_pages,
            "cache":plant.stats,"titles_seen":len(plant.seen_initial),"per_replica_occupancy":{k:v for k,v in use.items() if k.startswith(("permit-","fg-db-"))},
            "p95_p99_ms":{k:[nearest(v,.95),nearest(v,.99)] for k,v in plant.lat.items()},
            "publication":{"all_durable":len(plant.commits),"both_public_after_drain":len(plant.visible),
                "additional_effects_visible_after_drain":{l:len(v) for l,v in plant.side_visible.items()},
                "ten_second_intervals_before_drain":intervals,
                "edits_scanned_both":edits,"raw_positions_each_lane":raw,
                "full_stock_probe_calls":plant.probe_searches,"max_probe_poll_ms":plant.max_probe_poll_us/1000,
                "probe_iterations":len(plant.probe_results),
                "outstanding_new_books_at_10s_cuts":[sum(t<cut<=max(plant.lane_effect[l][i] for l in plant.cp)
                  for i,t in plant.native_commits.items()) for cut in range(10_000_000,end+1,10_000_000)]}}


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cpu-us",type=int,default=250)
    parser.add_argument("--pages",type=int,default=1)
    parser.add_argument("--idle-us",type=int,default=100)
    parser.add_argument("--flush-us",type=int,default=250)
    parser.add_argument("--residency",choices=("cold","resident"),default="cold")
    parser.add_argument("--evict-every",type=int,default=0)
    parser.add_argument("--visible-changes",action="store_true")
    parser.add_argument("--sham",action="store_true")
    parser.add_argument("--seconds",type=int,default=60)
    parser.add_argument("--rate",type=int,default=1050)
    parser.add_argument("--official-input",action="store_true",help="only label-only Book creates and the ordinary probe")
    parser.add_argument("--shared",type=int,default=2)
    a=parser.parse_args()
    if min(a.cpu_us,a.pages,a.idle_us)<0 or min(a.seconds,a.flush_us)<=0 or not 0<=a.shared<=5:
        parser.error("Invalid service prices or scope")
    print(json.dumps(run(HydrationPrice(cpu_us=a.cpu_us,pages=a.pages,idle_us=a.idle_us,flush_us=a.flush_us,
                residency=a.residency,evict_every=a.evict_every,visible_changes=a.visible_changes,
                tick_ms=a.seconds*1000, offered_rate=a.rate,external_edits=not a.official_input,
                shared_metadata_of_five=a.shared, whole_frame_on_metadata=a.sham)),
                indent=2,sort_keys=True))
