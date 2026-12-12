import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { pickText } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { ListRowLink } from '@rezics/ui/list-row';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import type { MouseEvent, ReactNode, Ref } from 'react';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import { CandidateValue } from './data';
import { spoilerLevel } from './shared';
import { SpoilerGate } from './values';
import {
  admittedQualifiers,
  appearanceRoleProperty,
  spoilerProperty,
  streamKindGroup,
  type CharacterAssociationRow,
  type CharacterAssociationStream,
  type CharacterRelationshipsRead,
  type UnavailableConfiguration,
} from '../catalogue/character-relationships/reading';

export const characterRelationshipsActionClass = 'h-auto min-h-7 max-w-full whitespace-normal [overflow-wrap:anywhere]';
export const characterRelationshipsSummaryClass =
  'cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
export const characterRelationshipsLinkClass = 'block w-fit max-w-full font-sans font-semibold underline';

const kindMessage = (kind: CharacterAssociationStream['kind'], locale: string) => {
  const o = { locale: locale as never };
  if (kind === 'appearance') return m.character_relationships_kind_appearance({}, o);
  if (kind === 'voice') return m.character_relationships_kind_voice({}, o);
  return m.character_relationships_kind_relationship({}, o);
};

const unavailableMessage = (id: UnavailableConfiguration['id'], locale: string) => {
  const o = { locale: locale as never };
  if (id === 'age-at-appearance') return m.character_relationships_age_unreleased({}, o);
  if (id === 'main-character-linkage') return m.character_relationships_main_unreleased({}, o);
  return m.character_relationships_relation_unreleased({}, o);
};

