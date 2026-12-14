"""Fresh retained ID page with a long candidate stream. See services/kernel/src/search/useful-page.ts."""
from functools import lru_cache
from math import comb, fsum


def estimate(slots, probability, prepared=False, *, final="sparse", forecast=None):
    if not 1 <= slots <= 100 or not 0 <= probability <= 1:
        raise ValueError("invalid page or acceptance probability")
    if final not in ("prior", "wide", "target", "sparse") or (prepared and final not in ("prior", "sparse")):
        raise ValueError("experimental windows apply only to independent PIT reads")
    forecast = probability if forecast is None else forecast
    if not 0 <= forecast <= 1:
        raise ValueError("invalid final-round forecast")
    cap = 2 * slots + 2 if prepared else min(600, 6 * slots + 3)
    rounds = 2 if prepared else 3

    @lru_cache(None)
    def target_width(needed):
        # Sum the forecast probabilities of getting the last required success
        # exactly at n. The oracle control supplies the true yield.
        cumulative = 0.0
        for n in range(needed, 201):
            cumulative += comb(n - 1, needed - 1) * forecast**needed * (1 - forecast)**(n - needed)
            if cumulative >= 0.95:
                return n
        return 200

    @lru_cache(None)
    def window(needed, left, rounds_left):
        if not needed:
            return 1.0, 0.0
        if not left or not rounds_left:
            return 0.0, 0.0
        width = 2 * needed + 1
        if rounds_left == 1 and not prepared:
            if final == "sparse":
                width = 6 * needed + 1
            elif final == "wide":
                width = left
            elif final == "target":
                width = max(width, target_width(needed))
        # queryPlan caps every refill relative to the original public page.
        # The first native page also limits its reservation to 101 candidates.
        size = min(101 if rounds_left == rounds else 200, 2 * slots + 1, width, left)
        # Each additional useful unique hit shrinks the next window. Charge lookahead in full.
        weights = [comb(size, k) * probability**k * (1 - probability)**(size - k) for k in range(size + 1)]
        mass = fsum(weights)
        children = [window(max(0, needed - k), left - size, rounds_left - 1) for k in range(size + 1)]
        full = fsum(w * child[0] for w, child in zip(weights, children)) / mass
        expected = size + fsum(w * child[1] for w, child in zip(weights, children)) / mass
        return full, expected

    return window(slots, cap, rounds)


def required(slots, prepared, target=0.95, *, final="sparse"):
    if final == "target":
        raise ValueError("variable widths have discontinuities as yield changes")
    lo, hi = 0.0, 1.0
    for _ in range(30):
        mid = (lo + hi) / 2
        if estimate(slots, mid, prepared, final=final)[0] < target:
            lo = mid
        else:
            hi = mid
    return hi


if __name__ == "__main__":
    for strategy in ("prior", "sparse", "wide", "target", "prepared"):
        prepared = strategy == "prepared"
        options = dict(prepared=prepared, final="prior" if prepared else strategy)
        for slots in (2, 20):
            if strategy == "target":
                print(strategy, slots, "oracle")
            else:
                print(strategy, slots, "minimum for 95% fill", round(required(slots, **options), 5))
            for p in (0.1, 0.2, 0.3, 0.5, 0.75):
                full, cost = estimate(slots, p, **options)
                print(f"  p={p:.2f}    full={100*full:.3f}%    examined={cost:.2f}")
            # Equal traffic in two populations with the same aggregate yield as p=0.5.
            clustered = fsum(estimate(slots, p, **options)[0] for p in (0.2, 0.8)) / 2
            print(f"  p=0.2 or 0.8 by visit    full={100*clustered:.3f}%")
    for forecast in (0.2, 0.3, 0.4, 0.5):
        full, cost = estimate(20, 0.3, final="target", forecast=forecast)
        print(f"20 slots p=0.30 forecast={forecast:.2f}    full={100*full:.3f}%    examined={cost:.2f}")
