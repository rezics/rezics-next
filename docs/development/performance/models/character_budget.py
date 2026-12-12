"""Sensitivity of one Character Overview to work removed on its measured critical path."""

from math import ceil, isfinite, inf

from character_entries import BUDGET, binned, number, obj


def price(event, total):
    # These spans in readConfiguredPage and answerPage do not overlap. The
    # children include several concurrent calls. Never add their durations.
    phases = obj(event.get('phases'))

    def span(name):
        pair = phases.get(name)
        return (pair[1] if isinstance(pair, list) and len(pair) == 2 and pair[0] == 1
                and number(pair[1]) else None)

    setup, fan, guard, metadata = map(span, ('configured', 'children', 'final', 'typeMetadata'))
    required = ('discussion', 'links.credit', 'collections', 'links.side', 'links.source',
                'links.alternative', 'links.related')
    observed = {k: [] for k in required}
    diag = obj(event.get('diagnostic'))
    for child in diag.get('children', []):
        name = child.get('descriptor')
        if name in observed:
            observed[name].append(child.get('ms'))
    if (not all(map(number, (total, setup, fan, guard, metadata))) or diag.get('overflow')
            or setup + fan + guard > total + .001 or metadata > setup + .001 or
            any(len(v) != 1 or not number(v[0]) or v[0] > fan + .001 for v in observed.values())):
        return None

    # Even deleting all four secondary groups cannot finish the fan before
    # these three independent calls finish at their original service costs.
    other = max(observed[k][0] for k in required[:3])
    return dict(setup=setup, children=fan, guard=guard, metadata=metadata,
                secondary_slack=max(0, fan - other), rest=max(0, total - setup - fan - guard))


def quantile(values, p):
    value = sorted(values)[ceil(len(values) * p / 100) - 1]
    return value if isfinite(value) else None


def budgets(pages):
    """Each row offers one independent scenario and keeps unpriced originals last."""
    for subset, batch in (('all', pages), ('fixed_joint',
                           [r for r in pages if r['arm'] == 'fixed' and r['mode'] == 'joint'])):
        for keys in ((), ('phase',), ('clone', 'phase'), ('cohort', 'phase')):
            for group, rows in binned(batch, keys):
                labels = dict(phase='all', clone='all', cohort='all')
                labels.update(group)
                for name, parts in [('observed', ()), ('secondary', ('secondary_slack',)),
                                    ('metadata', ('metadata',)), ('children', ('children',)),
                                    ('setup', ('setup',)), ('setup_children', ('setup', 'children')),
                                    ('all_three', ('setup', 'children', 'guard'))]:
                    floor, required = [], []
                    for row in rows:
                        spans = row.get('spans')
                        if not row['comparable'] or (parts and spans is None):
                            floor.append(inf)
                            required.append(inf)
                            continue
                        cost = sum(spans[p] for p in parts)
                        floor.append(max(0, row['ms'] - cost))
                        excess = max(0, row['ms'] - BUDGET)
                        required.append(0 if not excess else 100 * excess / cost if cost else inf)
                    yield dict(subset=subset, **labels, scenario=name, planned=len(rows),
                               usable=sum(r['comparable'] for r in rows),
                               spans=sum(r.get('spans') is not None for r in rows),
                               timely=sum(t <= BUDGET for t in floor),
                               **{'floor_p'+str(p): quantile(floor, p) for p in (50, 95, 99)},
                               **{'cut_pct_p'+str(p): quantile(required, p) for p in (50, 95, 99)})


def frontier(pages):
    # Price only the current validator and entry reader. Solve nonlinear order
    # statistics on the actual joint observations, never on marginal quantiles.
    chosen = [r for r in pages if r['arm'] == 'fixed' and r['mode'] == 'joint']
    for keys in ((), ('phase',), ('cohort', 'phase')):
        for group, rows in binned(chosen, keys):
            labels = dict(phase='all', cohort='all')
            labels.update(group)
            first = [r for r in rows if r['clone'] == '2-inline']
            second = [r for r in rows if r['clone'] == '3-inline']
            for setup_cut in (0, 25, 50, 60, 65, 70, 75, 100, None):
                def need(r):
                    spans = r['spans']
                    if not r['comparable'] or spans is None:
                        return inf
                    excess = r['ms'] - BUDGET
                    cost = spans['children']
                    if setup_cut is None:
                        cost += spans['setup']
                    else:
                        excess -= setup_cut * spans['setup'] / 100
                    return 0 if excess <= 0 else 100 * excess / cost if cost else inf

                a, b = list(map(need, first)), list(map(need, second))
                if not a or not b:
                    continue
                fit = quantile(a, 95)
                # A cut above 100% is an impossibility result. Do not use one
                # to score a second clone as meeting a physically feasible plan.
                yield dict(**labels, setup_cut_pct='equal' if setup_cut is None else setup_cut,
                           first=len(a), second=len(b), first_need_pct=fit,
                           second_need_pct=quantile(b, 95), pooled_need_pct=quantile(a+b, 95),
                           second_at_first=(sum(x <= fit for x in b) if fit is not None and fit <= 100 else None),
                           second_target=ceil(.95*len(b)), second_max=sum(x <= 100 for x in b))
