"""Stream the portable Resident's no-probe 1,000/s queue and check a deterministic recurrence.

The generators and operation prices come from the two portable source files. Only scheduling
storage, history retention and observation are replaced. No service connections or load issuer.
"""
import argparse
from collections import Counter, deque
from hashlib import sha256
from heapq import heappop, heappush
import json
from pathlib import Path
import resource
from struct import Struct
import sys
from types import FunctionType, GeneratorType

HERE = Path(__file__).resolve().parent
ROOT = next(p for p in HERE.parents if (p / "docs/goals/performance.md").is_file())
MODELS = ROOT / "docs/development/performance/models"
sys.path.insert(0, str(MODELS))
import single_a_capacity as source
import single_a_resident_detail as resident
import single_a_resident_directory as directory

BLOCK = 4_800_000
FORCE = 100_800_000
ROUTES = {"subject":"Detail", "search":"Search", "create":"Create"}
RATE = {"Detail":750, "Search":150, "Create":100}
ROUTE_WORD = tuple(ROUTES[k] for k in source.ISSUER_ORDER)
WIDTH = {k:v*BLOCK//1_000_000 for k,v in RATE.items()}
ORIGINAL_WORD = FORCE * 100 // 1_000_000
TOKEN = Struct("<IBHI32s")
FAR = 2**60
KINDS = {"take":1, "give":2, "wait":3}


class Tail:
    """Absolute head/position indices, physically retaining only unconsumed suffixes."""
    def __init__(self):
        self.base = 0
        self.rows = []

    def __len__(self):
        return self.base + len(self.rows)

    def extend(self, rows):
        self.rows.extend(rows)

    def __getitem__(self, index):
        if isinstance(index,slice):
            start = self.base if index.start is None else index.start
            end = len(self) if index.stop is None else index.stop
            assert self.base <= start <= end <= len(self) and index.step is None
            return self.rows[start-self.base:end-self.base]
        assert self.base <= index < len(self)
        return self.rows[index-self.base]

    def retire(self, upto):
        assert self.base <= upto <= len(self)
        del self.rows[:upto-self.base]
        self.base = upto


def digest(x):
    return sha256(json.dumps(x,sort_keys=True,separators=(",",":")).encode()).hexdigest()


class StreamClock(source.Clock):
    """Same FIFO instruction semantics; initial-source priorities reproduce the original heap order."""
    def __init__(self, plant):
        super().__init__(FAR)
        self.plant=plant
        self.tags={}
        self.metrics={"steps":0,"high_heap":0,"high_active":0,"max_vus":0}
        self.segment=sha256()
        self.active_vus=0
        self.codes = {name:i+1 for i,name in enumerate(
            ["cpu","device","global-pulse","dynamic-writers","worker-db","engine-transport"]+
            [f"permit-{j}" for j in range(4)]+[f"fg-db-{j}" for j in range(4)]+[f"stripe-{j}" for j in range(64)])}

    def at(self, when, gen, label=None, priority=3):
        if label is not None:
            self.names[gen]=label
            self.tags[gen]=sha256(label.encode()).digest()
        heappush(self.events,(when,priority,next(self.seq),gen))
        self.metrics["high_heap"]=max(self.metrics["high_heap"],len(self.events))

    def run_to(self, boundary):
        while self.events and self.events[0][0]<boundary:
            self.now,_,_,gen=heappop(self.events)
            if gen not in self.active:
                self.active[gen]=[self.now,0]
                self.metrics["high_active"]=max(self.metrics["high_active"],len(self.active))
                if self.names[gen].startswith("http/"):
                    self.active_vus+=1
                    self.metrics["max_vus"]=max(self.metrics["max_vus"],self.active_vus)
            while True:
                try:
                    kind,key=next(gen)
                except StopIteration:
                    if self.names[gen].startswith("http/"):
                        self.active_vus-=1
                    del self.names[gen],self.tags[gen],self.active[gen]
                    break
                self.active[gen][1]+=1
                self.metrics["steps"]+=1
                code=self.codes[key] if kind!="wait" else 0
                duration=key if kind=="wait" else 0
                self.segment.update(TOKEN.pack(self.now%BLOCK,KINDS[kind],code,duration,self.tags[gen]))
                if kind=="wait":
                    self.at(self.now+key,gen)
                    break
                r=self.resources[key]
                r.mark(self.now)
                if kind=="take":
                    if r.held==r.capacity:
                        r.waiting.append(gen)
                        r.max_queue=max(r.max_queue,len(r.waiting))
                        break
                    r.held+=1
                    r.holders[gen]+=1
                    r.high=max(r.high,r.held)
                else:
                    assert kind=="give" and r.holders[gen] and r.held
                    r.holders[gen]-=1
                    if not r.holders[gen]:
                        del r.holders[gen]
                    if r.waiting:
                        other=r.waiting.popleft()
                        r.holders[other]+=1
                        self.at(self.now,other)
                    else:
                        r.held-=1
        assert self.active_vus>=0

    def paid(self,b):
        return {k:r.occupied_us+r.held*(b-r.marked) for k,r in self.resources.items()}


class Run:
    def __init__(self,factory=resident.Resident,edit_every=20,flush_us=250):
        from collections import defaultdict
        prices=source.Prices(calendar="issuer",span_ms=4800,detail_coverage="63-title-structural",
                             offered_rate=1000,visibility_probe=False,durable_flush_us=flush_us)
        self.plant=factory(prices,edit_every)
        self.clock=StreamClock(self.plant)
        self.clock.resources=self.plant.t.resources
        for r in self.clock.resources.values():
            r.cutoff=FAR
        self.plant.t=self.clock
        self.plant.stream=defaultdict(Tail)
        self.offers=Counter()
        self.closed=Counter()
        self.peak_records=Counter()
        self.segment_hashes=deque(maxlen=2*84)
        self.epoch_captures=deque(maxlen=10)
        self.block_count=0
        for lane,offset in (("Subject",27000),("Discovery",0)):
            self.clock.at(offset,self.plant.refresh(lane,1,FAR,0),f"refresh/{lane}/1",priority=1)

    def block(self):
        first=self.block_count*BLOCK
        p=self.plant
        for at in range(first,first+BLOCK,1000):
            owner=ROUTE_WORD[(at//1000)%len(ROUTE_WORD)]
            i=self.offers[owner]
            self.offers[owner]+=1
            slot=i%480
            home=0 if slot%5 in (0,2) else 1+slot
            self.clock.at(at,p.http(owner,i,home),f"http/{owner}/{i%WIDTH[owner]}",priority=0)
        for at in range(first,first+BLOCK,50000):
            self.clock.at(at,p.background_io(),f"background/{(at//50000)%96}",priority=2)
        self.clock.run_to(first+BLOCK)
        self.block_count+=1
        self.segment_hashes.append(self.clock.segment.hexdigest())
        self.clock.segment=sha256()
        self.retire()
        return first+BLOCK

    def retire(self):
        p=self.plant
        for key,rows in p.completions.items():
            self.closed[key]+=len(rows)
            rows.clear()
        self.peak_records["native_commit_records"]=max(self.peak_records["native_commit_records"],len(p.native_commits))
        self.peak_records["retained_source_positions"]=max(self.peak_records["retained_source_positions"],sum(len(s.rows) for s in p.stream.values()))
        for key in p.visible:
            assert key in p.native_commits and key in p.commits and key in p.last_position
            for lane in p.cp:
                assert key in p.lane_effect[lane] and p.cp[lane][p.birth_home[key]]>=p.last_position[key]
                del p.lane_effect[lane][key]
            del p.native_commits[key],p.commits[key],p.birth_home[key],p.last_position[key]
        self.closed["both-public"]+=len(p.visible)
        p.visible.clear()
        for home,rows in p.stream.items():
            rows.retire(min(v[home] for v in p.cp.values()))
        p.lat.clear()
        p.per_home_serial.clear()
        p.reader_durations.clear()

    def ledger(self, b):
        p=self.plant
        return {"closed":dict(self.closed),"arrived":dict(self.offers),"paid_resource_us":self.clock.paid(b),
                "physical":{k:sum(n for (_,unit),n in p.counters.items() if unit==k) for k in ("read-page","write-page","wal-page","flush")},
                "cpu_by_operation_us":{f"{owner}/{op}":v for (kind,owner,op),v in self.clock.busy.items() if kind=="cpu"},
                "source_heads":{h:len(v) for h,v in p.stream.items()},
                "checkpoint_heads":{lane:dict(vals) for lane,vals in p.cp.items()},
                "resident_work":dict(p.stats), "versions":{k:p.versions[k] for k in p.selected},
                "durable":self.closed["both-public"]+len(p.native_commits),
                "lane_public":{lane:self.closed["both-public"]+len(v) for lane,v in p.lane_effect.items()},
                "pending_books":len(p.native_commits),"pending_raw":dict(p.pending),
                "max_vus":self.clock.metrics["max_vus"]}

    def state(self,b):
        p=self.plant
        cl=self.clock
        bound={}
        for g,(started,pc) in cl.active.items():
            key=(cl.names[g],started-b,pc)
            assert key not in bound
            bound[key]=g
        identify={v:k for k,v in bound.items()}
        def ident(g):
            return identify.get(g,(cl.names[g],None,0))
        # The ordered list preserves FIFO order of equal-time timer insertions. New external
        # arrivals and background have defined priority over endogenous work, even at this cut.
        scheduled=sorted(cl.events,key=lambda z:z[:3])
        timers=[(t-b,prio,ident(g)) for t,prio,seq,g in scheduled]
        unopened=[(t-b,prio,ident(g),activation_state(p,g,b)) for t,prio,seq,g in scheduled if g not in cl.active]
        physical={k:{"holders":sorted([(ident(g),n) for g,n in v.holders.items()],key=str),
                    "waiters":[ident(g) for g in v.waiting]} for k,v in cl.resources.items() if v.held or v.waiting}
        current={k:p.versions[k] for k in p.selected}
        mean_growth=(b//FORCE)*8
        assert all(replica==f"fg-db-{key%4}" and key in p.selected for replica,key in p.frames.keys()|p.filling)
        assert len(p.frames)<=63
        resident_state={"versions_relative_to_completed_external_rounds":{k:v-mean_growth for k,v in current.items()},
                        "frames_relative_to_current":sorted((r,k,ver-current[k]) for (r,k),ver in p.frames.items()),
                        "filling":sorted(p.filling)}
        return {"phase_us":b%FORCE,"jobs":[(key,activation_state(p,g,b)) for key,g in sorted(bound.items(),key=lambda it:str(it[0]))],
                "timers":timers,"not_started_generator_parameters":unopened,"held_and_fifo":physical,"owner":p.owner_state(b),"resident":resident_state}


def activation_state(plant, root, b):
    """Record suspended operation, instruction pointer and live operands, including tagged.next."""
    name=plant.t.names[root]
    rate_owner=name.split("/")[1] if name.startswith("http/") else "Create"
    def original(i,owner=rate_owner):
        return i-b*RATE[owner]//1_000_000
    seen=set()
    def local(key,value,qual,env):
        if value is plant:
            return "plant"
        if value is plant.p:
            return "fixed-prices"
        if isinstance(value,type):
            return value.__name__
        if isinstance(value,GeneratorType):
            return value.gi_code.co_qualname
        if isinstance(value,FunctionType):
            return value.__qualname__
        if isinstance(value,source.Position):
            return (value.kind,tuple(original(i,"Create") for i in value.originals),value.ready-b)
        if key=="actor":
            return (value[0],original(value[1],value[0]),value[2])
        if isinstance(value,bool) or value is None or isinstance(value,str):
            return value
        if isinstance(value,int):
            if key in ("i","original","ordinal"):
                return original(value)
            if key in ("tick","generation"):
                return value-b//100000
            if key=="current" and "key" in env:
                return value-plant.versions[env["key"]]
            if key in ("start","end") and qual=="Plant.turn":
                return value-len(plant.stream[env["home"]])
            if key in ("start","begin","before","when","grant_start","next_time"):
                return value-b
            return value
        if isinstance(value,dict):
            if key=="due":
                return sorted((original(i,"Create"),t-b) for i,t in value.items())
            return sorted((str(k),local("element",v,qual,env)) for k,v in value.items())
        if isinstance(value,(list,tuple)):
            if key=="births":
                return tuple(original(i,"Create") for i in value)
            return tuple(local("element",v,qual,env) for v in value)
        if type(value).__name__ in ("list_iterator","tuple_iterator"):
            data=value.__reduce__()
            return (type(value).__name__,local("iterator",data[1],qual,env),data[2] if len(data)>2 else None)
        raise ValueError(f"unknown suspended operand {qual}.{key} {type(value).__name__}")
    def walk(g):
        if g in seen or g.gi_frame is None:
            return []
        seen.add(g)
        f=g.gi_frame
        env=f.f_locals
        qual=f.f_code.co_qualname
        out=[[qual,f.f_lasti,{k:local(k,v,qual,env) for k,v in sorted(env.items())}]]
        nxt=g.gi_yieldfrom
        if isinstance(nxt,GeneratorType):
            out.extend(walk(nxt))
        elif nxt is not None:
            out.append(["yield-from-iterator",local("iterator",nxt,qual,env)])
        for val in env.values():
            if isinstance(val,GeneratorType):
                out.extend(walk(val))
        return out
    return walk(root)


def snapshot(run,b):
    p=run.plant
    assert p.actor is None
    state=run.state(b)
    for field in ("primary_versions","summary_versions"):
        state["resident"][field]=sorted((i-b*750//1_000_000,v-p.versions[i%72]) for i,v in getattr(p,field).items())
    born=lambda i:i-b*100//1_000_000
    state["ordered_source_suffixes"]={h:{"cp_relative_to_source_head":{lane:p.cp[lane][h]-len(log) for lane in p.cp},
        "positions":[(row.kind,tuple(born(i) for i in row.originals),row.ready-b) for row in log.rows]}
        for h,log in p.stream.items() if log.rows}
    state["pending_visible_full_ordinals"]={lane:{
        "awaiting":[(born(i),t-b) for i,t in p.awaiting_refresh[lane].items()],
        "captured":[(born(i),t-b) for i,t in p.refresh_captured[lane].items()]} for lane in p.cp}
    state["coupled_reader_and_registry_relative_to_100ms_tick"]=[p.reader-b//100000,p.registry-b//100000]
    state["next_external_ordinals"]={route:n-(b//FORCE)*RATE[route]*FORCE//1_000_000 for route,n in run.offers.items()}
    if isinstance(p,directory.PositiveDirectory):
        assert p.loaded <= {f"fg-db-{i}" for i in range(4)} and len(p.keys)==63
        state["positive_directory"]={"loaded":sorted(p.loaded),"lookup_us":p.lookup_us,
            "keep_speculative_failed_page":p.keep_failed_page,"static_key_image_sha256":sha256(b"".join(p.keys)).hexdigest()}
    state["yet_to_publish"]=sorted((i-b*100//1_000_000,p.birth_home[i],t-b,
        p.commits[i]-b if i in p.commits else None,
        p.last_position[i]-len(p.stream[p.birth_home[i]]) if i in p.last_position else None)
        for i,t in p.native_commits.items())
    return state


def memory_kib():
    # getrusage can inherit a pre-exec peak on this Linux host.
    status=Path("/proc/self/status")
    if status.is_file():
        for line in status.read_text().splitlines():
            if line.startswith("VmHWM:"):
                return int(line.split()[1])
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss


def independent_prefix_check(factory):
    run=Run(factory)
    for _ in range(2):
        run.block()
    b=2*BLOCK
    ledger=run.ledger(b)
    p=factory(source.Prices(calendar="issuer",span_ms=b//1000,
        detail_coverage="63-title-structural",durable_flush_us=250),20)
    complete=p.solve()
    expected={k:item["before_exclusive_end"] for k,item in complete["strict_window_score"].items()}
    expected["both-public"]=complete["both_public_at_end"]
    assert ledger["closed"]==expected
    for name,use in complete["in_window_mean_occupancy"].items():
        assert abs(ledger["paid_resource_us"][name]/b-use)<1e-12
    return {"span_s":b/1e6,"equal_exclusive_counts":expected,
        "all_portable_reported_resource_times_equal_to_1e-12_occupancy":True,
        "compared_pools":list(complete["in_window_mean_occupancy"])}


def difference(later,earlier):
    return {k:later.get(k,0)-earlier.get(k,0) for k in later.keys()|earlier.keys()}


def atomic_json(path, obj):
    if path is None:
        return
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj,sort_keys=True,indent=2)+"\n")
    tmp.replace(path)


def make_receipt(run,initial,final,checked):
    a,b=initial["ledger"],final["ledger"]
    t=final["time_us"]-initial["time_us"]
    closes=difference(b["closed"],a["closed"])
    arrivals=difference(b["arrived"],a["arrived"])
    assert all(closes[o]==n==RATE[o]*t//1_000_000 for o,n in arrivals.items())
    assert closes["both-public"]==b["durable"]-a["durable"]==arrivals["Create"]
    assert all(b["lane_public"][lane]-a["lane_public"][lane]==arrivals["Create"] for lane in run.plant.cp)
    steps=difference(b["physical"],a["physical"])
    paid=difference(b["paid_resource_us"],a["paid_resource_us"])
    p=run.plant.p
    assert paid["device"]==sum(steps[k]*price for k,price in (("read-page",p.read_page_us),("write-page",p.write_page_us),
              ("wal-page",p.wal_page_us),("flush",p.durable_flush_us)))
    operation=difference(b["cpu_by_operation_us"],a["cpu_by_operation_us"])
    assert sum(operation.values())==paid["cpu"]
    head=difference(b["source_heads"],a["source_heads"])
    for lane in run.plant.cp:
        assert head==difference(b["checkpoint_heads"][lane],a["checkpoint_heads"][lane])
    version=difference(b["versions"],a["versions"])
    assert set(version.values())=={t//FORCE*8}
    return {"period_s":t/1e6,"start_and_end_s":[initial["time_us"]/1e6,final["time_us"]/1e6],
        "direct_equal_full_states":initial["state"]==final["state"],"state_sha256":digest(final["state"]),
        "two_successive_block_streams_match":checked,"per_period_arrivals":arrivals,"per_period_closed":closes,
        "resident_work_per_period":difference(b["resident_work"],a["resident_work"]),
        "all_63_key_revision_increment":next(iter(version.values())),
        "per_home_position_and_both_checkpoint_increments":head,"physical_home_count":len(head),
        "at_least_one_effective_true_home":run.plant.control["all-on-hot-stripe"]>0,"steady_occupancy":{k:v/t for k,v in paid.items()},
        "total_host_CPU_including_one_core":1+paid["cpu"]/t,"physical_counts":steps,"CPU_us_by_operation":operation,
        "device_one_price_at_a_time_fixed_event_set_ceiling_us":{
            "barrier":p.durable_flush_us+(t-paid["device"])/steps["flush"],
            "8_KiB_cold_read":p.read_page_us+(t-paid["device"])/steps["read-page"]},
        "pending_durable_books_at_cuts":[a["pending_books"],b["pending_books"]],
        "pending_lanes_at_cuts":[a["pending_raw"],b["pending_raw"]]}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--blocks",type=int,default=252,help="4.8 s blocks, terminating early on a confirmed cycle")
    parser.add_argument("--variant",choices=("resident","directory"),default="resident")
    parser.add_argument("--output", type=Path, help="optional path for the complete state, resource and event receipt")
    args=parser.parse_args()
    assert args.blocks>0
    files=[MODELS/"single_a_capacity.py",MODELS/"single_a_resident_detail.py",Path(__file__).resolve()]
    if args.variant=="directory":
        files.append(MODELS/"single_a_resident_directory.py")
    hashes={str(path.relative_to(ROOT)):sha256(path.read_bytes()).hexdigest() for path in files}
    factory=resident.Resident if args.variant=="resident" else directory.PositiveDirectory
    run=Run(factory)
    report={"variant":args.variant,"model_sha256":hashes,"python":sys.version,"offer_per_s":1000,"sample_phase_ms":4800,
            "external_word_ms":100800,"barrier_us":250,"edit_every":20,"observations":[],
            "independent_original_engine_prefix":independent_prefix_check(factory),
            "scope":"One 1,000/s deterministic issuer, no extra visibility-probe VU. Conditional machine prices, bounded currentness and repeated edit shape.",
            "comparison":"All suspended instruction branches and semantic locals, actual timer ties, mutable cache and unfinished source/checkpoint suffixes. Physical charges and version/position increments reconciled independently."}
    for _ in range(args.blocks):
        b=run.block()
        # Compare at all external-word returns to the first 4.8 s phase, after the initial cold fill.
        if (b-BLOCK)%FORCE:
            continue
        st=snapshot(run,b)
        led=run.ledger(b)
        current={"time_us":b,"state":st,"ledger":led,"block_sha256":list(run.segment_hashes)[-21:]}
        last=list(run.epoch_captures)
        eq=[len(last)-j for j,old in enumerate(last) if old["state"]==st]
        report["observations"].append({"at_s":b/1e6,"state_sha256":digest(st),"identical_earlier_lags":eq,
            "queue_books":led["pending_books"],"cached":len(run.plant.frames),"filling":len(run.plant.filling),
            "primary_captures":len(run.plant.primary_versions),"summary_captures":len(run.plant.summary_versions),
            "raw_pending":led["pending_raw"],"peak_memory_kib":memory_kib()})
        report["observations"]=report["observations"][-12:]
        run.epoch_captures.append(current)
        for lag in eq:
            if len(last)<2*lag or last[-2*lag]["state"]!=st:
                continue
            sequence=list(run.epoch_captures)
            # The blocks finishing at the current and earlier matching cuts must be equal.
            prev=[x["block_sha256"] for x in sequence[-2*lag:-lag]]
            nxt=[x["block_sha256"] for x in sequence[-lag:]]
            if prev!=nxt:
                continue
            assert digest(last[-2*lag]["state"])==digest(last[-lag]["state"])==digest(st)
            prior=make_receipt(run,last[-2*lag],last[-lag],True)
            result=make_receipt(run,last[-lag],current,True)
            for field in ("physical_counts","CPU_us_by_operation","resident_work_per_period","per_home_position_and_both_checkpoint_increments",
                          "steady_occupancy","per_period_closed","all_63_key_revision_increment"):
                assert prior[field]==result[field],field
            report["recurrence"]=result
            report["three_identical_full_state_cuts_s"]=[last[-2*lag]["time_us"]/1e6,last[-lag]["time_us"]/1e6,b/1e6]
            report["repeated_block_sha256"]=[h for group in nxt for h in group]
            report["full_common_state"]=st
            report["carried_active_jobs"]=len(st["jobs"])
            report["carried_active_fills"]=len(st["resident"]["filling"])
            report["unstarted_endogenous_jobs"]=[args[2][0] for args in st["not_started_generator_parameters"]]
            report["additional_waiting_at_cut"]=len(run.clock.active)
            break
        report["stream_steps"]=run.clock.metrics
        report["peak_retained"]=run.peak_records
        report["max_resident_set_kib"]=memory_kib()
        report["last_cut_s"]=b/1e6
        assert all(sha256((ROOT/path).read_bytes()).hexdigest()==value for path,value in hashes.items())
        atomic_json(args.output,report)
        print(b/1e6,digest(st)[:16],eq,led["pending_books"],dict(run.plant.stats),flush=True,file=sys.stderr)
        if "recurrence" in report:
            proof = report["recurrence"]
            print(json.dumps({"variant": args.variant, "scope": report["scope"],
                              "equal_state_cuts_s": report["three_identical_full_state_cuts_s"],
                              "period_s": proof["period_s"], "completed": proof["per_period_closed"],
                              "paired_visibility_pending": proof["pending_durable_books_at_cuts"],
                              "physical_operations": proof["physical_counts"],
                              "conditional_cpu_cores": proof["total_host_CPU_including_one_core"]},
                             indent=2, sort_keys=True))
            return
    report["unresolved"]="No twice repeated full state and block stream within this horizon."
    report["last_full_state"]=snapshot(run,run.block_count*BLOCK)
    atomic_json(args.output,report)
    raise SystemExit(report["unresolved"])


if __name__=="__main__":
    main()
