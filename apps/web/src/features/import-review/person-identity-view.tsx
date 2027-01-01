import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { SubjectField } from '../../subject/choice-field';
import { pastedReference } from '../../subject/pasted-reference';
import { ImportComparison, ImportComparisonSide } from './comparison';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { SearchProgress, preparationDelay } from '../../search/search-window/progress';
import { parseRetryAfterDeadline } from '../../kernel/retry-after';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { pickText } from '@rezics/composition';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import { ProviderStatement, providerOutcomeText } from './provider-review-actions-view';
import { providerSourceLabel } from './provider-context-choice';
import { useProviderVisit } from './provider-visit';
import type {
  PersonComparison,
  PersonPublication,
  PersonReviewCommand,
  PersonReviewResult,
  PersonReviewTransport,
  PersonReviewPair,
} from './person-identity';

function OriginalPerson({ name, disabled, onChange }: { name: string; disabled: boolean; onChange: () => void }) {
  const [direct, setDirect] = useState(false);
  const [address, setAddress] = useState('');
  const id = useId();
  const label = m.person_review_original();
  return (
    <div className="min-w-0">
      {direct ? (
        <Field>
          <FieldLabel htmlFor={id}>{label}</FieldLabel>
          <Input
            id={id}
            name={name}
            value={address}
            required
            disabled={disabled}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={2048}
            placeholder={m.library_copy_link()}
            onChange={(event) => setAddress(pastedReference(event.currentTarget.value, 'subject'))}
            pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}"
          />
        </Field>
      ) : (
        <SubjectField label={label} name={name} type="schema:Person" disabled={disabled} onSelect={onChange} />
      )}
      <Button
        className="ui-control-sm"
        type="button"
        variant="link"
        size="sm"
        disabled={disabled}
        onClick={() => {
          setAddress('');
          setDirect(!direct);
          onChange();
        }}
      >
        {direct ? m.classification_search() : m.presentation_preview_exact()}
      </Button>
    </div>
  );
}

