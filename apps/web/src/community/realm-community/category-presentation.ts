import { BookOpen, Lightbulb, UserRound, type LucideIcon } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import type { RealmPublicationCategory } from '../contract/visit';
import type { PublishedSubject } from '../realm-page-model';
import { matchesCategory } from '../realm-category';

export const categories = ['characters', 'works', 'concepts'] as const satisfies readonly RealmPublicationCategory[];

export const categoryPresentation = {
  characters: {
    icon: UserRound,
    title: () => m.character_person_characters(),
    guide: () => m.rw_discover_characters(),
    description: () => m.rwcatbrowse_character_about(),
    accent: 'border-s-chart-1',
  },
  works: {
    icon: BookOpen,
    title: () => m.rwcatbrowse_works(),
    guide: () => m.rwcatbrowse_work_guide(),
    description: () => m.rwcatbrowse_work_about(),
    accent: 'border-s-chart-2',
  },
  concepts: {
    icon: Lightbulb,
    title: () => m.rwcatbrowse_concepts(),
    guide: () => m.rwcatbrowse_concept_guide(),
    description: () => m.rwcatbrowse_concept_about(),
    accent: 'border-s-chart-3',
  },
} satisfies Record<RealmPublicationCategory, {
  icon: LucideIcon;
  title: () => string;
  guide: () => string;
  description: () => string;
  accent: string;
}>;

export function subjectTitle(subject: PublishedSubject, locale: string) {
  return (
    subject.labels[locale]?.trim() ||
    subject.label?.trim() ||
    subject.labels.en?.trim() ||
    Object.values(subject.labels).find((label) => label.trim())?.trim()
  );
}

/** A few names from Home help distinguish shelves. They never supply membership, counts or follow targets. */
export function categoryExamples(
  items: readonly PublishedSubject[],
  category: RealmPublicationCategory,
  locale: string,
) {
  const names = new Set<string>();
  for (const item of items) {
    if (!item.primaryType || !matchesCategory({ type: item.primaryType, types: item.types }, category)) continue;
    const label = subjectTitle(item, locale);
    if (label) names.add(label);
    if (names.size === 3) break;
  }
  return [...names];
}
