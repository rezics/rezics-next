import type { SidebarSettings } from '@rezics/client';
import { pickZoneName, type CompositionNode } from '@rezics/composition';
import { useContext } from 'react';
import { nativeTypeListPage } from '../features/pages/type-list-page-admission';
import { OverviewContext, type Section } from '../features/pages/overview';
import { isRecord, pageText } from '../features/pages/shared';
import { interestLabel } from '../feeds/interest-label';
import { pinnedBookPlans } from '../feeds/book-pins';
import { BookInterests } from '../feeds/book-discovery';
import { useRouter } from '@tanstack/react-router';
import { useSession } from '../session/query';
import { websiteSignInHref } from '../session/return-target';
import { TopicAction } from '../feeds/topic-editor';
import { interestKey, matchingInterests, visibleInterests, type Interest, type TopicZone } from '../feeds/topics';
import { SidebarContext } from '../shell/sidebar-controls';
import type { ReceivedZonePage } from './receive';
import { appliesBookFilters, type ZoneVisit } from './visit';

type Source = {
  visit: ZoneVisit;
  page: ReceivedZonePage;
  nodes: ReadonlyMap<string, CompositionNode>;
};

function sourceFor({ visit, page, nodes }: Source, node: string, slot: Section | undefined) {
  const list = nodes.get(node);
  if (visit.target.kind !== 'route' || list?.type !== 'TypeList' || !slot?.ok) return;
  const { props } = list;
  if (
    props.geo !== undefined ||
    !Array.isArray(props.types) ||
    props.types.length !== 1 ||
    props.types[0] !== 'schema:Book' ||
    !nativeTypeListPage(slot.read, slot.body, props)
  )
    return;
  const available = (page.classifications ?? []).flatMap((term) => {
    if (term.node !== node) return [];
    const { property, scheme, concept } = term;
    const label = interestLabel(term.label);
    return label ? [{ property, scheme, concept, label }] : [];
  });
  if (!available.length) return;
  // A preview list needs the same confirmed, paged destination that its See all link uses.
  let route = visit.target.route;
  if (props.paged !== true) {
    const hint = slot.body.bookContinuation;
    if (
      !isRecord(hint) ||
      hint.node !== node ||
      typeof hint.section !== 'string' ||
      typeof hint.route !== 'string' ||
      !hint.route ||
      hint.route === route
    )
      return;
    const section = nodes.get(hint.section);
    const children = section?.props.children;
    if (
      section?.type !== 'Section' ||
      section.props.moreRoute !== hint.route ||
      !Array.isArray(children) ||
      children.length !== 1 ||
      children[0]?.props?.id !== node
    )
      return;
    route = hint.route;
  }
  if (!page.zone.navigation.some((item) => item.route === route)) return;
  const parent = [...nodes.values()].find(({ type, props }) => type === 'BookTabs' && props.active === node);
  const zone: TopicZone = {
    id: visit.zoneId,
    route,
    node,
    ...(parent && route === visit.target.route ? { group: parent.props.id } : {}),
  };
  return { zone, revision: page.zone.revision, available, listTitle: pageText(props.title, visit.locale).text };
}

/** Bound the whole Zone visit to one set of suggestions. Prefer the earliest applicable pin, then the newest
 * matching interest, preserving page order on ties. An unfiltered list cannot stand in for a narrower visit. */
function preferredSource(
  context: Source,
  sections: Map<string, Section>,
  interests: Interest[],
  settings?: SidebarSettings,
) {
  let best: ReturnType<typeof sourceFor>;
  let rank = Infinity;
  const priorities = interests.map(interestKey);
  for (const [node, item] of context.nodes) {
    if (item.type !== 'TypeList') continue;
    const candidate = sourceFor(context, node, sections.get(node));
    if (!candidate) continue;
    const first = matchingInterests(interests, candidate.available)[0];
    const pins = settings?.bookShelfPins ?? [];
    const id = settings && pins.length ? pinnedBookPlans(settings, candidate)[0]?.pin?.id : undefined;
    const priority = id
      ? pins.indexOf(id)
      : pins.length + (first ? priorities.indexOf(interestKey(first)) : priorities.length);
    if (priority >= rank) continue;
    best = candidate;
    rank = priority;
    if (rank === 0) break;
  }
  return best;
}

export function ZoneBookInterests({ context, node }: { context: Source; node: string }) {
  const overview = useContext(OverviewContext);
  const { enabled, pending, failed, settings } = useContext(SidebarContext);
  const router = useRouter({ warn: false });
  const guest = useSession().state === 'signed-out';
  if (
    (!enabled && !guest) ||
    pending ||
    failed ||
    !overview ||
    !context.page.classifications?.length ||
    context.visit.cursor
  )
    return null;
  const { page, visit } = context;
  const filters = visit.selection?.filters;
  if (filters?.length) {
    // Saving a hand-picked list never enrolls its terms in account-wide discovery.
    const selected = filters.filter((term) => term.node === node);
    const slot = overview.sections.get(node);
    if (
      !selected.length ||
      selected.length > 2 ||
      !slot?.ok ||
      slot.read.kind !== 'search' ||
      !appliesBookFilters(slot.read.body.filter, selected)
    )
      return null;
    const host = sourceFor(context, node, slot);
    if (!host) return null;
    const terms = host.available.filter((choice) => selected.some((term) => interestKey(term) === interestKey(choice)));
    if (terms.length !== selected.length) return null;
    const source = [pickZoneName(page.zone, visit.locale).text, host.listTitle].filter(Boolean).join(' · ');
    return (
      <TopicAction
        topic={{ zone: host.zone, terms }}
        source={source}
        listTitle={host.listTitle}
        signInHref={guest && router ? websiteSignInHref(router.state.location.publicHref) : undefined}
      />
    );
  }
  const host = preferredSource(
    context,
    overview.sections,
    guest ? [] : visibleInterests(settings.interests ?? [], settings.hiddenBookInterests ?? []),
    guest ? undefined : settings,
  );
  return host?.zone.node === node ? <BookInterests host={host} /> : null;
}
