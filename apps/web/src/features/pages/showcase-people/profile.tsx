import type { ReactNode } from 'react';
import { PeopleDetailsHref } from './presentation';
import { pickText, platformRegistry } from '@rezics/composition';
import { projectReadingDocument } from '../reading-overview';
import type { PageDocument } from '../render';
import { DescriptionPassage } from '../subject-passage';

export type PeopleFamily = 'character' | 'person' | 'organization';

/** Exact public families only. Accounts retain their own identity and reader lifetime. */
export function peopleOverviewFamily(
  type: string | undefined,
  view: string,
  account: boolean,
): PeopleFamily | undefined {
  if (account || view !== 'overview') return;
  if (type === 'wd:Q95074') return 'character';
  if (type === 'schema:Person') return 'person';
  if (type === 'schema:Organization') return 'organization';
}

const discussionNodes = new Set(['ThreadList', 'ReviewList']);

/** Reuse the page projection: native plans, node ids and order within each stream stay intact. */
export function peopleOverviewParts(document: PageDocument) {
  const layout = (type: string) => !!platformRegistry.components.find((entry) => entry.type === type)?.slots?.length;
  return {
    exploration: projectReadingDocument(
      document,
      (node) => discussionNodes.has(node.type) || node.type === 'Sources' || node.type === 'Summary',
    ),
    discussion: projectReadingDocument(document, (node) => !discussionNodes.has(node.type) && !layout(node.type)),
  };
}

/** Terms supply short context; the family's native reader owns the admitted biography document. */
export function PeopleProfileContext({
  descriptions,
  locale,
  children,
  detailsHref,
}: {
  descriptions?: Record<string, string>;
  locale: string;
  children?: ReactNode;
  detailsHref?: string | null | undefined;
}) {
  const description = pickText(descriptions ?? {}, locale);
  if (!description.text && !children) return null;
  return (
    <div data-slot="people-profile-context" className="min-w-0 space-y-3">
      {description.text && (
        <div className="text-muted-foreground">
          <DescriptionPassage book text={description.text} language={description.lang ?? undefined} locale={locale} />
        </div>
      )}
      <PeopleDetailsHref.Provider value={detailsHref}>{children}</PeopleDetailsHref.Provider>
    </div>
  );
}
