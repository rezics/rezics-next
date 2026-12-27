import type { SolveEdge } from '@rezics/distribution/solver';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';

type Selection = {
  edges: SolveEdge[] | null;
  label: string;
  reference: (id: string) => ReactNode;
  multiple: boolean;
};

type Group = { key: string; previous: SolveEdge[]; proposed: SolveEdge[] };

// A release update alone does not change its requirements. Keep repeated constraints together
// and compare their multiplicity, independently of traversal order.
function signature(edges: SolveEdge[]) {
  return JSON.stringify(
    edges
      .map(({ requirement, kind, via, to }) =>
        JSON.stringify([kind, requirement.releaseId, requirement.constraint, via, to?.packageId, to?.releaseId]),
      )
      .sort(),
  );
}

function requirements(previous?: Selection, proposed?: Selection) {
  const groups = new Map<string, Group>();
  function collect(selection: Selection | undefined, side: 'previous' | 'proposed') {
    for (const edge of selection?.edges ?? []) {
      if (!edge.from) continue;
      const key = JSON.stringify([edge.from.packageId, edge.requirement.packageId]);
      const group: Group = groups.get(key) ?? { key, previous: [], proposed: [] };
      group[side].push(edge);
      groups.set(key, group);
    }
  }
  collect(previous, 'previous');
  collect(proposed, 'proposed');
  const changes: Group[] = [];
  const same: Group[] = [];
  for (const group of groups.values()) {
    const unchanged = previous && proposed && signature(group.previous) === signature(group.proposed);
    (unchanged ? same : changes).push(group);
  }
  return { changes, same };
}

export function ProjectRequirements({
  previous,
  proposed,
  uncertain,
  locale,
}: {
  previous?: Selection | undefined;
  proposed?: Selection | undefined;
  uncertain: boolean;
  locale: string;
}) {
  const o = { locale: locale as never };
  const { changes, same } = requirements(previous, proposed);
  if (!changes.length && !same.length) return null;
  const comparing = !!previous && !!proposed;

  function column(side: Selection, edges: SolveEdge[]) {
    if (!edges.length) return null;
    const { reference } = side;
    return (
      <div className="min-w-0 space-y-1">
        {comparing && <p className="text-xs text-muted-foreground">{side.label}</p>}
        <ul className="space-y-1">
          {edges.map(({ from, requirement, kind, via, to }, index) => (
            <li key={index}>
              {side.multiple && from && <>{reference(from.releaseId)} → </>}
              {!comparing && <>{reference(requirement.packageId)} · </>}
              {requirement.releaseId && <>{reference(requirement.releaseId)} · </>}
              {requirement.constraint && (
                <code dir="ltr" className="font-semibold">
                  {requirement.constraint}{' '}
                </code>
              )}
              <span className="text-muted-foreground">
                {kind === 'suggests'
                  ? m.package_project_suggested({}, o)
                  : kind === 'recommends'
                    ? m.package_project_recommended({}, o)
                    : via === 'external'
                      ? m.package_project_external({}, o)
                      : m.package_project_required({}, o)}
                {via === 'external' && kind !== 'requires' && <> · {m.package_project_separate({}, o)}</>}
                {via === 'provides' && <> · {m.package_plan_provider({}, o)}</>}
                {via === 'replacesPackage' && <> · {m.package_plan_substitute({}, o)}</>}
              </span>
              {to && to.releaseId !== requirement.releaseId && <> → {reference(to.releaseId)}</>}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  function row(group: Group, changed: boolean) {
    const before = group.previous[0];
    const after = group.proposed[0];
    const status =
      before && after
        ? m.package_project_changed({}, o)
        : uncertain
          ? m.package_project_unknown({}, o)
          : before
            ? m.package_project_removed({}, o)
            : m.package_project_added({}, o);
    const compact = !previous?.multiple && !proposed?.multiple;
    return (
      <li key={group.key} className="space-y-1">
        {previous && proposed && (
          <p className="font-medium">
            {after
              ? proposed.reference(after.requirement.packageId)
              : previous.reference(before!.requirement.packageId)}
            {changed && <span className="ms-2 text-xs text-muted-foreground">{status}</span>}
          </p>
        )}
        <div
          className={
            before && after
              ? compact
                ? 'grid grid-cols-2 gap-4'
                : 'grid gap-2 @min-[40rem]:grid-cols-2 @min-[40rem]:gap-4'
              : ''
          }
        >
          {previous && column(previous, group.previous)}
          {proposed && column(proposed, group.proposed)}
        </div>
      </li>
    );
  }
  return (
    <section className="min-w-0 space-y-2 border-t pt-3">
      <h4 className="font-semibold">{m.package_project_requirements({}, o)}</h4>
      {changes.length > 0 && <ul className="space-y-3">{changes.map((group) => row(group, true))}</ul>}
      {same.length > 0 && (
        <NativeDisclosure label={m.package_project_unchanged_dependencies({}, o) + ' (' + same.length + ')'}>
          <ul className="space-y-3">{same.map((group) => row(group, false))}</ul>
        </NativeDisclosure>
      )}
    </section>
  );
}
