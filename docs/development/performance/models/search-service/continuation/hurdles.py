"""Conditional replacement prices only. Inputs are archived aggregates and the first-page budget."""
from pathlib import Path
import csv
import math

OUT = Path(__file__).resolve().parent


def table(file):
    return list(csv.DictReader(file.open()))


def save(name, rows):
    with (OUT / (name + ".csv")).open("w", newline="") as f:
        w = csv.DictWriter(f, list(rows[0]), lineterminator="\n")
        w.writeheader()
        for row in rows:
            w.writerow({k: float(f"{v:.10g}") if isinstance(v, float) else v for k, v in row.items()})


def screen():
    # Replace just the SECOND vector. Also add writer and owner charges over the prior certificate.
    for x in table(OUT.parent / "first" / "probes.csv"):
        if x["surcharge"] != "0.005" or x["polls"] not in ("0.65", "2"):
            continue
        r, w, p = int(x["rate"]), int(x["wait_ms"]), float(x["polls"])
        rate, births = r * .15, r * .1 + .2
        multiplier = rate * 1.1 / 1000  # two equal caps, 55/45 assignment
        for flights, per, pages, create, publisher, replay in (
            (13,.5,2,.25,.35,0), (13,.6,2,.25,.35,0), (13,.731,2,.25,.35,0),
            (13,.5,2,.25,.35,.0025), (13,.5,2,.25,.35,.005),
            (13,.5,4,.25,.35,0), (13,.5,2,1,.35,0), (13,.5,2,.25,.6,0),
            (21,.5,2,.25,.35,0), (13,.35,2,.25,.35,0),
        ):
            # Extra writer cost includes command retries on independent polling traffic.
            writer = (1.1*r*.1 + .8) * create / 1000
            base = float(x["normal"]) + writer
            ceiling = 14 + (25.6-base)/multiplier
            service = 7.5 + flights * per
            normal = base + multiplier*(service-14 + replay*682.325)
            data = float(x["data"]) + writer + multiplier*(service - 1.25 - 10 + replay*648.962)
            listener = float(x["listener_cpu"]) + multiplier/2*(1.25 - .85 + replay*50.28)
            cpu = (float(x["total_cpu"]) + (rate*(5.5-4.2 + replay*138.53)
                   + create*(.1*r+.4) + publisher*births)/1000)
            device = float(x["device"]) + (rate*(2+32*replay)*35 + births*pages*79)/1e6
            grants = float(x["discovery_grants"]) + births*publisher/1000
            yield dict(offer=r,wait=w,polls=p,flights=flights,ms=per,extra_write_pages=pages,
                       trigger_ms=create,owner_ms=publisher,extra_slow_second=replay,
                       service=service,normal_limit_second=ceiling,ms_limit_flight=(ceiling-7.5)/flights,
                       share_limit_extra_slow_second=(ceiling-service)/682.325,
                       normal=normal,data=data,listener=listener,cpu=cpu,device=device,grants=grants,
                       maximum_pressure=max(normal/25.6,data/32,listener/.8,cpu/8.8,device/.8,grants/1.6))


def churn():
    # Sensitivity only. A home clock mismatch can select a fresh reproof, never permit a stale answer.
    for births in (6, 100, 105.2):
        for scope, mass in [("three_uniform_homes",3/4096),("hot",.4),("global",1)]:
            for age in (.014, .1, 1, 10, 30, 300):
                mismatch = -math.expm1(-births*mass*age)
                yield dict(births=births,scope=scope,age_s=age,mismatch=mismatch,
                           low_extra_ms=122.029*mismatch,stress_extra_ms=682.325*mismatch)


def occupancy():
    for births in (6, 100, 105.2):
        for service in (.014, .04, .122029):
            exposure = births*(.07103125 + service)
            yield dict(births=births,service_s=service,overlap_mean=exposure,
                       zero_pending=math.exp(-exposure),
                       min_certificate_fraction_for_995=1+math.log(.995)/exposure)

def delta():
    # Unclassified, distinct live keys only. Optimistically allow the whole 24-key bound.
    for births in (6, 100, 105.2):
        for age in (.05, .1, .14, .16, .2, .24, .3, .5, 1, 3):
            mean = births * age
            covered = math.exp(-mean)*math.fsum(mean**i/math.factorial(i) for i in range(25))
            yield dict(births=births,seconds=age,mean_keys=mean,
                       at_most_24=min(1, covered),over_24=max(0, 1-covered))


if __name__ == "__main__":
    save("hurdles",list(screen()))
    save("churn",list(churn()))
    save("occupancy",list(occupancy()))
    save("delta",list(delta()))
