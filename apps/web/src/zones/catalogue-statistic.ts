import { platformRegistry, walkStructuralContent, zoneStatisticSource, type PageReadPlan } from '@rezics/composition';
import { isRecord, pageText } from '../features/pages/shared';
import { nativeTypeListPage } from '../features/pages/type-list-page-admission';
import { receiveSlotContinuation, type ReceivedZonePage } from './receive';
import { zoneRouteHref, type ZoneVisit } from './visit';
import type { ZoneStatisticData } from './zone-statistic';

/** The configured list supplies the unit and the current native result supplies the count. */
export function catalogueStatistic(
  page: ReceivedZonePage,
  visit: ZoneVisit,
  plan: PageReadPlan,
): ZoneStatisticData | undefined {
  const { target, zoneId, locale, selection } = visit;
  if (
    target.kind !== 'route' ||
    page.zone.id !== zoneId ||
    page.template.scope !== 'route' ||
    page.template.key !== target.route ||
    !page.zone.navigation.some(({ route }) => route === target.route)
  )
    return;

  const source = zoneStatisticSource([...walkStructuralContent(platformRegistry, page.document.content)], plan);
  if (!source) return;
  const {
    node: { props },
    key,
    section,
  } = source;
  const slot = page.reads[key];
  if (slot?.status !== 200 || !isRecord(slot.body) || !receiveSlotContinuation(slot.body, visit.cursor)) return;
  const { zoneStatistic: evidence, bookContinuation: hint } = slot.body;
  if (!isRecord(evidence) || evidence.relation !== 'exact') return;
  const { count } = evidence;
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) return;
  const unit = pageText(props.statisticLabel, locale);
  const list = nativeTypeListPage(plan.reads[key], slot.body, props);
  if (
    !unit.text.trim() ||
    !list ||
    !Array.isArray(slot.body.subjects) ||
    list.subjects.length !== slot.body.subjects.length ||
    list.subjects.some((row) => !row.summary) ||
    list.subjects.length > count
  )
    return;

  // Only a confirmed matching destination can move this list and its filters to a different route.
  let href: string;
  if (
    section &&
    isRecord(hint) &&
    hint.node === props.id &&
    hint.section === section.props.id &&
    typeof hint.route === 'string' &&
    hint.route &&
    hint.route !== target.route &&
    hint.route === section.props.moreRoute &&
    page.zone.navigation.some(({ route }) => route === hint.route)
  ) {
    const filters = selection?.filters?.filter((filter) => filter.node === props.id);
    href = zoneRouteHref(locale, zoneId, hint.route, undefined, filters?.length ? { filters } : undefined, props.id);
  } else {
    // The current list may itself be the destination. Keep its tab and filters and restart on page one.
    href =
      zoneRouteHref(locale, zoneId, target.route, undefined, selection) + '#' + encodeURIComponent(props.id + '-title');
  }
  return { count, label: unit.text, href, locale, ...(unit.lang ? { lang: unit.lang } : {}) };
}
