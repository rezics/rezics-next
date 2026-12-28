import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { pickText } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useMemo, type MouseEvent, type Ref } from 'react';
import { m } from '../../paraglide/messages.js';
import { CHARACTER_QUALIFIER, VOICE_PROPERTY } from '../../subject/cast';
import { subjectHref } from '../../subject/subject-href';
import { CandidateValue } from './scalar-value';
import { spoilerLevel, type PageLink, type Related, type Snak } from './shared';
import { SpoilerBlur } from './values';
import {
  admittedQualifiers,
  appearanceProperty,
  appearanceRoleProperty,
  spoilerProperty,
  streamKindGroup,
  type CharacterAssociationRow,
  type CharacterAssociationStream,
  type CharacterRelationshipsRead,
  type UnavailableConfiguration,
} from '../catalogue/character-relationships/reading';

const characterRelationshipsActionClass = 'ui-control';
const characterRelationshipsSummaryClass =
  'cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const characterRelationshipsLinkClass = 'block w-fit max-w-full font-sans font-semibold underline';

const kindMessage = (kind: CharacterAssociationStream['kind'], locale: string) => {
  const o = { locale: locale as never };
  if (kind === 'appearance') return m.character_relationships_kind_appearance({}, o);
  if (kind === 'performance') return m.character_relationships_kind_performance({}, o);
  return m.character_relationships_kind_relationship({}, o);
};

const unavailableMessage = (id: UnavailableConfiguration['id'], locale: string) => {
  const o = { locale: locale as never };
  if (id === 'age-at-appearance') return m.character_relationships_age_unreleased({}, o);
  if (id === 'main-character-linkage') return m.character_relationships_main_unreleased({}, o);
  return m.character_relationships_relation_unreleased({}, o);
};

function CharacterRelationshipsUnavailable({
  items,
  locale,
}: {
  items: readonly UnavailableConfiguration[];
  locale: string;
}) {
  if (!items.length) return null;
  return (
    <ul data-slot="character-relationships-unreleased" className="space-y-2 text-sm text-muted-foreground">
      {items.map((item) => (
        <li key={item.id}>{unavailableMessage(item.id, locale)}</li>
      ))}
    </ul>
  );
}

type TargetVisit = (row: CharacterAssociationRow, event: MouseEvent<HTMLAnchorElement>) => void;

function itemId(snak: Snak) {
  return snak.property.data_type === 'wikibase-item' &&
    snak.value.type === 'value' &&
    typeof snak.value.content === 'string'
    ? snak.value.content
    : undefined;
}

type Reading = Extract<CharacterRelationshipsRead, { ok: true }>;

function workStatement(row: CharacterAssociationRow, stream: CharacterAssociationStream) {
  return (
    stream.direction === 'inverse' &&
    row.summary?.id === row.holder &&
    row.statement?.id === row.statementId &&
    row.statement.property.id === stream.property
  );
}

// Move only a single, disclosed season beside the work. Other parts stay in their original fields.
function namedSeason(row: CharacterAssociationRow, read: Reading, locale: string) {
  const stream = read.stream;
  if (!stream || stream.kind === 'relationship' || !workStatement(row, stream)) return;
  const descriptor = row.holderType && read.descriptors[row.holderType];
  if (!descriptor || !descriptor.ok || !admittedQualifiers(descriptor.descriptor, stream.property).includes('wdt:P518'))
    return;
  const parts = row.statement?.qualifiers.filter((part) => part.property.id === 'wdt:P518');
  if (!parts || parts.length !== 1 || !parts[0]) return;
  const id = itemId(parts[0]);
  if (!id || row.related[id]?.type !== 'schema:TVSeason') return;
  const { text, lang } = pickText(row.related[id].labels, locale);
  if (text) return { id, text, lang, snak: parts[0] };
}

