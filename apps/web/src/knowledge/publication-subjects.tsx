import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { bookSubjectPageSize } from '../books/book-subjects-read';
import { useSubjectLabels } from '../subject/public-labels';
import { subjectHref } from '../subject/subject-href';
import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { knowledgeActionLink, knowledgeControl } from './workspace';

type Comparison = { primary: string; peers: string[]; other: string[]; action: string };

function PublicationSubjectLinks({
  ids,
  locale,
  comparison,
}: {
  ids: string[];
  locale: string;
  comparison?: Comparison | undefined;
}) {
  const peers = comparison?.peers ?? ids;
  const labels = useSubjectLabels(ids);
  const duplicates = identityPeers(
    ids,
    (id) => id,
    (id) => [labels.get(id)],
  );
  return ids.map((id) => {
    const label = labels.get(id);
    return (
      <li key={id}>
        <a
          className={knowledgeActionLink}
          href={subjectHref({ id, label: label ?? '' }, locale).href}
          target="_blank"
          rel="noreferrer"
        >
          <bdi>{label ?? shortenIdentifier(id, peers)}</bdi>
          {label && (comparison || duplicates.has(id)) && (
            <span className="ms-2 font-mono text-xs text-muted-foreground">{shortenIdentifier(id, peers)}</span>
          )}
        </a>
        {comparison && (
          <span className="ms-1 text-sm font-medium">
            {comparison.primary === id && (
              <span className="me-2">{m.knowledge_subject({}, { locale: locale as never })}</span>
            )}
            {!comparison.other.includes(id) && <strong>{comparison.action}</strong>}
          </span>
        )}
      </li>
    );
  });
}

/** The preview owns membership. Public labels are optional, fetched four at a time. */
export function PublicationSubjects({
  ids,
  locale,
  comparison,
}: {
  ids: string[];
  locale: string;
  comparison?: Comparison | undefined;
}) {
  const [pages, setPages] = useState(1);
  const options = { locale: locale as never };
  // Surface membership changes even when both lists have many shared Subjects.
  const changed = comparison ? ids.filter((id) => !comparison.other.includes(id)) : [];
  const ordered = changed.length ? [...changed, ...ids.filter((id) => !changed.includes(id))] : ids;
  return (
    <div className="min-w-0 border-t border-border pt-3 text-sm">
      <p className="font-medium">
        {comparison ? m.following_kind_subject({}, options) : m.knowledge_publication_subjects({}, options)} (
        {ids.length})
        {comparison && changed.length > 0 && (
          <>
            {' '}
            · {comparison.action} {changed.length}
          </>
        )}
      </p>
      <ul className="flex min-w-0 flex-wrap gap-x-4">
        {Array.from({ length: pages }, (_, page) => (
          <PublicationSubjectLinks
            key={page}
            ids={ordered.slice(page * bookSubjectPageSize, (page + 1) * bookSubjectPageSize)}
            locale={locale}
            comparison={comparison}
          />
        ))}
      </ul>
      {pages * bookSubjectPageSize < ids.length && (
        <Button type="button" variant="outline" className={knowledgeControl} onClick={() => setPages(pages + 1)}>
          {m.disclosure_show_more({}, options)}
        </Button>
      )}
    </div>
  );
}
