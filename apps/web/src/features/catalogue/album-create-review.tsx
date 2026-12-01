import { CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { m } from '../../paraglide/messages.js';
import { StatementSummary } from './statement-summary';
import { albumDraft, albumFields, albumType, type AlbumItem } from './album-profile';
import type { TermDraft } from './create-subject';
import { creationStatement, type StatementInput } from './statement-editor';
import { DefinitionMeaning } from './definition-meaning';
import { useLayoutEffect, useRef } from 'react';

const wrap = 'h-auto min-h-7 max-w-full whitespace-normal [overflow-wrap:anywhere] text-center';

export function albumCreateFingerprint(
  release: Release,
  terms: readonly TermDraft[],
  statements: readonly StatementInput[],
) {
  const { item } = albumDraft(release, [...terms], [...statements]);
  return JSON.stringify({ item, admitted: albumFields(release) });
}

export function AlbumCreateReview({
  item,
  rows,
  release,
  locale,
  stale,
  editTerm,
  onJumpFact,
  onBack,
}: {
  item: AlbumItem;
  rows: readonly { id: string; statement: StatementInput }[];
  release: Release;
  locale: string;
  stale: boolean;
  editTerm: EditCreateTerm;
  onJumpFact: (id: string) => void;
  onBack: () => void;
}) {
  const o = { locale: locale as never };
  const staleMessage = useRef<HTMLParagraphElement>(null);
  const wasStale = useRef(false);
  useLayoutEffect(() => {
    if (stale && !wasStale.current && !document.activeElement?.matches('input, textarea, select'))
      staleMessage.current?.focus();
    wasStale.current = stale;
  }, [stale]);
  return (
    <section
      data-album-create-review
      className="min-w-0 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5"
      aria-label={m.album_create_review_title({}, o)}
    >
      <ContentItemHeading level={2} className="text-lg font-semibold">
        {m.album_create_review_title({}, o)}
      </ContentItemHeading>
      <p className="text-sm text-muted-foreground">{m.album_create_review_intro({}, o)}</p>
      {stale && (
        <p ref={staleMessage} role="status" tabIndex={-1} className="text-sm">
          {m.catalogue_create_review_stale({}, o)}
        </p>
      )}
      <div className="min-w-0 space-y-2">
        <h3 className="text-sm font-semibold">{m.people_profile_review_type({}, o)}</h3>
        <p>
          <DefinitionMeaning values={release.types[albumType]?.labels} locale={locale} />
        </p>
        <p>
          <code className="break-all">{item.type}</code>
        </p>
      </div>
      <CreateTermsReview terms={item} heading={m.catalogue_create_terms({}, o)} locale={locale} editTerm={editTerm} />
      <div className="min-w-0 space-y-3">
        <h3 className="text-sm font-semibold">{m.album_initial_facts({}, o)}</h3>
        {rows.map((row, index) => {
          const name = pickText(release.properties[row.statement.property.id]?.labels ?? {}, locale);
          return (
            <ContentItemFrame key={row.id} as="div" className="min-w-0 space-y-3 rounded-xl bg-muted/30 p-4">
              <ContentItemHeading level={3} className="text-base font-semibold" lang={name.lang ?? undefined}>
                {name.text || row.statement.property.id}
                {` · ${index + 1}`}
              </ContentItemHeading>
              <StatementSummary
                statement={creationStatement(row.statement, release)}
                read={{ release, source: null, public: { related: {}, subject: { type: item.type } } }}
                locale={locale}
              />
              <Button type="button" variant="outline" className={wrap} onClick={() => onJumpFact(row.id)}>
                {m.people_profile_review_open({}, o)}
              </Button>
            </ContentItemFrame>
          );
        })}
      </div>
      <p className="text-sm text-muted-foreground">{m.album_create_review_native({}, o)}</p>
      <Button type="button" variant="outline" className={wrap} onClick={onBack}>
        {m.character_create_back({}, o)}
      </Button>
    </section>
  );
}
