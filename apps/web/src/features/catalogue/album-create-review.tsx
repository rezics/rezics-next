import { CreateReviewEdit, CreateTermsReview, type EditCreateTerm } from './create-terms-review';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { pickText } from '@rezics/composition';
import type { Release } from '@rezics/definitions';
import { m } from '../../paraglide/messages.js';
import { StatementSummary, StatementTechnicalDetails } from './statement-summary';
import { albumDraft, albumFields, albumType, type AlbumItem } from './album-profile';
import type { TermDraft } from './create-subject';
import { creationStatement, type StatementInput } from './statement-editor';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ReadingDate } from '../pages/reading-date';
import { ResourceIdentifier } from '../../resource-identifier';
import { albumFieldLabel, type AlbumRow } from './album-create-guidance';
import { creditLabel, targetPeers } from './credit-fields';
import { useLayoutEffect, useRef } from 'react';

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
  editTerm,
  onJumpFact,
}: {
  item: AlbumItem;
  rows: readonly AlbumRow[];
  release: Release;
  locale: string;
  editTerm: EditCreateTerm;
  onJumpFact: (id: string) => void;
}) {
  const o = { locale: locale as never };
  const review = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    review.current?.focus({ preventScroll: true });
    review.current?.scrollIntoView?.({ block: 'start' });
  }, []);
  return (
    <section
      ref={review}
      tabIndex={-1}
      data-album-create-review
      className="min-w-0 space-y-4 scroll-mt-[4.5rem] outline-none"
      aria-label={m.album_create_review_title({}, o)}
    >
      <ContentItemHeading level={2} className="text-xl font-semibold">
        {m.album_create_review_title({}, o)}
      </ContentItemHeading>
      <p className="text-sm text-muted-foreground">{m.album_create_review_intro({}, o)}</p>
      <CreateTermsReview terms={item} heading={m.catalogue_create_terms({}, o)} locale={locale} editTerm={editTerm} />
      {rows.length > 0 && (
        <div className="min-w-0">
          <h3 className="font-semibold">{m.album_initial_facts({}, o)}</h3>
          {rows.map((row) => {
            const id = row.statement.property.id;
            const name = pickText(release.properties[id]?.labels ?? {}, locale);
            const label = albumFieldLabel(id, locale);
            const title = label || name.text || id;
            const related = Object.fromEntries(
              Object.values(row.picked ?? {}).map((target) => [
                target.id,
                { labels: { [locale]: target.title }, ...(target.types[0] ? { type: target.types[0] } : {}) },
              ]),
            );
            const chosen =
              row.statement.value.type === 'value' && typeof row.statement.value.content === 'string'
                ? row.picked?.[row.statement.value.content]
                : undefined;
            const detailId = 'album-review-' + row.id;
            return (
              <ContentItemFrame
                key={row.id}
                as="div"
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 border-b py-3 sm:grid-cols-[minmax(8rem,1fr)_minmax(0,2fr)_auto] [&_a]:underline [&_a]:underline-offset-4"
              >
                <ContentItemHeading
                  level={4}
                  className="text-sm font-medium text-muted-foreground"
                  lang={label ? locale : (name.lang ?? undefined)}
                >
                  {title}
                </ContentItemHeading>
                <div id={detailId} className="min-w-0 col-start-1 sm:col-start-2">
                  <StatementSummary
                    labelled
                    groupedDetails
                    qualifierLabel={(property) => creditLabel(property, locale)}
                    statement={creationStatement(row.statement, release)}
                    read={{ release, source: null, public: { related, subject: { type: item.type } } }}
                    locale={locale}
                  />
                  {chosen && targetPeers(chosen).length > 0 && (
                    <ResourceIdentifier value={chosen.id} peers={targetPeers(chosen)} locale={locale} />
                  )}
                </div>
                <div className="col-start-2 row-start-1 row-span-2 sm:col-start-3">
                  <CreateReviewEdit
                    label={m.people_profile_review_open({}, o) + ' · ' + title}
                    descriptionId={detailId}
                    edit={() => onJumpFact(row.id)}
                  />
                </div>
              </ContentItemFrame>
            );
          })}
        </div>
      )}
      <NativeDisclosure label={m.catalogue_creation_technical_details({}, o)}>
        <p>
          {m.people_profile_review_type({}, o)} · {pickText(release.types[albumType]?.labels ?? {}, locale).text} ·{' '}
          <code>{item.type}</code>
        </p>
        {rows.map(({ id, statement }) => (
          <StatementTechnicalDetails
            key={id}
            statement={creationStatement(statement, release)}
            release={release}
            locale={locale}
          />
        ))}
      </NativeDisclosure>
    </section>
  );
}

/** Confirmation describes the submitted release date and credits even when the separate reader is unavailable. */
export function SubmittedAlbumFacts({
  item,
  rows,
  locale,
}: {
  item: AlbumItem;
  rows: readonly AlbumRow[];
  locale: string;
}) {
  const o = { locale: locale as never };
  const credits = rows.filter(({ statement }) => statement.property.id === 'schema:contributor');
  const artists = (item.statements['schema:contributor'] ?? []).flatMap((statement, index) => {
    const id = statement.value.type === 'value' ? statement.value.content : null;
    const row = credits[index];
    if (!row) return [];
    const artist = typeof id === 'string' ? row?.picked?.[id] : undefined;
    if (!artist?.title) return [];
    const role = statement.qualifiers?.find((part) => part.property.id === 'wdt:P3831');
    const roleId = role?.value.type === 'value' ? role.value.content : null;
    const label = typeof roleId === 'string' ? row?.picked?.[roleId]?.title : undefined;
    return [
      <dd key={row.id}>
        <bdi>{artist.title}</bdi>
        {label && (
          <>
            {' '}
            · <bdi>{label}</bdi>
          </>
        )}
      </dd>,
    ];
  });
  const date = item.statements['schema:datePublished']?.[0]?.value;
  if (!artists.length && date?.type !== 'value') return null;
  return (
    <dl className="grid gap-3 text-sm">
      {!!artists.length && (
        <div>
          <dt className="text-muted-foreground">{m.relation_credit_artist({}, o)}</dt>
          {artists}
        </div>
      )}
      {date?.type === 'value' && (
        <div>
          <dt className="text-muted-foreground">{m.album_release_date({}, o)}</dt>
          <dd>
            <ReadingDate value={date.content} locale={locale} />
          </dd>
        </div>
      )}
    </dl>
  );
}