/** A deliberate identity action has separate consent and never accepts or adopts catalogue statements. */
export function ProviderPersonReview({
  transport,
  activeTab = true,
  current,
  canWrite,
  locale,
}: {
  transport: PersonReviewTransport;
  activeTab?: boolean;
  current: () => boolean;
  canWrite: boolean;
  locale: string;
}) {
  const id = useId();
  const visit = useProviderVisit(current, transport);
  const [comparison, setComparison] = useState<PersonComparison>();
  const [consent, setConsent] = useState(false);
  const [citation, setCitation] = useState('');
  const [intent, setIntent] = useState<PersonReviewCommand>();
  const [result, setResult] = useState<PersonReviewResult>();
  const [publication, setPublication] = useState<PersonPublication>();
  const [busy, setBusy] = useState(false);
  const checking = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => checking.current?.abort(), [visit]);
  const retryAt = useMemo(
    () =>
      publication && !publication.ok ? parseRetryAfterDeadline(publication.retryAfter ?? null, Date.now()) : undefined,
    [publication],
  );
  const waiting = useRetryWait(retryAt);
  const held = useRef(false);
  const generation = useRef(0);
  const comparisonArea = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const receipt = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!result?.ok || !visit.live() || !receipt.current || document.activeElement !== document.body) return;
    receipt.current.focus({ preventScroll: true });
    receipt.current.scrollIntoView?.({ block: 'nearest' });
  }, [result, visit]);
  useEffect(() => {
    const target = receipt.current;
    if (
      publication?.ok &&
      publication.state === 'published' &&
      target &&
      document.activeElement === target &&
      target.getBoundingClientRect().top > 0
    ) {
      target.scrollIntoView?.({ block: 'nearest' });
    }
  }, [publication]);
  const o = { locale: locale as never };
  // Uncertain delivery retains the original body, endpoints, key and transport until exact replay resolves it.
  const uncertain = !!intent && (!result || (!result.ok && result.reason === 'unavailable'));
  const locked = busy || uncertain || result?.ok === true;
  const hasCitation = /^https?:\/\/\S+$/i.test(citation) && URL.canParse(citation);
  function changed() {
    generation.current++;
    setPublication(undefined);
    setComparison(undefined);
    setCitation('');
    setConsent(false);
    setResult(undefined);
    setIntent(undefined);
  }
  function edit() {
    if (!visit.live() || held.current) return;
    changed();
    requestAnimationFrame(() => {
      if (visit.live()) form.current?.querySelector<HTMLElement>('[role="combobox"]')?.focus();
    });
  }
  async function checkPublication() {
    if (!visit.live() || held.current || waiting || !activeTab || !intent || !result?.ok) return;
    const version = generation.current;
    const controller = new AbortController();
    checking.current = controller;
    held.current = true;
    setBusy(true);
    try {
      const next = await transport.publication(
        {
          command: intent,
          operation: result.admission.operation.id,
          location: result.location,
        },
        controller.signal,
      );
      if (visit.live() && version === generation.current && !controller.signal.aborted) setPublication(next);
    } catch {
      if (visit.live() && version === generation.current && !controller.signal.aborted)
        setPublication({ ok: false, reason: 'unavailable' });
    } finally {
      if (checking.current === controller) {
        checking.current = undefined;
        held.current = false;
        if (visit.live()) setBusy(false);
      }
    }
  }
  async function merge(command: PersonReviewCommand) {
    if (!visit.live() || held.current) return;
    held.current = true;
    setBusy(true);
    try {
      const next = await transport
        .merge(structuredClone(command))
        .catch(() => ({ ok: false, reason: 'unavailable' }) as const);
      if (visit.live()) {
        setResult(next);
        if (!next.ok && next.reason !== 'unavailable') {
          setConsent(false);
          setComparison((previous) => (previous?.ok ? { ...previous, merge: null } : previous));
        }
      }
    } finally {
      held.current = false;
      if (visit.live()) setBusy(false);
    }
  }
  return (
    <section className="w-full min-w-0 space-y-4 wrap-anywhere" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-xl font-semibold">
        {m.person_review_title({}, o)}
      </h2>
      <p className="max-w-prose text-sm text-muted-foreground">{m.person_review_help({}, o)}</p>
      <form
        ref={form}
        hidden={comparison?.ok === true}
        onSubmit={async (event) => {
          event.preventDefault();
          if (!visit.live() || held.current || locked) return;
          const values = new FormData(event.currentTarget);
          const pair: PersonReviewPair = [
            {
              subject: String(values.get('bangumi-subject')),
              source: String(values.get('bangumi-source')) as PersonReviewPair[0]['source'],
              externalId: String(values.get('bangumi-key')),
            },
            {
              subject: String(values.get('vndb-subject')),
              source: String(values.get('vndb-source')) as PersonReviewPair[1]['source'],
              externalId: String(values.get('vndb-key')),
            },
          ];
          const version = ++generation.current;
          held.current = true;
          setBusy(true);
          setConsent(false);
          setResult(undefined);
          setIntent(undefined);
          try {
            const next = await transport.compare(pair);
            if (visit.live() && version === generation.current) {
              setComparison(next);
              if (next.ok) requestAnimationFrame(() => comparisonArea.current?.focus());
            }
          } catch {
            if (visit.live() && version === generation.current) setComparison({ ok: false, reason: 'unavailable' });
          } finally {
            held.current = false;
            if (visit.live()) setBusy(false);
          }
        }}
      >
        <fieldset disabled={locked} className="min-w-0 space-y-4" onChange={changed}>
          <div className="grid gap-6 md:grid-cols-2">
            {(['bangumi', 'vndb'] as const).map((source) => (
              <fieldset key={source} className="min-w-0 space-y-3">
                <legend className="font-semibold">{providerSourceLabel(source)}</legend>
                <Field>
                  <FieldLabel htmlFor={`${id}-${source}-source`}>{m.person_review_claim_source({}, o)}</FieldLabel>
                  <SharedSelect.Select
                    name={`${source}-source`}
                    onValueChange={changed}
                    defaultValue={`${source}_cross_media`}
                    items={[
                      { value: `${source}_cross_media`, label: m.person_review_cross_media({}, o) },
                      { value: source, label: providerSourceLabel(source) },
                    ]}
                  >
                    <SharedSelect.SelectTrigger id={`${id}-${source}-source`} className="w-full">
                      <SharedSelect.SelectValue />
                    </SharedSelect.SelectTrigger>
                    <SharedSelect.SelectContent>
                      <SharedSelect.SelectGroup>
                        <SharedSelect.SelectItem value={`${source}_cross_media`}>
                          {m.person_review_cross_media({}, o)}
                        </SharedSelect.SelectItem>
                        <SharedSelect.SelectItem value={source}>{providerSourceLabel(source)}</SharedSelect.SelectItem>
                      </SharedSelect.SelectGroup>
                    </SharedSelect.SelectContent>
                  </SharedSelect.Select>
                </Field>
                <OriginalPerson name={`${source}-subject`} disabled={locked} onChange={changed} />
                <Field>
                  <FieldLabel htmlFor={`${id}-${source}-key`}>{m.person_review_source_key({}, o)}</FieldLabel>
                  <Input
                    id={`${id}-${source}-key`}
                    name={`${source}-key`}
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    maxLength={255}
                    pattern={source === 'bangumi' ? 'person:[1-9][0-9]*' : 's[1-9][0-9]*'}
                    placeholder={source === 'bangumi' ? 'person:1916' : 's224'}
                  />
                </Field>
              </fieldset>
            ))}
          </div>
          <Button className="ui-control" type="submit">
            {m.person_review_compare({}, o)}
          </Button>
        </fieldset>
      </form>
      {comparison &&
        (!comparison.ok ? (
          <p role="status">{providerOutcomeText(comparison, locale)}</p>
        ) : (
          <>
            <div
              ref={comparisonArea}
              tabIndex={-1}
              role="group"
              aria-label={m.person_review_compare({}, o)}
              className="scroll-mt-20 space-y-3 outline-none"
            >
              {!locked && (
                <Button type="button" variant="outline" className="ui-control" onClick={edit}>
                  {m.person_review_edit({}, o)}
                </Button>
              )}
              <ImportComparison>
                {comparison.reads.map((read, index) => {
                  const original = comparison.originals[index]!;
                  const label = pickText(read.subject.labels, locale);
                  return (
                    <ImportComparisonSide
                      key={original.subject}
                      heading={
                        <a
                          className="underline underline-offset-4"
                          href={subjectHref({ id: read.subject.id, label: label.text }, locale).href}
                        >
                          {label.text ||
                            shortenIdentifier(
                              read.subject.id,
                              comparison.reads.map((other) => other.subject.id),
                            )}
                        </a>
                      }
                    >
                      {read.subject.type !== 'schema:Person' && <p>{read.subject.type}</p>}
                      <p className="flex flex-wrap items-baseline gap-x-2">
                        <span>
                          {providerSourceLabel(original.source.replace(/_cross_media$/, ''))} · {original.externalId}
                        </span>
                        <ResourceIdentifier
                          value={original.subject}
                          label={m.person_review_original({}, o)}
                          peers={comparison.originals.map(({ subject }) => subject)}
                          locale={locale}
                        />
                      </p>
                      {['schema:name', original.source.startsWith('bangumi') ? 'wdt:P6298' : 'wdt:P3180'].flatMap(
                        (property) =>
                          (read.subject.statements[property] ?? []).map((statement) => (
                            <div key={statement.id}>
                              {property !== 'schema:name' && (
                                <p className="text-sm text-muted-foreground">{m.person_review_claim({}, o)}</p>
                              )}
                              <ProviderStatement
                                statement={statement}
                                row={{ subject: read.subject.id, related: read.related }}
                                locale={locale}
                              />
                            </div>
                          )),
                      )}
                    </ImportComparisonSide>
                  );
                })}
              </ImportComparison>
            </div>
            {!comparison.merge && <p role="status">{m.person_review_unavailable({}, o)}</p>}
            {!result?.ok && (
              <Field>
                <FieldLabel htmlFor={`${id}-citation`}>{m.person_review_citation({}, o)}</FieldLabel>
                <Input
                  id={`${id}-citation`}
                  type="url"
                  aria-describedby={`${id}-citation-help`}
                  aria-invalid={!!citation && !hasCitation}
                  value={citation}
                  disabled={locked}
                  onChange={(event) => {
                    if (visit.live()) {
                      setCitation(event.target.value);
                      setConsent(false);
                    }
                  }}
                />
                <p id={`${id}-citation-help`} className="text-sm text-muted-foreground">
                  {m.person_review_citation_local({}, o)}
                </p>
                {!!citation && !hasCitation && <p role="alert">{m.correction_error_url({}, o)}</p>}
              </Field>
            )}
            {hasCitation && (
              <a
                className="inline-flex ui-touch-target min-h-9 items-center underline underline-offset-4"
                href={citation}
                target="_blank"
                rel="noreferrer"
              >
                {m.person_review_open_evidence({}, o)}
              </a>
            )}
            {!result?.ok && (
              <>
                <Field orientation="horizontal" className="w-fit">
                  <FieldLabel>
                    <Checkbox
                      checked={consent}
                      disabled={locked || !comparison.merge || !canWrite || !hasCitation}
                      onCheckedChange={(value) => {
                        if (visit.live()) setConsent(value === true);
                      }}
                    />
                    <span>{m.person_review_consent({}, o)}</span>
                  </FieldLabel>
                </Field>
                <Button
                  className="ui-control"
                  type="button"
                  disabled={locked || !comparison.merge || !canWrite || !hasCitation || !consent}
                  onClick={() => {
                    if (!visit.live() || !comparison.merge || !canWrite || !hasCitation || !consent || locked) return;
                    const command = { body: structuredClone(comparison.merge), key: crypto.randomUUID() };
                    setIntent(command);
                    void merge(command);
                  }}
                >
                  {m.person_review_confirm({}, o)}
                </Button>
              </>
            )}
          </>
        ))}
      {busy && !result?.ok && <p role="status">{m.candidate_loading({}, o)}</p>}
      {result && !result.ok && <p role="status">{providerOutcomeText(result, locale)}</p>}
      {result?.ok && intent && (
        <div ref={receipt} tabIndex={-1} className="scroll-my-24 space-y-3 outline-none">
          {!(publication?.ok && publication.state === 'published') && (
            <p role="status">{m.person_review_admitted({}, o)}</p>
          )}
          {!publication || (publication.ok && publication.state === 'pending') ? (
            <SearchProgress
              receipt={publication ?? result}
              limit={8}
              suspended={!activeTab || busy}
              locale={locale}
              delay={(count) => (count === 0 ? 250 : preparationDelay(count - 1))}
              retryAt={publication?.retryAt ?? result.retryAt}
              canRead={() => visit.live() && !held.current}
              read={() => void checkPublication()}
              onStop={() => checking.current?.abort()}
            />
          ) : !publication.ok || publication.state === 'unconfirmed' ? (
            <Button
              className="ui-control"
              type="button"
              disabled={busy || waiting}
              onClick={() => void checkPublication()}
            >
              {m.person_review_check_publication({}, o)}
            </Button>
          ) : null}
          {publication &&
            (!publication.ok ? (
              <p role="status">{providerOutcomeText(publication, locale)}</p>
            ) : publication.state === 'published' ? (
              <p role="status">
                {m.person_review_published({}, o)}{' '}
                <a
                  className="underline underline-offset-4"
                  href={
                    subjectHref(
                      {
                        id: publication.read.subject.id,
                        label: pickText(publication.read.subject.labels, locale).text,
                      },
                      locale,
                    ).href
                  }
                >
                  {pickText(publication.read.subject.labels, locale).text ||
                    shortenIdentifier(publication.read.subject.id)}
                </a>
              </p>
            ) : (
              <p role="status">
                {publication.state === 'pending'
                  ? m.person_review_publication_pending({}, o)
                  : m.person_review_unconfirmed({}, o)}
              </p>
            ))}
          {publication?.ok && publication.state === 'published' && (
            <Button className="ui-control" variant="outline" type="button" onClick={edit}>
              {m.person_review_edit({}, o)}
            </Button>
          )}
        </div>
      )}
      {uncertain && !busy && (
        <>
          <p role="status">{m.person_review_uncertain({}, o)}</p>
          <Button
            className="ui-control"
            type="button"
            onClick={() => {
              if (intent) void merge(intent);
            }}
          >
            {m.prq_retry({}, o)}
          </Button>
        </>
      )}
    </section>
  );
}
