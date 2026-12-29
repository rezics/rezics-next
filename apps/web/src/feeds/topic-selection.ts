import type { SidebarSettings } from '@rezics/client';
import type { ListSelection as PageSelection } from '@rezics/composition';
import { plainLabel } from './plain-label';

export type Interest = NonNullable<SidebarSettings['interests']>[number];
export type DiscoveryTerm = NonNullable<SidebarSettings['hiddenBookInterests']>[number];
export type TopicFeed = NonNullable<SidebarSettings['topicFeeds']>[number];
export type TopicZone = NonNullable<TopicFeed['zone']>;
export type Predicate = Omit<Interest, 'label'>;

/** Keep the settings label as a short plain-text hint. Only the three identifiers select books. */
export function interestLabel(value: string): string {
  const text = plainLabel(value).slice(0, 120);
  return (text.isWellFormed() ? text : text.slice(0, -1)).trimEnd();
}

export function interestKey({ property, scheme, concept }: Omit<DiscoveryTerm, 'label'>) {
  return [property, scheme, concept].join('/');
}

export function zoneListSelection(zone: TopicZone): PageSelection | undefined {
  return zone.group ? { tabs: { [zone.group]: zone.node } } : undefined;
}

export function topicSelection(
  zone: TopicZone,
  terms: Predicate[],
  bands?: TopicFeed['characterBands'],
): PageSelection {
  return {
    ...zoneListSelection(zone),
    ...(terms.length
      ? { filters: terms.map(({ property, scheme, concept }) => ({ property, scheme, concept, node: zone.node })) }
      : {}),
    ...(bands?.length ? { characterBands: { [zone.node]: bands } } : {}),
  };
}

/** A Zone can offer only terms represented in this list's own disclosed menu. */
export function matchingInterests(interests: Interest[], available?: Interest[]) {
  if (!available) return interests;
  const choices = new Map(available.map((term) => [interestKey(term), term]));
  return interests.flatMap((term) => choices.get(interestKey(term)) ?? []);
}

export function visibleInterests<T extends DiscoveryTerm>(terms: T[], hidden: DiscoveryTerm[]) {
  return terms.filter(
    (term) =>
      !hidden.some(
        (other) =>
          other.property === term.property &&
          other.concept === term.concept &&
          (!other.scheme || !term.scheme || term.scheme === other.scheme),
      ),
  );
}
