import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import type { PresentedReadingDestination } from '@rezics/operations/resource';
import { useEffect, useState } from 'react';
import { atlasListHref } from '../../../atlas/address';
import { SubjectChangesLink } from '../../../features/catalogue/subject-changes-link';
import { valueEvidenceHref } from '../../../features/catalogue/value-evidence';
import { valueLink } from '../../../features/catalogue/value-link';
import { KnowledgeSubjectNoteAction } from '../../../knowledge/note-action';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';

type Placement = Extract<PresentedReadingDestination, { state: 'available' }>;

// Only an anonymous Global Sources read can offer a revision-pinned citation. Personal reading choices
// never travel to the map, a new notebook or the public research page.
export function PlacementReferences({ destination, chapterId }: { destination: Placement; chapterId: string }) {
  const locale = getLocale();
  const { holderId, holderTitle, context, statement, series } = destination;
  const [evidence, setEvidence] = useState<{ source: Placement; locale: string; href: string }>();
  const title = holderTitle || m.subject_value_unlabelled();
  const property = 'rezics:chapter';
  useEffect(() => {
    if (context !== PAGE_GLOBAL_CONTEXT) return;
    let active = true;
    void valueEvidenceHref(
      { id: holderId, title: { text: title }, context, statement: { id: statement, property: { id: property } } },
      locale,
    )
      .then((href) => {
        if (active && href) setEvidence({ source: destination, locale, href });
      })
      .catch(() => {
        /* The exact value remains available when the browser cannot prepare a Sources link. */
      });
    return () => {
      active = false;
    };
  }, [context, destination, holderId, locale, statement, title]);
  const exact = valueLink(subjectHref({ id: holderId, label: title }, locale).href, {
    id: holderId,
    property,
    statement,
    context,
  });
  const link = 'ui-touch-target inline-flex items-center text-sm text-primary underline underline-offset-4';
  return (
    <div className="grid min-w-0 gap-1 text-sm">
      <div className="flex flex-wrap items-center gap-x-4">
        <bdi className="font-medium">{title}</bdi>
        <a className={link} href={exact}>
          {m.sources_view_fact()}
        </a>
        {context === PAGE_GLOBAL_CONTEXT && (
          <>
            {evidence?.source === destination && evidence.locale === locale && (
              <a className={link} href={evidence.href}>
                {m.subject_sources()}
              </a>
            )}
            <SubjectChangesLink id={holderId} title={title} locale={locale} />
            <a className={link} href={atlasListHref({ scope: 'public', subjectId: series?.id ?? holderId })}>
              {m.atlas_entry_subject()}
            </a>
          </>
        )}
      </div>
      {context === PAGE_GLOBAL_CONTEXT && <KnowledgeSubjectNoteAction subjectId={chapterId} locale={locale} />}
    </div>
  );
}
