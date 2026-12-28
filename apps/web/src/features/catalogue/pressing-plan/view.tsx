import { pickText } from '@rezics/composition';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import type { RelationProposal, RelationRead, RelationTransport } from '../../../subject/relation-candidates';
import { readCreatedCatalogueSubject } from '../create-subject-actions';
import { targetChoices, TargetDistinction, type ScopedTargetSearch } from '../credit-fields';
import { useEditorLifetime } from '../editor-lifetime';
import { RelationEditorNavigation } from '../relation-editor-navigation';
import { orderingUncertain, sendOrdering } from '../work-parts-ordering';
import { concepts, conflict, reviewTrack, targets, type TrackDraft, type TrackLookup, type TrackRow } from './model';

const limit = 32;
const blank: TrackDraft = { position: '', locator: '' };
type Editing = { draft: TrackDraft; key?: string };
type Review = { key: string; outcome: Awaited<ReturnType<typeof reviewTrack>> };
const lookupIdentity: TrackLookup = (id) => readCreatedCatalogueSubject({ data: id });

export function PressingPlan({
  locale,
  read,
  search,
  transport,
  lookup = lookupIdentity,
  back,
}: {
  locale: string;
  read: Extract<RelationRead, { ok: true }>;
  search: ScopedTargetSearch;
  transport: RelationTransport;
  lookup?: TrackLookup | undefined;
  back: () => void;
}) {
  const o = { locale: locale as never };
  const mount = useEditorLifetime();
  const holder = read.public.subject;
  const [rows, update] = useState<TrackRow[]>([]);
  const [editing, edit] = useState<Editing | undefined>({ draft: blank });
  const [review, setReview] = useState<Review>();
  const [busy, setBusy] = useState<string>();
  const [discard, setDiscard] = useState<string>();
  const running = useRef(false);
  const fieldId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const position = useRef<HTMLInputElement>(null);
  const boundary = useRef<HTMLDivElement>(null);
  const focus = useRef<string | undefined>('heading');
  const draft = editing?.draft;
  const conflictKind = draft && conflict(rows, draft, editing?.key);
  const confirmation = typeof review?.outcome === 'object' ? review : undefined;
  const locked = !!busy || !!confirmation || !!discard;
  const unsent = rows.some((row) => !row.result?.ok);
  const dirty = unsent || !!(draft && (draft.target || draft.concept || draft.position || draft.locator));
  const pending = !!busy || rows.some((row) => orderingUncertain(row.result));
  const findTrack = useMemo(() => targetChoices(search, targets), [search]);
  const findConcept = useMemo(() => targetChoices(search, concepts), [search]);
  const name = pickText(holder.labels, locale).text;
  const trackLabel = (value: string) => m.music_listing_track({ position: value }, o);
  const placement = m.music_plan_placement({}, o);
  const target = m.music_plan_target({}, o);
  useLayoutEffect(() => {
    const intent = focus.current;
    if (!intent) return;
    focus.current = undefined;
    const node =
      intent === 'heading'
        ? heading.current
        : intent === 'input'
          ? position.current
          : boundary.current?.querySelector<HTMLElement>('[data-plan-focus="' + intent + '"]');
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: intent === 'input' ? 'center' : 'start' });
  });
  function begin(row?: TrackRow, repeat = false) {
    setReview(undefined);
    focus.current = 'input';
    edit(
      row ? (repeat ? { draft: { ...blank, target: row.target } } : { key: row.key, draft: row }) : { draft: blank },
    );
  }
  function stage() {
    if (
      !mount.active() ||
      !draft?.target ||
      !draft.position ||
      !draft.locator.trim() ||
      conflictKind ||
      (!editing?.key && rows.length >= limit)
    )
      return;
    const row: TrackRow = {
      key: editing?.key ?? crypto.randomUUID(),
      target: draft.target,
      concept: draft.concept,
      position: draft.position,
      locator: draft.locator.trim(),
    };
    update(
      [...rows.filter((entry) => entry.key !== row.key), row].sort((a, b) => Number(a.position) - Number(b.position)),
    );
    focus.current = row.key;
    edit(undefined);
  }
  async function check(row: TrackRow) {
    if (!mount.active() || running.current || locked || editing || row.command) return;
    running.current = true;
    setBusy(row.key);
    setReview(undefined);
    const outcome = await reviewTrack(row, holder.id, read.descriptor!.releaseDigest, transport, lookup, mount.active);
    if (!mount.active()) return;
    running.current = false;
    setBusy(undefined);
    focus.current = row.key;
    setReview({ key: row.key, outcome });
  }
  async function send(row: TrackRow, command: RelationProposal) {
    if (!mount.active() || running.current || row.result?.ok || editing) return;
    running.current = true;
    setBusy(row.key);
    setReview(undefined);
    await sendOrdering(
      [{ ...row, command, included: true }],
      (input) => transport.propose(input),
      (key, result) => {
        if (!mount.active()) return;
        const sealed = result.ok || orderingUncertain(result);
        const { command: _previous, ...placement } = row;
        update((old) =>
          old.map((entry) => (entry.key === key ? { ...placement, ...(sealed ? { command } : {}), result } : entry)),
        );
        focus.current = row.key;
      },
    );
    if (mount.active()) {
      running.current = false;
      setBusy(undefined);
    }
  }
  const identity = (item: EntityPickerSubject, label: string, full: boolean) => (
    <span className="inline-flex max-w-full flex-wrap items-baseline gap-x-2">
      <bdi>{item.title}</bdi>
      <span className="text-sm font-normal text-muted-foreground">{item.typeLabel}</span>
      <ResourceIdentifier
        value={item.id}
        locale={locale}
        label={label}
        full={full}
        peers={rows.flatMap((entry) => [entry.target.id, ...(entry.concept ? [entry.concept.id] : [])])}
      />
    </span>
  );
  const error = (outcome: Review['outcome']) =>
    outcome === 'occupied'
      ? m.music_plan_occupied({}, o)
      : outcome === 'mismatch'
        ? m.music_plan_mismatch({}, o)
        : outcome === 'changed'
          ? m.music_plan_changed({}, o)
          : m.music_plan_unavailable({}, o);
  return (
    <div ref={boundary} className="min-w-0 space-y-5 wrap-anywhere">
      <RelationEditorNavigation dirty={dirty} pending={pending} isCurrent={mount.active} />
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 tabIndex={-1} ref={heading} className="scroll-mt-24 text-2xl font-semibold tracking-tight">
            {m.music_plan_title({}, o)}
          </h1>
          {!dirty && !busy && (
            <Button type="button" variant="ghost" className="ui-control" onClick={back}>
              {m.music_plan_single({}, o)}
            </Button>
          )}
        </div>
        <p className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
          <bdi>{name}</bdi>
          <ResourceIdentifier label={m.music_release_edition({}, o)} value={holder.id} locale={locale} />
        </p>
        <p className="text-sm text-muted-foreground">{m.music_plan_hint({ count: limit }, o)}</p>
      </header>
      {draft && editing && (
        <section className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
            <Field>
              <FieldLabel htmlFor={fieldId + '-position'}>{m.music_reader_position({}, o)}</FieldLabel>
              <Input
                className="ui-control"
                ref={position}
                id={fieldId + '-position'}
                inputMode="numeric"
                maxLength={4}
                value={draft.position}
                aria-invalid={conflictKind === 'position'}
                onChange={(event) => edit({ ...editing, draft: { ...draft, position: event.target.value } })}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={fieldId + '-track'}>{target}</FieldLabel>
              <EntityPicker
                inputId={fieldId + '-track'}
                label={target}
                search={findTrack}
                src={coverSrc}
                value={draft.target ? [draft.target] : []}
                onValueChange={([target]) => edit({ ...editing, draft: { ...draft, target } })}
              />
              <TargetDistinction target={draft.target} locale={locale} />
            </Field>
          </div>
          {conflictKind === 'position' && (
            <p role="alert" className="text-sm">
              {m.music_plan_position({}, o)}
            </p>
          )}
          <Field>
            <FieldLabel htmlFor={fieldId + '-placement'}>{placement}</FieldLabel>
            <EntityPicker
              inputId={fieldId + '-placement'}
              label={placement}
              search={findConcept}
              src={coverSrc}
              value={draft.concept ? [draft.concept] : []}
              onValueChange={([concept]) => edit({ ...editing, draft: { ...draft, concept } })}
            />
            <p
              role={conflictKind === 'placement' ? 'alert' : undefined}
              className={conflictKind === 'placement' ? 'text-sm font-semibold' : 'text-sm text-muted-foreground'}
            >
              {m.work_parts_placement({}, o)}
            </p>
          </Field>
          <Field>
            <FieldLabel htmlFor={fieldId + '-source'}>{m.work_parts_locator({}, o)}</FieldLabel>
            <Input
              className="ui-control"
              id={fieldId + '-source'}
              placeholder={m.music_plan_example({}, o)}
              maxLength={1500}
              value={draft.locator}
              onChange={(event) => edit({ ...editing, draft: { ...draft, locator: event.target.value } })}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="ui-control"
              disabled={!draft.target || !draft.position || !draft.locator.trim() || !!conflictKind}
              onClick={stage}
            >
              {editing.key ? m.music_plan_update({}, o) : m.music_plan_stage({}, o)}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="ui-control"
              onClick={() => {
                focus.current = editing.key ?? 'heading';
                edit(undefined);
              }}
            >
              {m.candidate_cancel({}, o)}
            </Button>
          </div>
        </section>
      )}
      {!!rows.length && (
        <ol aria-label={m.music_release_occurrences({}, o)} className="divide-y border-y">
          {rows.map((row) => {
            const outcome = review?.key === row.key ? review.outcome : undefined;
            const confirmed = typeof outcome === 'object';
            const uncertain = orderingUncertain(row.result);
            const description = trackLabel(row.position) + ' · ' + row.target.title;
            return (
              <li key={row.key} className="min-w-0 space-y-2 py-3 text-sm">
                <div className="grid gap-1 sm:grid-cols-[7rem_1fr]">
                  <h2 tabIndex={-1} data-plan-focus={row.key} className="scroll-mt-24 font-semibold tabular-nums">
                    {trackLabel(row.position)}
                  </h2>
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold">{identity(row.target, target, confirmed)}</p>
                    {row.concept && <p>{identity(row.concept, placement, confirmed)}</p>}
                    <p className="text-muted-foreground">
                      {m.work_parts_locator({}, o)} · <bdi>{row.locator}</bdi>
                    </p>
                  </div>
                </div>
                {busy === row.key ? (
                  <p role="status">{m.candidate_loading({}, o)}</p>
                ) : confirmed ? (
                  <div className="space-y-2">
                    <p>
                      {m.music_plan_confirm({ name }, o)}{' '}
                      <ResourceIdentifier value={holder.id} label={m.music_release_edition({}, o)} locale={locale} />
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        className="ui-control"
                        aria-description={description}
                        onClick={() => void send(row, outcome)}
                      >
                        {m.correction_submit({}, o)}
                      </Button>
                      <Button
                        type="button"
                        className="ui-control"
                        variant="ghost"
                        onClick={() => {
                          focus.current = row.key;
                          setReview(undefined);
                        }}
                      >
                        {m.candidate_cancel({}, o)}
                      </Button>
                    </div>
                  </div>
                ) : discard === row.key ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <p>{m.work_parts_draft_discard_confirmation({}, o)}</p>
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      onClick={() => {
                        focus.current = 'heading';
                        update(rows.filter((item) => item !== row));
                        setDiscard(undefined);
                      }}
                    >
                      {m.work_parts_draft_discard({}, o)}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="ui-control"
                      onClick={() => {
                        focus.current = row.key;
                        setDiscard(undefined);
                      }}
                    >
                      {m.candidate_cancel({}, o)}
                    </Button>
                  </div>
                ) : (
                  <>
                    {typeof outcome === 'string' && <p role="alert">{error(outcome)}</p>}
                    {row.result?.ok ? (
                      <p role="status">
                        {m.work_parts_order_result_proposed({}, o)}{' '}
                        <ResourceIdentifier
                          label={m.changes_proposal({}, o)}
                          value={row.result.candidate}
                          locale={locale}
                        />
                      </p>
                    ) : uncertain ? (
                      <p role="alert">{m.work_parts_order_result_uncertain({}, o)}</p>
                    ) : (
                      row.result && <p role="alert">{m.work_parts_order_result_refused({}, o)}</p>
                    )}
                    {!locked && !editing && (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        {uncertain && row.command && (
                          <Button
                            className="ui-control"
                            type="button"
                            variant="outline"
                            aria-description={description}
                            onClick={() => void send(row, row.command!)}
                          >
                            {m.candidate_retry({}, o)}
                          </Button>
                        )}
                        {!row.command && (
                          <>
                            <Button
                              className="ui-control"
                              type="button"
                              variant="outline"
                              aria-description={description}
                              onClick={() => void check(row)}
                            >
                              {m.work_parts_order_review_candidate({}, o)}
                            </Button>
                            <Button
                              className="ui-control"
                              type="button"
                              variant="ghost"
                              aria-description={description}
                              onClick={() => begin(row)}
                            >
                              {m.music_plan_edit({}, o)}
                            </Button>
                            <Button
                              className="ui-control"
                              type="button"
                              variant="ghost"
                              aria-description={description}
                              onClick={() => {
                                focus.current = row.key;
                                setDiscard(row.key);
                              }}
                            >
                              {m.relation_remove({}, o)}
                            </Button>
                          </>
                        )}
                        {row.concept && rows.length < limit && (
                          <Button
                            type="button"
                            variant="ghost"
                            className="ui-control"
                            aria-description={description}
                            onClick={() => begin(row, true)}
                          >
                            {m.music_plan_repeat({}, o)}
                          </Button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {!locked && !editing && rows.length < limit && (
        <Button className="ui-control" type="button" variant="outline" onClick={() => begin()}>
          {m.catalogue_part_add_track({}, o)}
        </Button>
      )}
    </div>
  );
}
