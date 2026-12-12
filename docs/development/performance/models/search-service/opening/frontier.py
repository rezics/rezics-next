"""Conditional paid-group screen. Uses aggregate model prices, never traffic or live services."""
from functools import cache
from math import comb
from pathlib import Path
import csv

HERE = Path(__file__).resolve().parent
TABLE = HERE.parent / "continuation" / "hurdles.csv"
SHARES = (.55, .45)
# From first/screen.py. Additional I/O per new group instead of a peer,
# including a proportionate reservation for renewals, expressed in device-us.
LIFECYCLE = 2*35 + 11*79 + 3*220
OVERHEAD = 4*35 + (6*79+2*220)/60
PER_GROUP = LIFECYCLE + OVERHEAD


def write(target, rows):
    with (HERE / (target + ".csv")).open("w", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0], lineterminator="\n")
        writer.writeheader()
        for row in rows:
            writer.writerow({k:round(v,5) if isinstance(v,float) else v for k,v in row.items()})


@cache
def starts(rate, window, p):
    """Expected local group starts/s, not a stochastic sample.

    A prior founder j can cover i if still young and at most six matching
    arrivals have followed j. At most one j qualifies. The arrivals after j
    are independent of j being a founder. A matching i starts iff uncovered.
    """
    duration = 60 if rate==1050 else 20
    tick = [20*i+k for i in range(rate * duration//20) for k in (3,9,14)]
    young = {}
    for phase in range(3):
        probe = 60 + phase
        young[phase] = [j for j in range(1,probe+1)
                        if (tick[probe]-tick[probe-j])*1000 < rate*window]
    top = max(map(len,young.values()),default=0)
    cdf = [sum(comb(n,k)*p**k*(1-p)**(n-k) for k in range(min(6,n)+1)) for n in range(top)]
    values = []
    for i in range(len(tick)):
        active = sum(values[i-j]*cdf[j-1] for j in young[i%3] if j<=i)
        values.append(p*(1-active))
    return sum(values) / duration


def base(rate):
    with TABLE.open() as inp:
        return next(d for r in csv.DictReader(inp)
                    if (d:={k:float(v) for k,v in r.items()})["offer"] == rate and
                    [d[k] for k in ("wait","polls","flights","ms","extra_write_pages","trigger_ms","owner_ms","extra_slow_second")]
                    == [40,.65,13,.5,2,.25,.35,0])


def design(rate, window, keys=1, singles=0., active=26):
    """The singles sensitivity grants unrelated keys immediate starts with no roster delay."""
    s = rate*.15
    old = base(rate)
    before = [starts(rate,40,p) for p in SHARES]
    kept = [keys*starts(rate,window,(1-singles)*p/keys) for p in SHARES]
    groups = [k+singles*p*s for k,p in zip(kept,SHARES)]
    hot = groups[0]
    delta = hot-before[0]
    extra = sum(groups)-sum(before)
    # Busiest listener at equal caps. Each new leader replaces the old one-ms peer.
    hold = hot*(active-1) + kept[0]*window
    normal = old["normal"] + .002*(hold-65*before[0])
    data = old["data"] + .002*delta*(14-.6)
    listener = old["listener"] + .001*delta*(1.4-.4)
    cpu = old["cpu"] + .001*extra*(9.6-.85+.8+5/60)
    device = old["device"] + extra*PER_GROUP/1e6
    return dict(offer=rate, span=window, keys=keys, isolated=singles, paid_active_ms=active,
                groups_s=sum(groups), hot_groups_s=hot, seats=s/sum(groups),
                active_ceiling_ms=active+500*(25.6-normal)/hot,
                lifecycle_ceiling_us=LIFECYCLE+1e6*(.8-device)/sum(groups),
                device_limit_groups_s=sum(before)+1e6*(.8-old["device"])/PER_GROUP,
                normal=normal, leases=data, listener=listener, cpu=cpu, device=device, discovery=old["grants"],
                point_units_s=160*sum(groups)+5*s,
                input_keys_s=255*sum(groups)+6*s, write_units_s=18*sum(groups),
                logical_300s=300*sum(groups),
                max_additional_discovery_ms_group=(1.6-old["grants"])*1000/sum(groups),
                max_additional_discovery_ms_birth=(1.6-old["grants"])*1000/(.1*rate+.2),
                max_pressure=max(normal/25.6, data/32, listener/.8,cpu/8.8,device/.8,old["grants"]/1.6))


def main():
    rows, bounds = [], []
    for r in (1000,1050):
        for w in (0,10,15,20,26,30,35,39,40,41,46,50,55,60,80):
            rows.append(design(r,w))
        for k in (2,4,8):
            rows.append(design(r,40,keys=k))
        for isolated in (.01,.025,.05,.1,.2):
            rows.append(design(r,40,singles=isolated))
        for w in (40,41,50):
            left, right = 0.,1.
            for _ in range(14):
                mid = (left+right)/2
                v = design(r,w,singles=mid)
                if v["max_pressure"]>1:
                    right=mid
                else:
                    left=mid
            b=design(r,w)
            bounds.append(dict(offer=r, span=w, base_feasible=b["max_pressure"]<=1,
                               max_isolated_estimate=left, next_rejected=right,
                               min_seats_device=.15*r/b["device_limit_groups_s"]))
    write("frontier",rows)
    write("fragmentation",bounds)


if __name__=="__main__":
    main()
