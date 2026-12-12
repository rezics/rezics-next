"""Deterministic C1 cohort and break-even model. No generated requests, product code or network."""

from collections import defaultdict
import csv
from functools import cache
from pathlib import Path

OUT = Path(__file__).resolve().parent
# Lease, service and demand numbers below are targets, except where sourced in search-service.md.
# Each fast vector is normal hold, lease, listener CPU, all foreground CPU, read misses.
FIRST = (22, 14, 1.4, 7.6, 4)
PEER = (1, .6, .4, .85, 0)
SECOND = (14, 10, .85, 4.2, 4)
DETAIL = (9, 6, .65, 2, 1)
CREATE = (52, 47, 2, 8.8, 8)
D_SLOW = (281.78, 200.24, 12, 25, 8)
C_SLOW = (869.33, 882.58, 25, 65, 16)
# Worst first + second path means across all three saturated stock windows, no sharing.
S_SLOW = (1208.168 + 682.325, 955.232 + 648.962, 2*50.28, 2*138.53, 64)
PROBE = (805.29, 721.31, 50.28, 138.53, 32)


def save(name, rows):
    with (OUT / (name + ".csv")).open("w", newline="") as out:
        writer = csv.DictWriter(out, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


@cache
def cohorts(rate, wait, share):
    """Greedy contiguous groups. Sum exact conditional probabilities over placements.

    State is the opening slot of this listener's current group and already admitted size.
    The no-arrival branch handles the other listener. Every new member counts once.
    """
    cycles = (60 if rate == 1050 else 20)*rate // 20
    states = {None:1.}
    count = 0.
    for cycle in range(cycles):
        for offset in (3, 9, 14):
            t = cycle * 20 + offset
            nxt = defaultdict(float)
            for state, mass in states.items():
                if state is not None and 1000 * (t - state[0]) >= rate * wait:
                    state = None
                if share < 1:
                    nxt[state] += mass * (1-share)
                if state is None:
                    count += mass * share
                    nxt[(t, 1)] += mass * share
                else:
                    when, members = state
                    nxt[None if members == 7 else (when, members + 1)] += mass * share
            states = nxt
    return count * rate / (20 * cycles)


def price(rate, wait, both, residual=.005, refresh_miss=1., fallback=None, polls=0.):
    # 'both' chooses listener placement only. Continuations always pay independently.
    shares = (.55, .45) if both else (1.,)
    d, s, c = (.9 * rate, .15 * rate, .1 * rate)
    groups = [cohorts(rate, wait, p) for p in shares]
    # A changed native reader recomputes the full bounded answer. No credit for stale rank.
    # Miss adds 4 ms normal and 2 ms engine CPU over the priced attested hit.
    first = (FIRST[0] + wait + 4 * refresh_miss, *FIRST[1:3],
             FIRST[3] + 2 * refresh_miss, FIRST[4])
    def hot(g, visits, k):
        return g * first[k] + (visits - g) * PEER[k] + visits * SECOND[k]
    slow = residual if fallback is None else fallback
    # One probe VU sleeps five seconds after each create, observations and replay.
    # Charge the probe at the busiest listener. Replays pay full CPU and IO but no new birth.
    probes = .2 if polls else 0
    births = c + probes
    def demand(k):
        return [p * (d * (DETAIL[k] + residual * D_SLOW[k]) + c * (CREATE[k] + residual*C_SLOW[k])
                     + s * slow * S_SLOW[k]) + hot(g, p*s, k) for g,p in zip(groups, shares)]
    def extra(k):
        return probes*2*(CREATE[k] + residual*C_SLOW[k]) + polls*PROBE[k]
    # Both physical families, including the extra Discovery certification.
    cpu = 1.25 + (sum(demand(3)) + extra(3) + births * (2*4.15 + .45)) / 1000
    # Per retained rank, price the bounds of preparation/adoption and later retirement.
    # Includes independent member locators in the same bounded group record.
    group_io = 2*35 + 11*79 + 3*220
    enrolled = sum(groups) + s*slow + polls
    renewals = sum(groups)/60
    cpu += (enrolled*.8 + renewals*5)/1000
    disk = (60000 + (sum(demand(4))+extra(4))*35 + (c+2*probes) * (32*79 + 220)
            + 2*births*(3*35 + 10*79 + 220) + births*2*79 + (c+2*probes)*residual*(60*79 + 220)
            + enrolled*group_io + renewals*(6*79+2*220)) / 1e6
    # Normal and sessions expressed as total-equivalent pressure on busiest listener.
    normal = len(shares)*(max(demand(0))+extra(0))/1000
    data = len(shares)*(max(demand(1))+extra(1))/1000
    listener = (max(demand(2))+extra(2))/1000
    # Single worker process. 3 / 2 / 4 not guaranteed. Cost to qualify each changed Book
    # is included on Discovery, not charged for every reader.
    grant = births * 14.75 / 1000
    worker_data = (births*24.75 + enrolled*3 + renewals*20) / 1000
    grant_housekeeping = (enrolled*4 + renewals*32) / 1000
    return dict(rate=rate, listeners=len(shares), wait_ms=wait, surcharge=slow, misses=refresh_miss, polls=polls,
                groups_s=round(sum(groups), 3), mean_members=round(s/sum(groups), 3),
                title_normal_ms=round(hot(sum(groups), s, 0)/s, 3),
                title_lease_ms=round(hot(sum(groups), s, 1)/s, 3),
                normal=round(normal, 4), data=round(data, 4), listener_cpu=round(listener, 5),
                total_cpu=round(cpu, 5), device=round(disk, 6), discovery_grants=round(grant, 5),
                discovery_hot_home=round(.4*grant, 5), worker_sessions=round(worker_data, 5),
                background_grants=round(grant_housekeeping, 5),
                max_additional_history_us=round(1e6*(.8-disk)/(sum(groups) + s*slow + polls), 2),
                free_listener_us_per_visit=round(1e6*(.8-listener)/(s*max(shares)), 2),
                physical_grants_s=round(renewals, 4),
                steady_retained_300s=round(300*sum(groups), 1),
                relative_to_budget=round(max(normal/32,data/40,listener,cpu/11,disk,grant/2)/.8, 5))


if __name__ == "__main__":
    save("screen", [price(rate, wait, both) for rate in (1000,1050)
                    for both in (False,True) for wait in (0,5,6,9,11,14,15,20,25,29,35,40,46,50)])
    save("sensitivity", [price(rate, wait, True, fallback=slow, refresh_miss=miss)
                         for rate in (1000,1050) for wait in (0,20,40)
                         for slow in (0,.0025,.005,.01) for miss in (0,1)])
    save("probes", [price(rate, wait, True, polls=polls, fallback=slow)
                    for rate in (1000,1050) for wait in (20,40) for slow in (.0025,.005)
                    for polls in (.4,.65,.9,2)])
