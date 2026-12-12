import { useContext, useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { cn } from '@rezics/ui/utils';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { EntityPicker, type EntityPickerSearch, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { defaultReader } from '../../../subject/reader';
import { CandidateReview, type CandidateTransport } from '../../../subject/candidate-review';
import { spoilerLevel } from '../../pages/shared';
import { SpoilerGate } from '../../pages/values';
import { useCurrentReadingActive, useCurrentReadingVisible } from '../editor-lifetime';
import {
  factChanged,
  factLocked,
  sealFacts,
  sendFacts,
  type FactDraft,
  type FactsCurrent,
  type FactsTransport,
} from '../subject-facts';
import {
  correctionInspectionAvailability,
  correctionProposalAvailability,
  statementInput,
  type StatementInput,
} from '../statement-editor';
import { EditorFailure, PartValue, StatementFields } from '../statement-editor-view';
import { PeopleBiographyOuterReturn, peopleBiographyAddress, peopleBiographyTargetHref } from './current-visit';
import { PeopleBiographyAssertion, peopleBiographyAssertionAnchor, peopleBiographyFieldAnchor } from './assertion';
import {
  peopleLabel,
  peopleSelectedFact,
  peopleSubjectLabel,
  peopleRelationHref,
  type PeopleBiographyField,
} from './index';

const actionClass =
  'h-auto min-h-10 max-w-full justify-start whitespace-normal py-1 text-start [overflow-wrap:anywhere]';

function hasContent(value: unknown): boolean {
  if (typeof value === 'string') return !!value.trim();
  if (value == null) return false;
  if (typeof value === 'object') return Object.values(value).some(hasContent);
  return true;
}

function populated(statement: StatementInput): boolean {
  const part = (item: { value: { type: string; content?: unknown } }) =>
    item.value.type !== 'value' || hasContent(item.value.content);
  return (
    part(statement) ||
    statement.qualifiers?.some(part) === true ||
    statement.references.some((reference) => reference.parts.some(part))
  );
}

function preserveReturnForBack(event: MouseEvent<HTMLAnchorElement>, returnHref: string) {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.currentTarget.target
  )
    return;
  window.history.replaceState(window.history.state, '', returnHref);
}

/** Independently selected admitted occupation or language items; a stale choice must be reselected. */
export function PeopleSelectedItems({
  field,
  read,
  locale,
  search,
  transport,
  review,
  restoredAssertion,
}: {
  field: PeopleBiographyField;
  read: FactsCurrent;
  locale: string;
  search?: EntityPickerSearch;
  transport: FactsTransport;
  review: (property: string, session?: string) => CandidateTransport;
  restoredAssertion?: string | undefined;
}) {
  const outerReturn = useContext(PeopleBiographyOuterReturn);
  const active = useCurrentReadingActive();
  const visible = useCurrentReadingVisible();
  const o = { locale: locale as never };
  const definition = read.release.properties[field.id];
  const admitted =
    !!search &&
    field.editor === 'item' &&
    !!definition &&
    definition.datatype === 'wikibase-item' &&
    !!read.release.types[read.public.subject.type]?.properties.includes(field.id);
  const selected = read.public.subject.statements[field.id] ?? [];
  const chooser = useId();
  const [source, setSource] = useState('');
  const sourceChoice = peopleSelectedFact(source, field.facts) ? source : '';
  useLayoutEffect(() => {
    if (source && !selected.some((statement) => statement.id === source)) setSource('');
  }, [selected, source]);
  const [draft, setDraft] = useState<FactDraft>();
  const proposal = correctionProposalAvailability(read.actions);
  const inspection = correctionInspectionAvailability(read.actions);
  const [picked, setPicked] = useState<EntityPickerSubject[]>([]);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  useLayoutEffect(() => {
    if (visible || !running.current) return;
    running.current = false;
    setBusy(false);
    setDraft((previous) =>
      previous?.command && !previous.result ? { ...previous, result: { ok: false, reason: 'uncertain' } } : previous,
    );
  }, [visible]);
  const latest = useRef({ draft, admitted, active });
  latest.current = { draft, admitted, active };
  const label = admitted ? peopleLabel(definition.labels, locale) : field.label;
  const usable = () => active() && latest.current.admitted === admitted;
  function stage(id: string | null) {
    if (!usable() || !admitted || (draft && factLocked(draft))) return;
    const selectedSource = id ? selected.find((statement) => statement.id === id) : undefined;
    if (id && !selectedSource) return;
    const baseline = selectedSource ? statementInput(selectedSource) : null;
    setPicked([]);
    setDraft({
      property: field.id,
      source: id,
      baseline,
      included: true,
      statement: baseline
        ? structuredClone(baseline)
        : {
            property: { id: field.id },
            value: { type: 'value', content: '' },
            qualifiers: [],
            references: [],
            rank: 'normal',
          },
    });
  }
  function change(statement: StatementInput) {
    if (!usable() || running.current || !admitted || !draft || factLocked(draft)) return false;
    setDraft({ ...draft, statement, command: undefined, result: undefined, submission: undefined });
    return true;
  }
  async function submit() {
    if (
      !usable() ||
      !draft ||
      draft.result?.ok ||
      latest.current.draft !== draft ||
      running.current ||
      (!draft.command && (!admitted || proposal !== 'allowed'))
    )
      return;
    const sealed = draft.command ? draft : sealFacts(read.public.subject.id, read.release, [draft])[0];
    if (!sealed) return;
    setDraft(sealed);
    running.current = true;
    setBusy(true);
    try {
      await sendFacts([sealed], transport.propose, (_property, result) => {
        if (usable() && latest.current.draft?.property === sealed.property) setDraft({ ...sealed, result });
      });
    } finally {
      if (usable()) {
        running.current = false;
        setBusy(false);
      }
    }
  }
  const result = draft?.result;
  const reviewTransport = useMemo(
    () => review(field.id, result?.ok ? result.session : undefined),
    [review, field.id, result],
  );
  const value = draft?.statement.value;
  const target = value?.type === 'value' && typeof value.content === 'string' ? value.content : '';
  const subject = read.public.subject;
  const title = peopleSubjectLabel(subject, locale).text;
  const returnHref = peopleBiographyAddress(
    subject.id,
    title,
    locale,
    subject.context,
    field.kind,
    field.id,
    undefined,
    outerReturn,
  );
  const associationHidden = field.facts.some((fact) => spoilerLevel(fact.statement) > defaultReader.spoilerLevel);
  const relationAction = (
    <a
      className={cn(buttonVariants({ variant: 'link' }), actionClass, 'underline')}
      href={peopleRelationHref(subject.id, title, locale, subject.context, returnHref)}
      onClick={(event) => preserveReturnForBack(event, returnHref)}
    >
      {m.people_biography_edit({}, o)}
    </a>
  );
  if (!visible) return null;
  const factRows = field.facts.map((fact, index) => {
    const factReturn = peopleBiographyAddress(
      subject.id,
      title,
      locale,
      subject.context,
      field.kind,
      field.id,
      fact.id,
      outerReturn,
    );
    const content = (
      <article id={peopleBiographyAssertionAnchor(fact.id)} tabIndex={-1} className="min-w-0 space-y-2 ">
        <p className="text-sm font-medium">{m.facts_selected_value({ number: index + 1 }, o)}</p>
        {fact.target ? (
          <a
            className={cn(buttonVariants({ variant: 'link' }), actionClass, 'underline')}
            lang={fact.target.lang ?? undefined}
            href={peopleBiographyTargetHref(fact.target.id, fact.target.label, locale, subject.context, factReturn)}
          >
            {fact.target.label || m.subject_value_unlabelled({}, o)}
          </a>
        ) : fact.statement.property.data_type === 'wikibase-item' && fact.statement.value.type === 'value' ? (
          <span role="status">{m.candidate_value_unavailable({}, o)}</span>
        ) : (
          <PartValue part={fact.statement} read={read} locale={locale} />
        )}
        <PeopleBiographyAssertion
          fact={fact}
          field={field}
          read={read}
          locale={locale}
          title={title}
          restored={restoredAssertion === fact.id}
        />
      </article>
    );
    return (
      <div key={fact.id} className="min-w-0">
        {spoilerLevel(fact.statement) > defaultReader.spoilerLevel ? (
          <SpoilerGate label={m.subject_spoiler_show({}, o)} hideLabel={m.subject_spoiler_hide({}, o)} unmountOnHide>
            {content}
          </SpoilerGate>
        ) : (
          content
        )}
      </div>
    );
  });
  if (field.editor === 'relation') {
    return (
      <ContentItemFrame
        as="article"
        id={peopleBiographyFieldAnchor(field.id)}
        tabIndex={-1}
        data-slot="people-selected-items"
        className="min-w-0 space-y-3 py-3 sm:py-4 "
      >
        <ContentItemHeading level={3} className="text-lg font-semibold" lang={label.lang ?? undefined}>
          {label.text}
        </ContentItemHeading>
        {field.status === 'absent' ? <p role="status">{m.facts_no_value({}, o)}</p> : null}
        {field.status === 'unreadable' ? <p role="status">{m.people_biography_unreadable({}, o)}</p> : null}
        {factRows}
        {associationHidden ? (
          <SpoilerGate label={m.subject_spoiler_show({}, o)} hideLabel={m.subject_spoiler_hide({}, o)} unmountOnHide>
            {relationAction}
          </SpoilerGate>
        ) : (
          relationAction
        )}
        <a className={cn(buttonVariants({ variant: 'link' }), actionClass, 'underline')} href={returnHref}>
          {m.people_biography_return({}, o)}
        </a>
      </ContentItemFrame>
    );
  }
  const controls = (
    <>
      {admitted && !draft ? (
        <div className="flex flex-wrap items-end gap-3">
          {!!selected.length && (
            <Field className="min-w-0 flex-1 basis-full sm:basis-56">
              <FieldLabel htmlFor={chooser}>{m.facts_choose_value({}, o)}</FieldLabel>
              <Select
                value={sourceChoice === '' ? null : sourceChoice}
                onValueChange={(nextSelectValue) => usable() && setSource(nextSelectValue ?? '')}
              >
                <SelectTrigger id={chooser} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={null}>{m.correction_choose({}, o)}</SelectItem>
                    {selected.map((statement, index) => (
                      <SelectItem key={statement.id} value={statement.id}>
                        {m.facts_selected_value({ number: index + 1 }, o)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
          <Button
            className={actionClass}
            variant="outline"
            disabled={!!selected.length && !sourceChoice}
            onClick={() => stage(sourceChoice || null)}
          >
            {m.facts_edit_field({}, o)}
          </Button>
          {definition?.multivalued ? (
            <Button className={actionClass} variant="outline" onClick={() => stage(null)}>
              {m.facts_add_value({}, o)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {draft ? (
        <div className="min-w-0 space-y-3">
          <fieldset disabled={busy || factLocked(draft)} className="min-w-0 space-y-3">
            <p className="text-sm text-muted-foreground">{m.facts_private({}, o)}</p>
            {admitted && !result?.ok ? (
              <StatementFields
                draft={draft.statement}
                current={{ ...read, source: selected.find((statement) => statement.id === draft.source) ?? null }}
                locale={locale}
                change={change}
                valueControl={
                  <EntityPicker
                    label={label.text}
                    src={coverSrc}
                    value={
                      picked[0]?.id === target
                        ? picked
                        : target
                          ? [
                              {
                                id: target,
                                title:
                                  field.facts.find((fact) => fact.target?.id === target)?.target?.label ||
                                  m.subject_value_unlabelled({}, o),
                                types: [],
                                typeLabel: '',
                                cover: null,
                              },
                            ]
                          : []
                    }
                    search={
                      field.id === 'wdt:P106'
                        ? async (text, signal) =>
                            (await search!(text, signal)).filter((item) => item.types.includes('skos:Concept'))
                        : search!
                    }
                    onValueChange={(items) => {
                      if (change({ ...draft.statement, value: { type: 'value', content: items[0]?.id ?? '' } }))
                        setPicked(items);
                    }}
                  />
                }
              />
            ) : null}
          </fieldset>
          {result &&
            !result.ok &&
            (result.reason === 'uncertain' ? (
              <p role="status">{m.facts_uncertain({}, o)}</p>
            ) : (
              <EditorFailure reason={result.reason} locale={locale} />
            ))}
          {result?.ok ? (
            <p role="status">
              {m.facts_result_proposed({}, o)} <code className="break-all">{result.candidate}</code>
            </p>
          ) : null}
          {result?.ok && inspection === 'allowed' ? (
            <CandidateReview
              id={read.public.subject.id}
              locale={locale}
              initialProperty={field.id}
              exactCandidate={result.candidate}
              transport={reviewTransport}
            />
          ) : result?.ok ? (
            <p role="status">
              {inspection === 'denied' ? m.candidate_denied({}, o) : m.candidate_actions_unavailable({}, o)}
            </p>
          ) : null}
          {!draft.command && proposal !== 'allowed' && (
            <p role="status">
              {proposal === 'denied' ? m.correction_denied({}, o) : m.correction_actions_unavailable({}, o)}
            </p>
          )}
          {!result?.ok && (
            <div className="flex flex-wrap gap-2">
              <Button
                className={actionClass}
                type="button"
                disabled={
                  busy ||
                  (!draft.command && (!admitted || proposal !== 'allowed')) ||
                  !factChanged(draft) ||
                  !populated(draft.statement)
                }
                onClick={() => void submit()}
              >
                {draft.command ? m.correction_retry({}, o) : m.correction_submit({}, o)}
              </Button>
              <Button
                className={actionClass}
                type="button"
                variant="outline"
                disabled={busy || factLocked(draft)}
                onClick={() => usable() && setDraft(undefined)}
              >
                {m.candidate_cancel({}, o)}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </>
  );
  return (
    <ContentItemFrame
      as="article"
      id={peopleBiographyFieldAnchor(field.id)}
      tabIndex={-1}
      data-slot="people-selected-items"
      className="min-w-0 space-y-3 py-3 sm:py-4 "
    >
      <ContentItemHeading level={3} className="text-lg font-semibold" lang={label.lang ?? undefined}>
        {label.text}
      </ContentItemHeading>
      {field.status === 'unsupported' ? <p role="status">{m.people_biography_unsupported({}, o)}</p> : null}
      {field.status === 'absent' && !draft ? <p role="status">{m.facts_no_value({}, o)}</p> : null}
      {field.status === 'unreadable' ? <p role="status">{m.people_biography_unreadable({}, o)}</p> : null}
      {factRows}
      {associationHidden ? (
        <SpoilerGate label={m.subject_spoiler_show({}, o)} hideLabel={m.subject_spoiler_hide({}, o)} unmountOnHide>
          {controls}
        </SpoilerGate>
      ) : (
        controls
      )}
      <a className={cn(buttonVariants({ variant: 'link' }), actionClass, 'underline')} href={returnHref}>
        {m.people_biography_return({}, o)}
      </a>
    </ContentItemFrame>
  );
}