// A concealed counterpart must not change a visible name. Compare only this disclosed window.
export function associationNames(read: Reading, locale: string) {
  const subjects: { id: string; label: string; season?: string | undefined }[] = [];
  const seasons = new Map<CharacterAssociationRow, ReturnType<typeof namedSeason>>();
  for (const row of read.rows) {
    const { summary, statement, related } = row;
    if (!summary || (statement && spoilerLevel(statement))) continue;
    const season = namedSeason(row, read, locale);
    if (season) seasons.set(row, season);
    subjects.push({ id: summary.id, label: summary.label?.value ?? '', season: season?.text });
    if (!statement) continue;
    for (const snak of [statement, ...statement.qualifiers]) {
      const id = itemId(snak);
      if (id && related[id]) subjects.push({ id, label: pickText(related[id].labels, locale).text });
    }
  }
  const peers = identityPeers(
    subjects,
    (item) => item.id,
    (item) => [item.label, item.season],
  );
  const displayName = (id: string, name: string | undefined) => {
    const label = name?.trim() || m.subject_value_unlabelled({}, { locale: locale as never });
    const matches = peers.get(id);
    return !name?.trim() || matches ? `${label} · ${shortenIdentifier(id, matches)}` : label;
  };
  return { displayName, seasons };
}

function AssociationStatement({
  row,
  stream,
  headingId,
  onTargetVisit,
  read,
  locale,
  names,
}: {
  row: CharacterAssociationRow;
  stream: CharacterAssociationStream;
  headingId: string;
  onTargetVisit: TargetVisit | undefined;
  read: Reading;
  locale: string;
  names: ReturnType<typeof associationNames>;
}) {
  const o = { locale: locale as never };
  // Performer, role and citation subjects return to the same association as the work link.
  const link = useMemo<PageLink>(
    () =>
      function AssociationLink(props) {
        return <a {...props} onClick={(event) => onTargetVisit?.(row, event)} />;
      },
    [row, onTargetVisit],
  );
  const descriptor = row.holderType ? read.descriptors[row.holderType] : undefined;
  const admitted = descriptor?.ok ? admittedQualifiers(descriptor.descriptor, stream.property) : undefined;
  if (!row.statement) return <p>{m.character_relationships_assertion_unavailable({}, o)}</p>;
  const statement = row.statement;
  const character = read.public.subject;
  const { displayName, seasons } = names;
  const exact = workStatement(row, stream);
  const appearance = exact && stream.property === appearanceProperty && itemId(statement) === character.id;
  const characters = statement.qualifiers.filter((part) => part.property.id === CHARACTER_QUALIFIER);
  const performer = itemId(statement);
  const playedCharacter =
    exact &&
    stream.kind === 'performance' &&
    stream.filter === character.id &&
    admitted?.includes(CHARACTER_QUALIFIER) &&
    performer &&
    row.related[performer] &&
    characters.length === 1 &&
    characters[0] &&
    itemId(characters[0]) === character.id &&
    row.related[character.id]
      ? characters[0]
      : undefined;
  const characterName = displayName(character.id, pickText(character.labels, locale).text);
  const roleOwner = appearance
    ? characterName
    : playedCharacter && performer && row.related[performer]
      ? displayName(performer, pickText(row.related[performer].labels, locale).text)
      : undefined;
  function value(snak: Snak) {
    const id = itemId(snak);
    const related: Related[string] | undefined = id ? row.related[id] : undefined;
    if (id && related) {
      const { text, lang } = pickText(related.labels, locale);
      const label = displayName(id, text);
      if (label !== text)
        return (
          <a
            className="text-destination hover:underline"
            href={subjectHref({ id: related.redirect ?? id, label: text }, locale).href}
            lang={lang ?? undefined}
            onClick={(event) => onTargetVisit?.(row, event)}
          >
            {label}
          </a>
        );
    }
    return <CandidateValue snak={snak} related={row.related} locale={locale} link={link} />;
  }
  // Cast credits name performers. Ordinary appearances point back to the character above.
  const target = stream.direction === 'forward' ? row.summary?.id : read.public.subject.id;
  const showValue = row.statement.value.type !== 'value' || row.statement.value.content !== target;
  return (
    <div className="space-y-1 text-sm">
      <div
        id={`${headingId}-facts`}
        className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 wrap-anywhere [&_a]:font-medium [&_a]:text-destination [&_a]:underline"
      >
        {appearance && !statement.qualifiers.some((snak) => snak.property.id === appearanceRoleProperty) && (
          <p>{m.character_relationships_appears({ name: characterName }, o)}</p>
        )}
        {playedCharacter ? (
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2" data-qualifier={CHARACTER_QUALIFIER}>
            {value(playedCharacter)}
            <span className="text-muted-foreground">
              {stream.property === VOICE_PROPERTY
                ? m.character_relationships_voiced_by({}, o)
                : m.character_relationships_played_by({}, o)}
            </span>
            {value(statement)}
          </div>
        ) : (
          showValue && (
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <p lang={read.labels[row.statement.property.id]?.lang ?? undefined} className="text-muted-foreground">
                {read.labels[row.statement.property.id]?.text || m.subject_value_unlabelled({}, o)}
              </p>
              {value(statement)}
            </div>
          )
        )}
        {row.statement.qualifiers.map((snak, index) => {
          if (snak === playedCharacter || snak === seasons.get(row)?.snak) return null;
          const unadmitted = admitted && !admitted.includes(snak.property.id);
          const age = snak.property.data_type === 'quantity' && snak.property.id !== spoilerProperty;
          const role =
            roleOwner &&
            snak.property.id === appearanceRoleProperty &&
            admitted?.includes(appearanceRoleProperty) &&
            snak.property.data_type === 'wikibase-item';
          const label = role ? m.character_relationships_role({ name: roleOwner }, o) : undefined;
          return (
            <div
              key={index}
              className="flex min-w-0 flex-wrap items-baseline gap-x-2"
              data-qualifier={snak.property.id}
              data-appearance-age={age ? 'true' : undefined}
              data-appearance-role={role && appearance ? 'true' : undefined}
              data-unadmitted={unadmitted ? 'true' : undefined}
            >
              <p
                lang={label ? locale : (read.labels[snak.property.id]?.lang ?? undefined)}
                className="text-muted-foreground"
              >
                {label || read.labels[snak.property.id]?.text || m.subject_value_unlabelled({}, o)}
              </p>
              {value(snak)}
              {unadmitted && (
                <p className="text-muted-foreground">{m.character_relationships_field_unreleased({}, o)}</p>
              )}
            </div>
          );
        })}
      </div>
      {descriptor && !descriptor.ok && <p role="status">{m.character_relationships_descriptor_unavailable({}, o)}</p>}
      {!!row.statement.references.length && (
        <details className="space-y-2">
          <DisclosureSummary className={characterRelationshipsSummaryClass}>
            {m.sources_citations({}, o)}
          </DisclosureSummary>
          {row.statement.references.map((reference, index) => (
            <div key={index} className="space-y-2 border-s-2 border-border ps-3">
              {reference.parts.length ? (
                reference.parts.map((snak, at) => (
                  <div key={at}>
                    <p lang={read.labels[snak.property.id]?.lang ?? undefined} className="text-muted-foreground">
                      {read.labels[snak.property.id]?.text || m.subject_value_unlabelled({}, o)}
                    </p>
                    <CandidateValue snak={snak} related={row.related} locale={locale} link={link} />
                  </div>
                ))
              ) : (
                <p>{m.value_reference_unavailable({}, o)}</p>
              )}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

export function CharacterRelationshipsGroups({
  id,
  locale,
  read,
  streamId,
  selectedWork,
  busy,
  sliceStatus,
  onSelectStream,
  onSelectWork,
  onCorrect,
  onMore,
  onPrevious,
  onRestart,
  onTargetVisit,
  canPrevious,
  returnChanged,
}: {
  id: string;
  locale: string;
  read: Reading;
  streamId: string;
  selectedWork?: string | undefined;
  busy?: boolean;
  sliceStatus?: Ref<HTMLParagraphElement>;
  onSelectStream?: (key: string) => void;
  onSelectWork?: (work: string | undefined) => void;
  onCorrect?: (
    row: CharacterAssociationRow,
    stream: CharacterAssociationStream,
    opener: HTMLButtonElement,
    keyboard: boolean,
  ) => void;
  onMore?: (event: MouseEvent<HTMLButtonElement>) => void;
  onPrevious?: (event: MouseEvent<HTMLButtonElement>) => void;
  onRestart?: (event: MouseEvent<HTMLButtonElement>) => void;
  onTargetVisit?: TargetVisit;
  canPrevious?: boolean;
  returnChanged?: boolean;
}) {
  const o = { locale: locale as never };
  const title = pickText(read.public.subject.labels, locale);
  const stream = read.stream;
  const names = associationNames(read, locale);
  const { displayName, seasons } = names;
  const direction = (item: CharacterAssociationStream) =>
    item.direction === 'forward'
      ? m.character_relationships_direction_forward({}, o)
      : m.character_relationships_direction_inverse({}, o);
  const description = (item: CharacterAssociationStream) => {
    if (item.kind === 'performance')
      return item.property === VOICE_PROPERTY
        ? m.character_relationships_voice({}, o)
        : m.character_relationships_cast({}, o);
    const label = item.label.text || kindMessage(item.kind, locale);
    return item.kind === 'appearance' ? label : `${label} · ${direction(item)}`;
  };
  const canChoose = onSelectStream && read.streams.length > 1;
  const issue = read.independentlyUnreadable;
  const groups = (['appearances', 'relationships', 'performances'] as const).map((group) => ({
    group,
    streams: read.streams.filter((item) => streamKindGroup(item.kind) === group),
  }));
  return (
    <div
      data-slot="character-relationships"
      className={
        onSelectStream
          ? 'min-w-0 space-y-3 [&_summary]:min-h-11 [&_summary]:py-3 [&_a]:min-h-11 [&_a]:inline-flex [&_a]:items-center [&_a]:underline-offset-4'
          : 'space-y-6'
      }
    >
      {onSelectStream && (
        <h2>
          <ContentItemTitleLink
            stretch={false}
            className={`${characterRelationshipsLinkClass} text-xl`}
            lang={title.lang ?? undefined}
            href={subjectHref({ id, label: title.text }, locale).href}
          >
            {displayName(id, title.text)}
          </ContentItemTitleLink>
        </h2>
      )}
      {!read.streams.length && (
        <p ref={sliceStatus} role="status" tabIndex={-1}>
          {m.character_relationships_no_stream({}, o)}
        </p>
      )}
      {stream && (
        <>
          {canChoose && (
            <Field>
              <FieldLabel htmlFor={streamId}>{m.character_relationships_stream({}, o)}</FieldLabel>
              <SharedSelect.Select
                value={stream.key}
                disabled={busy}
                items={read.streams.map((item) => ({
                  value: item.key,
                  label: description(item),
                }))}
                onValueChange={(value) => value !== null && onSelectStream?.(value)}
              >
                <SharedSelect.SelectTrigger
                  id={streamId}
                  className="min-w-0 w-full max-w-full whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:whitespace-normal"
                >
                  <SharedSelect.SelectValue />
                </SharedSelect.SelectTrigger>
                <SharedSelect.SelectContent>
                  {groups.map(
                    ({ group, streams }) =>
                      streams.length > 0 && (
                        <SharedSelect.SelectGroup key={group} data-slot={`character-relationships-${group}`}>
                          <SharedSelect.SelectLabel>
                            {group === 'appearances'
                              ? m.character_relationships_appearances({}, o)
                              : group === 'performances'
                                ? m.character_relationships_performances({}, o)
                                : m.character_relationships_relations({}, o)}
                          </SharedSelect.SelectLabel>
                          {streams.map((item) => (
                            <SharedSelect.SelectItem
                              key={item.key}
                              value={item.key}
                              className="min-w-0 whitespace-normal wrap-anywhere [&>span]:min-w-0 [&>span]:shrink [&>span]:whitespace-normal"
                            >
                              <span lang={item.kind === 'performance' ? locale : (item.label.lang ?? undefined)}>
                                {description(item)}
                              </span>
                            </SharedSelect.SelectItem>
                          ))}
                        </SharedSelect.SelectGroup>
                      ),
                  )}
                </SharedSelect.SelectContent>
              </SharedSelect.Select>
            </Field>
          )}
          <p
            ref={sliceStatus}
            role="status"
            tabIndex={-1}
            className="text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span className={canChoose ? 'sr-only' : 'font-medium'}>
              {stream.kind !== 'appearance' && stream.label.text && (
                <span className="sr-only">{kindMessage(stream.kind, locale)} · </span>
              )}
              {stream.kind === 'appearance' ? kindMessage(stream.kind, locale) : description(stream)}
            </span>
            {issue ? (
              <span className="block">
                {issue.reason === 'denied'
                  ? m.candidate_denied({}, o)
                  : issue.reason === 'invalid' || issue.reason === 'stale'
                    ? m.character_relationships_slice({}, o)
                    : m.character_relationships_endpoint_unreadable(
                        { stream: stream.label.text || kindMessage(stream.kind, locale) },
                        o,
                      )}
              </span>
            ) : (
              <>
                {read.count && (
                  <span className="block">
                    {m.character_relationships_count(
                      {
                        count: read.count.value,
                        accuracy: read.count.exact
                          ? m.character_relationships_exact({}, o)
                          : m.character_relationships_at_least({}, o),
                      },
                      o,
                    )}
                  </span>
                )}
                {!read.caughtUp && <span className="block">{m.character_relationships_pending({}, o)}</span>}
                {!read.rows.length && <span className="block">{m.character_relationships_empty({}, o)}</span>}
              </>
            )}
            {returnChanged && <span className="block">{m.character_relationships_return_changed({}, o)}</span>}
          </p>
          <ul
            className={
              onSelectStream
                ? 'divide-y divide-border [&>li]:scroll-mt-24 [&>li[data-selected]]:border-s-2 [&>li[data-selected]]:border-primary [&>li[data-selected]]:ps-3'
                : undefined
            }
          >
            {read.rows.map((row, index) => {
              const vanished = !row.summary;
              const season = seasons.get(row);
              const headingId = `${streamId}-row-${index}`;
              const selected = stream.kind === 'appearance' && selectedWork === row.holder;
              const collapsed = stream.kind === 'appearance' && !!selectedWork && !selected;
              const descriptor = row.holderType ? read.descriptors[row.holderType] : undefined;
              const canCorrect = row.statement && (vanished || !descriptor || descriptor.ok);
              const canFocus = stream.kind === 'appearance' && read.rows.length > 1 && (selected || !vanished);
              const level = row.statement ? spoilerLevel(row.statement) : 0;
              const item = (
                <>
                  <ContentItemHeading
                    level={onSelectStream ? 3 : 2}
                    id={headingId}
                    lang={row.summary?.label?.language}
                    className="font-sans text-[17px] leading-snug font-semibold whitespace-normal [overflow-wrap:anywhere] sm:text-lg md:text-xl"
                  >
                    {row.summary ? (
                      <ContentItemTitleLink
                        href={subjectHref({ id: row.summary.id, label: row.summary.label?.value ?? '' }, locale).href}
                        aria-describedby={season ? `${headingId}-season` : undefined}
                        className="hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                        onClick={(event) => onTargetVisit?.(row, event)}
                      >
                        {displayName(row.summary.id, row.summary.label?.value)}
                      </ContentItemTitleLink>
                    ) : (
                      m.character_relationships_vanished({}, o)
                    )}
                    {season && (
                      <span
                        data-qualifier={season.snak.property.id}
                        className="ms-2 inline-flex max-w-full items-center gap-2 text-sm font-normal"
                      >
                        <span aria-hidden="true">·</span>
                        <a
                          id={`${headingId}-season`}
                          href={subjectHref({ id: season.id, label: season.text }, locale).href}
                          lang={season.lang ?? undefined}
                          className="relative z-10 text-destination underline focus-visible:outline-2 focus-visible:outline-ring"
                          onClick={(event) => onTargetVisit?.(row, event)}
                        >
                          {displayName(season.id, season.text)}
                        </a>
                      </span>
                    )}
                  </ContentItemHeading>
                  <div
                    data-content-item-slot="preview"
                    hidden={collapsed}
                    className="min-w-0 space-y-3 text-sm leading-relaxed [&_a]:relative [&_a]:z-10 [&_a]:whitespace-normal [&_a]:[overflow-wrap:anywhere] [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring [&_button]:relative [&_button]:z-10 [&_summary]:relative [&_summary]:z-10"
                  >
                    {!vanished && (
                      <AssociationStatement
                        row={row}
                        headingId={headingId}
                        onTargetVisit={onTargetVisit}
                        stream={stream}
                        read={read}
                        locale={locale}
                        names={names}
                      />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1 empty:hidden">
                    {onCorrect && canCorrect && (
                      <Button
                        className={`${characterRelationshipsActionClass} relative z-10 px-2`}
                        variant="outline"
                        hidden={collapsed}
                        aria-describedby={vanished ? headingId : `${headingId} ${headingId}-facts`}
                        onClick={(event) => onCorrect(row, stream, event.currentTarget, event.detail === 0)}
                      >
                        {m.character_relationships_correct({}, o)}
                      </Button>
                    )}
                    {onSelectWork && canFocus && (
                      <Button
                        className={`${characterRelationshipsActionClass} relative z-10 px-2`}
                        aria-describedby={headingId}
                        disabled={busy}
                        variant="ghost"
                        aria-pressed={selected}
                        onClick={() => onSelectWork(selected ? undefined : row.holder)}
                      >
                        {selected
                          ? m.character_relationships_selected_work({}, o)
                          : m.character_relationships_switch({}, o)}
                      </Button>
                    )}
                  </div>
                </>
              );
              return (
                <li
                  key={`${row.holder}:${row.statementId}`}
                  data-slot="list-row"
                  data-relationship-row={index}
                  data-holder={row.holder}
                  data-statement={row.statementId}
                  data-selected={selected ? 'true' : undefined}
                  data-vanished={vanished ? 'true' : undefined}
                  aria-label={level > 0 ? m.character_relationships_concealed_row({}, o) : undefined}
                  aria-labelledby={level > 0 ? undefined : headingId}
                  tabIndex={-1}
                >
                  <ContentItemFrame as="div" className="min-w-0 space-y-1 py-3 sm:py-4">
                    {level > 0 ? (
                      <SpoilerBlur
                        label={m.character_relationships_spoiler_show({}, o)}
                        hideLabel={m.character_relationships_spoiler_hide({}, o)}
                        resetKey={row.statement?.rezics?.revision}
                        defer
                      >
                        {item}
                      </SpoilerBlur>
                    ) : (
                      item
                    )}
                  </ContentItemFrame>
                </li>
              );
            })}
          </ul>
          {((canPrevious && onPrevious) || (read.next && onMore) || onRestart) && (
            <div className="flex flex-wrap gap-2">
              {canPrevious && onPrevious && (
                <Button
                  className={characterRelationshipsActionClass}
                  variant="outline"
                  disabled={busy}
                  onClick={onPrevious}
                >
                  {m.character_relationships_previous({}, o)}
                </Button>
              )}
              {read.next && onMore && (
                <Button
                  className={characterRelationshipsActionClass}
                  variant="outline"
                  disabled={busy}
                  onClick={onMore}
                >
                  {m.character_relationships_more({}, o)}
                </Button>
              )}
              {onRestart && (
                <Button
                  className={characterRelationshipsActionClass}
                  variant="outline"
                  disabled={busy}
                  onClick={onRestart}
                >
                  {returnChanged
                    ? m.character_relationships_return_current({}, o)
                    : m.character_relationships_restart({}, o)}
                </Button>
              )}
            </div>
          )}
        </>
      )}
      {!!read.unavailable.length && (
        <details className="text-sm">
          <DisclosureSummary className={characterRelationshipsSummaryClass}>
            {m.rw_relations_fields({}, o)}
          </DisclosureSummary>
          <CharacterRelationshipsUnavailable items={read.unavailable} locale={locale} />
        </details>
      )}
    </div>
  );
}