export function CharacterRelationshipsUnavailable({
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

function AssociationStatement({
  row,
  stream,
  read,
  locale,
  onCorrect,
}: {
  row: CharacterAssociationRow;
  stream: CharacterAssociationStream;
  read: Extract<CharacterRelationshipsRead, { ok: true }>;
  locale: string;
  onCorrect?: (
    row: CharacterAssociationRow,
    stream: CharacterAssociationStream,
    opener: HTMLButtonElement,
    keyboard: boolean,
  ) => void;
}) {
  const o = { locale: locale as never };
  const descriptor = row.holderType ? read.descriptors[row.holderType] : undefined;
  const admitted = descriptor?.ok ? admittedQualifiers(descriptor.descriptor, stream.property) : undefined;
  const descriptorFailed = row.holderType && descriptor && !descriptor.ok;
  if (!row.statement) return <p>{m.character_relationships_assertion_unavailable({}, o)}</p>;
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">{kindMessage(stream.kind, locale)}</p>
      <p className="text-muted-foreground">
        {stream.direction === 'forward'
          ? m.character_relationships_direction_forward({}, o)
          : m.character_relationships_direction_inverse({}, o)}
      </p>
      <div>
        <p lang={read.labels[row.statement.property.id]?.lang ?? undefined} className="text-muted-foreground">
          {read.labels[row.statement.property.id]?.text || m.subject_value_unlabelled({}, o)}
        </p>
        <CandidateValue snak={row.statement} related={row.related} locale={locale} />
      </div>
      {row.statement.qualifiers.map((snak, index) => {
        const unadmitted = admitted && !admitted.includes(snak.property.id);
        const age = snak.property.data_type === 'quantity' && snak.property.id !== spoilerProperty;
        const role = snak.property.id === appearanceRoleProperty;
        return (
          <div
            key={index}
            data-qualifier={snak.property.id}
            data-appearance-age={age ? 'true' : undefined}
            data-appearance-role={role ? 'true' : undefined}
            data-unadmitted={unadmitted ? 'true' : undefined}
          >
            <p lang={read.labels[snak.property.id]?.lang ?? undefined} className="text-muted-foreground">
              {read.labels[snak.property.id]?.text || m.subject_value_unlabelled({}, o)}
            </p>
            <CandidateValue snak={snak} related={row.related} locale={locale} />
            {unadmitted && <p className="text-muted-foreground">{m.character_relationships_field_unreleased({}, o)}</p>}
          </div>
        );
      })}
      {descriptorFailed && <p role="status">{m.character_relationships_descriptor_unavailable({}, o)}</p>}
      <details className="space-y-2">
        <DisclosureSummary className={characterRelationshipsSummaryClass}>
          {m.sources_citations({}, o)}
        </DisclosureSummary>
        {row.statement.references.length ? (
          row.statement.references.map((reference, index) => (
            <div key={index} className="space-y-2 border-s-2 border-border ps-3">
              {reference.parts.length ? (
                reference.parts.map((snak, at) => (
                  <div key={at}>
                    <p lang={read.labels[snak.property.id]?.lang ?? undefined} className="text-muted-foreground">
                      {read.labels[snak.property.id]?.text || m.subject_value_unlabelled({}, o)}
                    </p>
                    <CandidateValue snak={snak} related={row.related} locale={locale} />
                  </div>
                ))
              ) : (
                <p>{m.value_reference_unavailable({}, o)}</p>
              )}
            </div>
          ))
        ) : (
          <p>{m.sources_no_citations({}, o)}</p>
        )}
      </details>
      {onCorrect && (
        <Button
          className={characterRelationshipsActionClass}
          variant="outline"
          onClick={(event) => onCorrect(row, stream, event.currentTarget, event.detail === 0)}
        >
          {m.character_relationships_correct({}, o)}
        </Button>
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
  read: Extract<CharacterRelationshipsRead, { ok: true }>;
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
  onTargetVisit?: (row: CharacterAssociationRow, event: MouseEvent<HTMLAnchorElement>) => void;
  canPrevious?: boolean;
  returnChanged?: boolean;
}) {
  const o = { locale: locale as never };
  const title = pickText(read.public.subject.labels, locale);
  const stream = read.stream;
  const groups = (['appearances', 'relationships', 'voice'] as const).map((group) => ({
    group,
    streams: read.streams.filter((item) => streamKindGroup(item.kind) === group),
  }));
  return (
    <div
      data-slot="character-relationships"
      className={
        onSelectStream
          ? 'min-w-0 space-y-3 [&_button]:min-h-11 [&_summary]:min-h-11 [&_summary]:py-3 [&_a]:min-h-11 [&_a]:inline-flex [&_a]:items-center [&_a]:underline-offset-4'
          : 'space-y-6'
      }
    >
      <a
        className={`${characterRelationshipsLinkClass} text-xl`}
        lang={title.lang ?? undefined}
        href={subjectHref({ id, label: title.text }, locale).href}
      >
        {title.text || m.subject_value_unlabelled({}, o)}
      </a>
      {onSelectStream ? (
        <details className="text-sm">
          <DisclosureSummary className={`${characterRelationshipsSummaryClass} min-h-11 py-3`}>
            {m.rw_relations_fields({}, o)}
          </DisclosureSummary>
          <div className="space-y-3 border-s-2 ps-4 text-muted-foreground">
            <p>{m.character_relationships_intro({}, o)}</p>
            <CharacterRelationshipsUnavailable items={read.unavailable} locale={locale} />
          </div>
        </details>
      ) : (
        <>
          <CharacterRelationshipsUnavailable items={read.unavailable} locale={locale} />
          <ul className="flex flex-wrap gap-2 text-sm">
            {groups.map(({ group, streams }) =>
              streams.length ? (
                <li key={group} data-slot={`character-relationships-${group}`}>
                  {group === 'appearances'
                    ? m.character_relationships_appearances({}, o)
                    : group === 'voice'
                      ? m.character_relationships_voice({}, o)
                      : m.character_relationships_relations({}, o)}
                  {` (${streams.length})`}
                </li>
              ) : null,
            )}
          </ul>
        </>
      )}
      {read.independentlyUnreadable && (
        <p role="status">
          {m.character_relationships_endpoint_unreadable({ stream: read.independentlyUnreadable.key }, o)}
        </p>
      )}
      {!read.streams.length && (
        <p ref={sliceStatus} role="status" tabIndex={-1}>
          {m.character_relationships_no_stream({}, o)}
        </p>
      )}
      {stream && (
        <>
          <Field>
            <FieldLabel htmlFor={streamId}>{m.character_relationships_stream({}, o)}</FieldLabel>
            <SharedSelect.Select
              value={stream.key}
              disabled={busy}
              items={read.streams.map((item) => ({
                value: item.key,
                label: `${kindMessage(item.kind, locale)} · ${item.label.text || m.subject_value_unlabelled({}, o)}`,
              }))}
              onValueChange={(value) => value !== null && onSelectStream?.(value)}
            >
              <SharedSelect.SelectTrigger
                id={streamId}
                className={
                  onSelectStream
                    ? 'min-w-0 w-full max-w-full whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:whitespace-normal'
                    : 'min-w-0 max-w-full'
                }
              >
                <SharedSelect.SelectValue />
              </SharedSelect.SelectTrigger>
              <SharedSelect.SelectContent>
                {onSelectStream ? (
                  groups.map(
                    ({ group, streams }) =>
                      streams.length > 0 && (
                        <SharedSelect.SelectGroup key={group} data-slot={`character-relationships-${group}`}>
                          <SharedSelect.SelectLabel>
                            {group === 'appearances'
                              ? m.character_relationships_appearances({}, o)
                              : group === 'voice'
                                ? m.character_relationships_voice({}, o)
                                : m.character_relationships_relations({}, o)}
                          </SharedSelect.SelectLabel>
                          {streams.map((item) => (
                            <SharedSelect.SelectItem
                              key={item.key}
                              value={item.key}
                              className="min-w-0 whitespace-normal wrap-anywhere [&>span]:min-w-0 [&>span]:shrink [&>span]:whitespace-normal"
                            >
                              <span lang={item.label.lang ?? undefined}>
                                {item.label.text || m.subject_value_unlabelled({}, o)}
                              </span>
                              {' · '}
                              {item.direction === 'forward'
                                ? m.character_relationships_direction_forward({}, o)
                                : m.character_relationships_direction_inverse({}, o)}
                            </SharedSelect.SelectItem>
                          ))}
                        </SharedSelect.SelectGroup>
                      ),
                  )
                ) : (
                  <SharedSelect.SelectGroup>
                    {read.streams.map((item) => (
                      <SharedSelect.SelectItem key={item.key} value={item.key} lang={item.label.lang ?? undefined}>
                        {`${kindMessage(item.kind, locale)} · ${item.label.text || m.subject_value_unlabelled({}, o)}`}
                      </SharedSelect.SelectItem>
                    ))}
                  </SharedSelect.SelectGroup>
                )}
              </SharedSelect.SelectContent>
            </SharedSelect.Select>
          </Field>
          <p
            className={onSelectStream ? 'text-sm text-muted-foreground' : undefined}
            ref={sliceStatus}
            role="status"
            tabIndex={-1}
          >
            {m.character_relationships_slice({}, o)}{' '}
            {read.count &&
              m.character_relationships_count(
                {
                  count: read.count.value,
                  accuracy: read.count.exact
                    ? m.character_relationships_exact({}, o)
                    : m.character_relationships_at_least({}, o),
                },
                o,
              )}
          </p>
          {!read.caughtUp && <p role="status">{m.character_relationships_pending({}, o)}</p>}
          {returnChanged && <p role="status">{m.character_relationships_return_changed({}, o)}</p>}
          {!read.rows.length && !read.independentlyUnreadable && <p>{m.character_relationships_empty({}, o)}</p>}
          <ul
            className={
              onSelectStream
                ? 'divide-y divide-border [&>li]:scroll-mt-24 [&>li[data-selected]]:border-s-2 [&>li[data-selected]]:border-primary [&>li[data-selected]]:ps-3'
                : undefined
            }
          >
            {read.rows.map((row, index) => {
              const vanished = !row.summary;
              const selected = selectedWork === row.holder;
              const level = row.statement ? spoilerLevel(row.statement) : 0;
              const item = (
                <>
                  {row.summary ? (
                    <ListRowLink
                      href={subjectHref({ id: row.summary.id, label: row.summary.label?.value ?? '' }, locale).href}
                      lang={row.summary.label?.language}
                      aria-labelledby={`${streamId}-row-${index}`}
                      onClick={(event) => onTargetVisit?.(row, event)}
                    >
                      {row.summary.label?.value || m.subject_value_unlabelled({}, o)}
                    </ListRowLink>
                  ) : (
                    <p>{m.character_relationships_vanished({}, o)}</p>
                  )}
                  <ContentItemHeading
                    id={`${streamId}-row-${index}`}
                    lang={row.summary?.label?.language}
                    className="font-sans text-[17px] leading-snug font-semibold whitespace-normal [overflow-wrap:anywhere] sm:text-lg md:text-xl"
                  >
                    {row.summary
                      ? row.summary.label?.value || m.subject_value_unlabelled({}, o)
                      : m.character_relationships_unresolved({}, o)}
                  </ContentItemHeading>
                  {stream.kind === 'appearance' && onSelectWork && (
                    <Button
                      className={characterRelationshipsActionClass}
                      disabled={busy}
                      variant={selected ? 'default' : 'outline'}
                      aria-pressed={selected}
                      onClick={() => onSelectWork(selected ? undefined : row.holder)}
                    >
                      {selected
                        ? m.character_relationships_selected_work({}, o)
                        : m.character_relationships_switch({}, o)}
                    </Button>
                  )}
                  <div
                    data-content-item-slot="preview"
                    hidden={stream.kind === 'appearance' && !!selectedWork && !selected}
                    className="min-w-0 space-y-3 text-sm leading-relaxed [&_a]:relative [&_a]:z-10 [&_a]:whitespace-normal [&_a]:[overflow-wrap:anywhere] [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring [&_button]:relative [&_button]:z-10 [&_summary]:relative [&_summary]:z-10"
                  >
                    {vanished ? (
                      onCorrect &&
                      row.statement && (
                        <Button
                          className={characterRelationshipsActionClass}
                          variant="outline"
                          onClick={(event) => onCorrect(row, stream, event.currentTarget, event.detail === 0)}
                        >
                          {m.character_relationships_correct({}, o)}
                        </Button>
                      )
                    ) : (
                      <AssociationStatement
                        row={row}
                        stream={stream}
                        read={read}
                        locale={locale}
                        {...(onCorrect ? { onCorrect } : {})}
                      />
                    )}
                    <details className="border-t border-border pt-3 text-sm">
                      <DisclosureSummary className={characterRelationshipsSummaryClass}>
                        {m.catalogue_technical_details({}, o)}
                      </DisclosureSummary>
                      <dl className="mt-3 space-y-2 [&_dd]:break-all [&_dd]:font-mono [&_dd]:text-xs">
                        <div>
                          <dt>{m.character_relationships_holder({}, o)}</dt>
                          <dd>{row.holder}</dd>
                        </div>
                        <div>
                          <dt>{m.character_relationships_stream({}, o)}</dt>
                          <dd>{stream.property}</dd>
                        </div>
                        <div>
                          <dt>{m.catalogue_statement_id({}, o)}</dt>
                          <dd>{row.statementId}</dd>
                        </div>
                      </dl>
                    </details>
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
                  aria-labelledby={level > 0 ? undefined : `${streamId}-row-${index}`}
                  tabIndex={-1}
                >
                  <ContentItemFrame as="div" className="min-w-0 space-y-3 py-3 sm:py-4">
                    {level > 0 ? (
                      <SpoilerGate
                        label={m.character_relationships_spoiler_show({}, o)}
                        hideLabel={m.character_relationships_spoiler_hide({}, o)}
                        unmountOnHide
                      >
                        {item}
                      </SpoilerGate>
                    ) : (
                      item
                    )}
                  </ContentItemFrame>
                </li>
              );
            })}
          </ul>
          {stream.kind === 'appearance' && selectedWork && (
            <p className="text-sm text-muted-foreground">{m.character_relationships_work_scope({}, o)}</p>
          )}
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
              <Button className={characterRelationshipsActionClass} variant="outline" disabled={busy} onClick={onMore}>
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
        </>
      )}
    </div>
  );
}

export function CharacterRelationshipsHeading({ locale, actions }: { locale: string; actions?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-2">
        <h1 className="font-sans text-3xl font-semibold tracking-tight">
          {m.character_relationships_title({}, { locale: locale as never })}
        </h1>
        <p className="max-w-prose text-muted-foreground">
          {m.character_relationships_intro({}, { locale: locale as never })}
        </p>
      </div>
      {actions}
    </div>
  );
}
