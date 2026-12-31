import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../../search/visited-pages';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useQuery } from '@tanstack/react-query';
import type { PropertyDefinition } from '@rezics/definitions';
import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { cn } from '@rezics/ui/utils';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { subjectHref } from '../../subject/subject-href';
import { PlainLink } from '../pages/shared';
import { publicationHref } from './definition-publication/model';
import { unitSymbols } from './statement-editor';
import { DefinitionMeaning as Meaning } from './definition-meaning';
import {
  comparisonAspects,
  comparisonDigestsMatch,
  comparisonFieldRemoved,
  guideField,
  guideCompareValue,
  type GuideComparison,
  type GuideComparisonSide,
  type GuideFieldAspect,
} from './definition-guide-comparison';
import {
  definitionGuideHref,
  definitionText,
  guideEditorField,
  guideIdentifierLimit,
  guideReturnTo,
  guideTypes,
  type GuideFailure,
  type GuideLocale,
  type GuideAddress,
  type GuideRead,
  type GuideRelease,
  type GuideTransport,
  type GuidePageRead,
} from './definition-guide';

const actionClassName = 'ui-control';
const recoveryClassName = 'rounded-sm focus:outline-2 focus:outline-offset-4 focus:outline-ring';
const linkClassName = buttonVariants({
  variant: 'link',
  className: 'ui-control justify-start text-start',
});
const summaryClassName = 'min-h-11 min-w-11 max-w-full content-center whitespace-normal';

type GuideFocusIntent = {
  opener: HTMLElement;
  scope: string;
  cancelled: boolean;
  action?: 'retry' | 'directory' | 'type';
  identity?: string;
  token?: object;
};

type GuideFocusRef = { current: GuideFocusIntent | undefined };

function useGuideFocusIntent() {
  const intent = useRef<GuideFocusIntent | undefined>(undefined);
  useEffect(() => {
    const retireOnPointer = (event: PointerEvent) => {
      const current = intent.current;
      if (current && !current.opener.contains(event.target as Node)) current.cancelled = true;
    };
    const retireOnFocus = (event: globalThis.FocusEvent) => {
      const current = intent.current;
      if (!current || event.target === current.opener) return;
      if (
        event.target === document.body &&
        (!current.opener.isConnected || (current.opener instanceof HTMLButtonElement && current.opener.disabled))
      )
        return;
      current.cancelled = true;
    };
    document.addEventListener('pointerdown', retireOnPointer, true);
    document.addEventListener('focusin', retireOnFocus, true);
    return () => {
      document.removeEventListener('pointerdown', retireOnPointer, true);
      document.removeEventListener('focusin', retireOnFocus, true);
    };
  }, []);
  return intent;
}

function armGuideFocusIntent(intent: GuideFocusRef, event: KeyboardEvent<HTMLElement>, scope: string) {
  if (event.defaultPrevented || event.repeat) return;
  if (event.key !== 'Enter' && !(event.key === ' ' && event.currentTarget instanceof HTMLButtonElement)) return;
  intent.current = { opener: event.currentTarget, scope, cancelled: false };
}

function takeGuideFocusIntent(
  intent: GuideFocusRef,
  event: Pick<MouseEvent<HTMLElement>, 'currentTarget' | 'detail'>,
  scope: string,
) {
  const current = intent.current;
  if (!current) return undefined;
  if (event.detail !== 0 || current.opener !== event.currentTarget || current.scope !== scope || current.cancelled) {
    intent.current = undefined;
    return undefined;
  }
  return current;
}

function cancelGuideFocusIntentOnBlur(intent: GuideFocusRef, event: FocusEvent<HTMLElement>) {
  const current = intent.current;
  if (!current || current.opener !== event.currentTarget || !event.currentTarget.isConnected) return;
  const next = event.relatedTarget as HTMLElement | null;
  if (
    (next === null || next === document.body) &&
    current.opener instanceof HTMLButtonElement &&
    current.opener.disabled
  )
    return;
  current.cancelled = true;
}

function finishGuideFocusIntent(intentRef: GuideFocusRef, intent: GuideFocusIntent, target: HTMLElement | null) {
  if (intentRef.current === intent) intentRef.current = undefined;
  if (intent.cancelled) return;
  if (intent.opener.isConnected) {
    if (
      document.activeElement === document.body &&
      !(intent.opener instanceof HTMLButtonElement && intent.opener.disabled)
    )
      intent.opener.focus();
    return;
  }
  target?.focus();
}

function guideRecoveryTarget(root: HTMLElement | null) {
  return (
    root?.querySelector<HTMLElement>('h3[data-guide-recovery]') ??
    root?.querySelector<HTMLElement>('h2[data-guide-recovery]') ??
    root?.querySelector<HTMLElement>('[data-guide-recovery]') ??
    root?.querySelector<HTMLElement>('h1') ??
    null
  );
}

function Kind({ datatype, locale }: { datatype: string; locale: string }) {
  const o = { locale: locale as never };
  const labels: Record<string, () => string> = {
    string: () => m.guide_string({}, o),
    'external-id': () => m.guide_code({}, o),
    url: () => m.guide_url({}, o),
    monolingualtext: () => m.guide_language_text({}, o),
    quantity: () => m.guide_quantity({}, o),
    time: () => m.guide_date({}, o),
    'wikibase-item': () => m.guide_subject({}, o),
    document: () => m.guide_document({}, o),
    media: () => m.guide_media({}, o),
  };
  return labels[datatype]?.() ?? m.guide_missing({}, o);
}

function Constraint({
  label,
  changed = false,
  locale,
  children,
}: {
  label: string;
  changed?: boolean | undefined;
  locale?: string | undefined;
  children: ReactNode;
}) {
  return (
    <div className={cn('min-w-0 space-y-1', changed && 'border-s-2 border-primary ps-3')}>
      <dt className={cn('text-sm text-muted-foreground', changed && 'font-medium text-foreground')}>
        {label}
        {changed && locale && (
          <span className="ms-2 font-normal text-muted-foreground">
            {m.guide_changed({}, { locale: locale as never })}
          </span>
        )}
      </dt>
      <dd className="min-w-0 max-w-full [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

/** Inert emitted constraints, including qualifier definitions; no schema execution or related-subject fetches. */
function Constraints({
  definition,
  release,
  targetLabels,
  locale,
  qualifiers = true,
  compared,
  changed,
}: {
  definition: PropertyDefinition;
  release: GuideRelease;
  targetLabels?: Record<string, Record<string, string>> | undefined;
  locale: string;
  qualifiers?: boolean | undefined;
  compared?: PropertyDefinition | undefined;
  changed?: ReadonlySet<GuideFieldAspect> | undefined;
}) {
  const o = { locale: locale as never };
  const mark = (aspect: GuideFieldAspect) => ({ changed: changed?.has(aspect), locale });
  const omitted = m.guide_omitted({}, o);
  const value = object(definition.value);
  const parts = object(value.properties);
  const amount = object(parts.amount);
  const text = definition.datatype === 'monolingualtext' ? object(parts.text) : value;
  const pattern = typeof text.pattern === 'string' ? text.pattern : undefined;
  const precision = object(parts.precision).enum;
  const calendar = object(parts.calendarmodel).const;
  const targets = definition.targets ?? [];
  const labels = (id: string) => release.types[id]?.labels ?? targetLabels?.[id];
  const targetPeers = identityPeers(
    targets,
    (id) => id,
    (id) => [definitionText(labels(id), locale).text],
  );
  const qualifierPeers = identityPeers(
    definition.qualifiers,
    (id) => id,
    (id) => [definitionText(release.properties[id]?.labels, locale).text],
  );
  return (
    <div className="space-y-5">
      <dl className="grid gap-4 sm:grid-cols-2">
        <Constraint label={m.guide_datatype({}, o)} {...mark('datatype')}>
          <Kind datatype={definition.datatype} locale={locale} />
        </Constraint>
        <Constraint label={m.guide_cardinality({}, o)} {...mark('multiplicity')}>
          {definition.multivalued ? m.correction_multiple({}, o) : m.correction_single({}, o)}
        </Constraint>
        {definition.targets ? (
          <Constraint label={m.guide_targets({}, o)} {...mark('targets')}>
            <ul className="space-y-1">
              {targets.map((target) => (
                <li key={target} className="flex min-w-0 flex-wrap items-center gap-x-2">
                  <Meaning values={labels(target)} locale={locale} />
                  {(changed?.has('targets') ||
                    targetPeers.has(target) ||
                    !definitionText(labels(target), locale).text) && (
                    <ResourceIdentifier
                      label={m.guide_identifier({}, o)}
                      value={target}
                      locale={locale}
                      peers={compared?.targets ? [...targets, ...compared.targets] : targets}
                    />
                  )}
                </li>
              ))}
            </ul>
          </Constraint>
        ) : (
          changed?.has('targets') && (
            <Constraint label={m.guide_targets({}, o)} {...mark('targets')}>
              {omitted}
            </Constraint>
          )
        )}
        {definition.units ? (
          <Constraint label={m.guide_units({}, o)} {...mark('units')}>
            <ul>
              {definition.units.map((unit) => (
                <li key={unit} className="flex min-w-0 flex-wrap items-center gap-x-2">
                  {unit === '1'
                    ? m.correction_unitless({}, o)
                    : unit === '*'
                      ? m.guide_any_unit({}, o)
                      : (unitSymbols[unit] ?? m.guide_unknown_unit({}, o))}
                  {unit !== '1' && unit !== '*' && (
                    <ResourceIdentifier
                      label={m.guide_units({}, o)}
                      value={unit}
                      locale={locale}
                      peers={compared?.units ? [...(definition.units ?? []), ...compared.units] : definition.units}
                    />
                  )}
                </li>
              ))}
            </ul>
          </Constraint>
        ) : (
          changed?.has('units') && (
            <Constraint label={m.guide_units({}, o)} {...mark('units')}>
              {omitted}
            </Constraint>
          )
        )}
        {definition.minimum !== undefined && (
          <Constraint label={m.guide_minimum({}, o)}>{definition.minimum}</Constraint>
        )}
        {definition.maximum !== undefined && (
          <Constraint label={m.guide_maximum({}, o)}>{definition.maximum}</Constraint>
        )}
        {definition.datatype === 'quantity' && (
          <Constraint label={m.guide_format({}, o)}>
            <p>{amount.pattern === '^[+-](?:0|[1-9][0-9]*)$' ? m.guide_integer({}, o) : m.guide_decimal({}, o)}</p>
            <p>
              {parts.lowerBound === undefined && parts.upperBound === undefined
                ? m.guide_exact({}, o)
                : m.guide_bounds({}, o)}
            </p>
          </Constraint>
        )}
        {definition.datatype === 'time' && Array.isArray(precision) && (
          <Constraint label={m.correction_precision({}, o)}>
            {precision
              .map((p) =>
                p === 9
                  ? m.correction_year({}, o)
                  : p === 10
                    ? m.correction_month({}, o)
                    : p === 11
                      ? m.correction_day({}, o)
                      : m.guide_missing({}, o),
              )
              .join(' · ')}
            {calendar === 'http://www.wikidata.org/entity/Q1985727' && <p>{m.correction_calendar({}, o)}</p>}
          </Constraint>
        )}
        {pattern && (
          <Constraint label={m.guide_format({}, o)}>
            <code className="break-all text-sm">{pattern}</code>
          </Constraint>
        )}
      </dl>
      {qualifiers && (
        <section className="flex min-w-0 flex-col gap-3">
          <ContentItemHeading level={3} className={cn('font-medium', changed?.has('qualifiers') && 'text-foreground')}>
            {m.guide_qualifiers({}, o)}
            {changed?.has('qualifiers') && (
              <span className="ms-2 text-sm font-normal text-muted-foreground">{m.guide_changed({}, o)}</span>
            )}
          </ContentItemHeading>
          {definition.qualifiers.length === 0 ? (
            <p className="text-muted-foreground">{m.guide_no_qualifiers({}, o)}</p>
          ) : (
            definition.qualifiers.map((id) => {
              const qualifier = release.properties[id];
              const peers = qualifierPeers.get(id);
              const showReference =
                !!peers || !definitionText(qualifier?.labels, locale).text || changed?.has('qualifiers');
              const related = compared?.qualifiers ? [...definition.qualifiers, ...compared.qualifiers] : peers;
              return (
                <ContentItemFrame key={id} as="div" className="min-w-0 p-3">
                  <details className="min-w-0">
                    <NativeDisclosureSummary className={summaryClassName}>
                      <Meaning values={qualifier?.labels} locale={locale} />
                      {showReference && (
                        <code dir="ltr" className="ms-2 text-xs text-muted-foreground">
                          {shortenIdentifier(id, related)}
                        </code>
                      )}
                    </NativeDisclosureSummary>
                    {qualifier ? (
                      <div className="mt-3 space-y-3">
                        <Meaning values={qualifier.descriptions} locale={locale} />
                        {showReference && (
                          <ResourceIdentifier label={m.guide_identifier({}, o)} value={id} locale={locale} full />
                        )}
                        <Constraints definition={qualifier} release={release} locale={locale} qualifiers={false} />
                      </div>
                    ) : (
                      <ResourceIdentifier label={m.guide_identifier({}, o)} value={id} locale={locale} full />
                    )}
                  </details>
                </ContentItemFrame>
              );
            })
          )}
        </section>
      )}
    </div>
  );
}

function guideFailureText(reason: GuideFailure, locale: string) {
  const o = { locale: locale as never };
  return reason === 'invalid'
    ? m.guide_invalid({}, o)
    : reason === 'no-match'
      ? m.guide_no_exact_match({}, o)
      : reason === 'stale'
        ? m.guide_stale_results({}, o)
        : reason === 'denied'
          ? m.guide_denied({}, o)
          : reason === 'concealed'
            ? m.guide_concealed({}, o)
            : m.guide_unavailable({}, o);
}

function ComparisonField({
  headingId,
  title,
  side,
  other,
  locale,
  changed,
  removed,
  unavailable,
}: {
  headingId?: string;
  title: string;
  side: GuideComparisonSide;
  other: GuideComparisonSide;
  locale: string;
  changed?: ReadonlySet<GuideFieldAspect>;
  removed?: boolean;
  unavailable: string;
}) {
  const o = { locale: locale as never };
  return (
    <ContentItemFrame as="div" className="flex min-w-0 flex-col gap-4 border-t border-border bg-transparent py-4">
      <header className="flex min-w-0 flex-wrap items-center gap-x-2">
        <ContentItemHeading
          level={2}
          id={headingId}
          tabIndex={-1}
          className={cn('scroll-mt-24 text-lg font-semibold', recoveryClassName)}
        >
          {title}
        </ContentItemHeading>
        {side.digest && (
          <ResourceIdentifier
            label={m.guide_digest({}, o)}
            value={side.digest}
            locale={locale}
            peers={other.digest ? [other.digest] : []}
          />
        )}
      </header>
      {side.status !== 'available' && (
        <p role="alert" tabIndex={-1} data-guide-recovery className={recoveryClassName}>
          {unavailable} {guideFailureText(side.status, locale)}
        </p>
      )}
      {side.status === 'available' && removed && (
        <p role="status" tabIndex={-1} data-guide-recovery className={recoveryClassName}>
          {m.guide_removed_field({}, o)}
        </p>
      )}
      {side.status === 'available' && side.admitted && side.field && (
        <>
          <header className="space-y-2">
            <ContentItemHeading level={3} className="text-lg font-semibold">
              <Meaning values={side.field.labels} locale={locale} />
            </ContentItemHeading>
            <p>
              <Meaning values={side.field.descriptions} locale={locale} />
            </p>
          </header>
          <Constraints
            definition={side.field}
            release={side.release}
            locale={locale}
            changed={changed}
            compared={other.status === 'available' && other.admitted ? other.field : undefined}
          />
          <p className={cn('text-sm', changed?.has('disclosure') && 'font-medium')}>
            {side.field.disclosure === 'sourceOrConsent' ? m.guide_consent({}, o) : m.guide_references({}, o)}
            {changed?.has('disclosure') && (
              <span className="ms-2 font-normal text-muted-foreground">{m.guide_changed({}, o)}</span>
            )}
          </p>
        </>
      )}
    </ContentItemFrame>
  );
}

function ComparisonGuide({
  address,
  locale,
  comparison,
  retry,
  retryPending,
}: {
  address: GuideAddress;
  locale: string;
  comparison: GuideComparison;
  retry: (intent?: GuideFocusIntent) => boolean | void;
  retryPending: boolean;
}) {
  const o = { locale: locale as never };
  const currentHeading = useId();
  const match = comparisonDigestsMatch(comparison);
  const removed = comparisonFieldRemoved(comparison);
  const changed = match ? new Set<GuideFieldAspect>() : comparisonAspects(comparison);
  const close = { ...address, compare: undefined };
  const retryable =
    (comparison.pinned.status === 'unavailable' ||
      comparison.pinned.status === 'denied' ||
      comparison.current.status === 'unavailable' ||
      comparison.current.status === 'denied') &&
    !retryPending;
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
        <a className={linkClassName} href={definitionGuideHref(locale, close)}>
          {m.guide_close_compare({}, o)}
        </a>
        <Button
          type="button"
          variant="outline"
          className={cn(actionClassName, 'lg:hidden')}
          aria-controls={currentHeading}
          onClick={() => document.getElementById(currentHeading)?.focus()}
        >
          {m.rwguilder_jump({}, o)}
        </Button>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <ResourceIdentifier value={comparison.type} label={m.guide_exact_id_label({}, o)} locale={locale} />
        <ResourceIdentifier value={comparison.property} label={m.concept_visit_property({}, o)} locale={locale} />
      </div>
      {match && (
        <p role="status" tabIndex={-1} data-guide-recovery className={recoveryClassName}>
          {m.guide_no_change({}, o)}
        </p>
      )}
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <ComparisonField
          title={m.guide_pinned_definition({}, o)}
          side={comparison.pinned}
          other={comparison.current}
          locale={locale}
          changed={changed}
          unavailable={m.guide_pinned_unavailable({}, o)}
        />
        <ComparisonField
          headingId={currentHeading}
          title={m.guide_current_definition({}, o)}
          side={comparison.current}
          other={comparison.pinned}
          locale={locale}
          changed={changed}
          removed={removed}
          unavailable={m.guide_current_unavailable({}, o)}
        />
      </div>
      {retryable && (
        <Button
          variant="outline"
          className={actionClassName}
          disabled={retryPending}
          aria-busy={retryPending || undefined}
          onClick={() => retry()}
        >
          {m.guide_retry({}, o)}
        </Button>
      )}
    </section>
  );
}

function CompareCurrentLink({ address, locale }: { address: GuideAddress; locale: string }) {
  if (address.compare === guideCompareValue || !guideEditorField(address, locale)) return null;
  const o = { locale: locale as never };
  return (
    <a className={linkClassName} href={definitionGuideHref(locale, { ...address, compare: guideCompareValue })}>
      {m.guide_compare({}, o)}
    </a>
  );
}

function GuideFields({
  address,
  locale,
  release,
  properties,
}: {
  address: GuideAddress;
  locale: string;
  release: GuideRelease;
  properties: readonly string[];
}) {
  const o = { locale: locale as never };
  const inputId = useId();
  const [filter, setFilter] = useState('');
  const query = filter.trim().toLocaleLowerCase(locale);
  const fields = properties.map((id) => ({ id, label: definitionText(release.properties[id]?.labels, locale).text }));
  const peers = identityPeers(
    fields,
    (field) => field.id,
    (field) => [field.label],
  );
  const matches = fields.flatMap(({ id, label }) => {
    const byName = label.toLocaleLowerCase(locale).includes(query);
    if (!byName && !id.toLocaleLowerCase(locale).includes(query)) return [];
    return [{ id, showId: !label || !byName || peers.has(id) }];
  });

  return (
    <section className="min-w-0 space-y-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <ContentItemHeading level={3} className="font-semibold">
          {m.guide_fields({}, o)}
        </ContentItemHeading>
        {properties.length > 1 && (
          <Field className="min-w-0 sm:max-w-sm">
            <FieldLabel htmlFor={inputId}>{m.rwguilder_filter({}, o)}</FieldLabel>
            <Input id={inputId} type="search" value={filter} onChange={(event) => setFilter(event.target.value)} />
          </Field>
        )}
      </div>
      {properties.length === 0 ? (
        <p>{m.guide_no_fields({}, o)}</p>
      ) : matches.length === 0 ? (
        <p role="status">{m.rwguilder_no_match({}, o)}</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {matches.map(({ id, showId }) => (
            <li key={id} className="min-w-0">
              <ContentItemFrame as="div" className="min-w-0 rounded-none bg-transparent py-1">
                {release.properties[id] ? (
                  <ContentItemTitleLink
                    as={PlainLink}
                    className="flex min-h-11 w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md px-3 py-2 text-sm font-medium text-primary before:inset-0 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                    href={definitionGuideHref(locale, { ...address, property: id })}
                  >
                    <Meaning values={release.properties[id]?.labels} locale={locale} />
                    {showId && (
                      <code className="min-w-0 text-xs font-normal text-muted-foreground">
                        {shortenIdentifier(id, peers.get(id))}
                      </code>
                    )}
                  </ContentItemTitleLink>
                ) : (
                  <p>{m.guide_missing({}, o)}</p>
                )}
              </ContentItemFrame>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A read-only companion to the native editors, sharing the ordinary shell and controls. */
export function DefinitionGuide({
  address,
  locale,
  transport,
  initial,
}: {
  address: GuideAddress;
  locale: string;
  transport: GuideTransport;
  initial?: GuideRead;
}) {
  const query = useQuery({
    queryKey: ['definition-guide', address, locale],
    queryFn: async ({ signal }) => {
      const result = await transport.read(locale as GuideLocale);
      signal.throwIfAborted();
      return result;
    },
    ...(initial === undefined ? {} : { initialData: initial }),
    retry: false,
    // A supplied route read also owns a switch between addresses on the same mounted observer.
    staleTime: initial === undefined ? 0 : Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: initial === undefined,
  });
  // Retire callbacks as well as focus intent when this query address leaves.
  // A later visit to an equal address must not revive an earlier attempt.
  const key = JSON.stringify([
    address.type,
    address.property,
    address.release,
    address.compare,
    address.returnTo,
    locale,
  ]);
  const lifetime = useRef({ key, active: true, pending: false });
  if (lifetime.current.key !== key) {
    lifetime.current.active = false;
    lifetime.current = { key, active: true, pending: false };
  }
  const owner = lifetime.current;
  useEffect(() => {
    owner.active = true;
    return () => {
      owner.active = false;
    };
  }, [owner]);
  const [attempt, setAttempt] = useState<{
    owner: typeof owner;
    pending: boolean;
    completion?: { token: object; intent?: GuideFocusIntent };
  }>({
    owner,
    pending: false,
  });
  const current = attempt.owner === owner ? attempt : undefined;
  const retry = (intent?: GuideFocusIntent) => {
    if (!owner.active || owner.pending || query.isFetching) return false;
    owner.pending = true;
    setAttempt({ owner, pending: true });
    // Coalesce an already running shared read rather than cancelling/replacing it.
    void query.refetch({ cancelRefetch: false }).then(() => {
      if (!owner.active) return;
      owner.pending = false;
      setAttempt({ owner, pending: false, completion: { token: {}, ...(intent ? { intent } : {}) } });
    });
    return true;
  };
  const read: GuideRead | undefined = query.isError ? { ok: false, reason: 'unavailable' } : query.data;
  return (
    <DefinitionGuideContent
      address={address}
      locale={locale}
      transport={transport}
      read={read}
      retry={retry}
      retryPending={current?.pending || query.isFetching}
      retryCompletion={current?.completion}
    />
  );
}

function ActiveGuide({
  address,
  locale,
  initial,
  transport,
}: {
  address: GuideAddress;
  locale: string;
  initial?: GuideRead | undefined;
  transport: GuideTransport;
}) {
  const o = { locale: locale as never };
  const prefixId = useId();
  const exactId = useId();
  const key = JSON.stringify([
    address.type,
    address.property,
    address.release,
    address.compare,
    address.returnTo,
    locale,
  ]);
  const section = useRef<HTMLElement>(null);
  const focusIntent = useGuideFocusIntent();
  const handledFocus = useRef<object | undefined>(undefined);
  const [focusCompletion, setFocusCompletion] = useState<{ token: object; intent: GuideFocusIntent } | undefined>();
  if (focusIntent.current && focusIntent.current.scope !== key) focusIntent.current = undefined;
  const [search, setSearch] = useState({
    draft: '',
    query: '',
    cursor: undefined as string | undefined,
    pages: firstCursorPage(),
    active: false,
  });
  const [selection, setSelection] = useState({ key, type: address.type ?? '', requested: false, attempt: 0 });
  const [searchExactDraft, setSearchExactDraft] = useState(address.type ?? '');
  const currentSelection =
    selection.key === key ? selection : { key, type: address.type ?? '', requested: false, attempt: 0 };
  if (selection.key !== key) setSelection(currentSelection);

  const firstPage = initial?.ok && initial.pin === 'active' && 'page' in initial ? initial.page : undefined;
  const pageQuery = useQuery<GuidePageRead>({
    placeholderData: (previous) =>
      previous ? (previous.ok ? previous : undefined) : firstPage ? { ok: true as const, page: firstPage } : undefined,
    queryKey: ['definition-guide-directory', locale, search.query, search.cursor ?? null],
    queryFn: () => transport.directory(locale as GuideLocale, search.query, search.cursor),
    enabled: search.active,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
  const typeQuery = useQuery({
    queryKey: ['definition-guide-type', locale, currentSelection.type, currentSelection.attempt],
    queryFn: () => transport.exact(locale as GuideLocale, currentSelection.type),
    enabled: currentSelection.requested && currentSelection.type.length > 0,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });

  const pageRead = search.active
    ? pageQuery.isError
      ? { ok: false as const, reason: 'unavailable' as const }
      : pageQuery.data
    : firstPage
      ? { ok: true as const, page: firstPage }
      : undefined;
  const initialDescriptor =
    !currentSelection.requested &&
    initial?.ok &&
    initial.pin === 'active' &&
    'descriptor' in initial &&
    initial.descriptor.typeId === currentSelection.type
      ? { ok: true as const, descriptor: initial.descriptor }
      : undefined;
  const selectedRead = currentSelection.requested
    ? typeQuery.isError
      ? { ok: false as const, reason: 'unavailable' as const }
      : typeQuery.data
    : initialDescriptor;
  const descriptor = selectedRead?.ok ? selectedRead.descriptor : undefined;
  const release: GuideRelease | undefined = descriptor
    ? {
        digest: descriptor.releaseDigest,
        types: { [descriptor.typeId]: descriptor.definition },
        properties: descriptor.properties,
      }
    : undefined;
  const type = descriptor?.definition;
  const property = currentSelection.type === address.type ? address.property : undefined;
  const field = property && descriptor && release && guideField(release, descriptor.typeId, property).field;
  const page = pageRead?.ok ? pageRead.page : undefined;
  const peers = identityPeers(
    page?.types ?? [],
    (entry) => entry.typeId,
    (entry) => [entry.label === entry.typeId ? '' : entry.label],
  );
  const query = search.active ? search.query : '';
  const retireFocusIntent = () => {
    focusIntent.current = undefined;
    setFocusCompletion(undefined);
  };
  const runFocusAction = (
    event: Pick<MouseEvent<HTMLElement>, 'currentTarget' | 'detail'>,
    action: 'directory' | 'type',
    identity: string,
    run: () => unknown,
  ) => {
    const admitted = takeGuideFocusIntent(focusIntent, event, key);
    setFocusCompletion(undefined);
    if (!admitted) {
      focusIntent.current = undefined;
      run();
      return;
    }
    admitted.action = action;
    admitted.identity = identity;
    const token = {};
    admitted.token = token;
    const result = run();
    void Promise.resolve(result).then(
      () => {
        if (focusIntent.current === admitted) setFocusCompletion({ token, intent: admitted });
      },
      () => {
        if (focusIntent.current === admitted) setFocusCompletion({ token, intent: admitted });
      },
    );
  };
  const submitPrefix = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    retireFocusIntent();
    if (search.active && search.draft === search.query && !search.cursor) {
      void pageQuery.refetch();
      return;
    }
    setSearch({ draft: search.draft, query: search.draft, cursor: undefined, pages: firstCursorPage(), active: true });
  };
  const selectionPanel = useRef<HTMLDivElement>(null);
  const focusSelection = useRef(false);
  const chooseType = (typeId: string, moveFocus: boolean) => {
    retireFocusIntent();
    focusSelection.current = moveFocus;
    setSearchExactDraft(typeId);
    setSelection({ key, type: typeId, requested: typeId.length > 0, attempt: currentSelection.attempt + 1 });
  };
  // Move to the stable panel on activation. A late response must never pull the reader back.
  useLayoutEffect(() => {
    const panel = selectionPanel.current;
    if (!panel || !currentSelection.requested) return;
    if (focusSelection.current) panel.focus({ preventScroll: true });
    focusSelection.current = false;
    const top = panel.getBoundingClientRect().top;
    if (top < 96 || top > window.innerHeight / 2) panel.scrollIntoView({ block: 'start' });
  }, [currentSelection.attempt, currentSelection.requested]);
  const submitExact = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    chooseType(searchExactDraft, true);
  };
  const retryPage = (event: MouseEvent<HTMLButtonElement>) => {
    const restart = Boolean(pageRead && !pageRead.ok && pageRead.reason === 'stale' && search.cursor);
    const cursor = restart ? undefined : search.cursor;
    runFocusAction(event, 'directory', JSON.stringify([query, cursor ?? null]), () => {
      if (restart) {
        setSearch({ draft: search.draft, query, cursor: undefined, pages: firstCursorPage(), active: true });
        return;
      }
      return pageQuery.refetch();
    });
  };
  const typeResult = selectedRead;
  const typeFailure = typeResult && !typeResult.ok ? typeResult.reason : undefined;
  const invalidAddressProperty = Boolean(property && type && !field);

  useEffect(() => {
    const completion = focusCompletion;
    if (!completion || handledFocus.current === completion.token || focusIntent.current !== completion.intent) return;
    const intent = completion.intent;
    if (intent.scope !== key) {
      focusIntent.current = undefined;
      return;
    }
    const identity =
      intent.action === 'directory'
        ? JSON.stringify([query, search.cursor ?? null])
        : JSON.stringify([query, search.cursor ?? null, currentSelection.type, currentSelection.attempt]);
    if (intent.identity !== identity) {
      focusIntent.current = undefined;
      return;
    }
    if (intent.action === 'directory' && (pageQuery.isFetching || (!pageRead && !pageQuery.isError))) return;
    if (intent.action === 'type' && (typeQuery.isFetching || (!selectedRead && !typeQuery.isError))) return;
    handledFocus.current = completion.token;
    const target =
      intent.action === 'directory'
        ? (section.current?.querySelector<HTMLElement>('[data-guide-recovery]') ??
          section.current?.querySelector<HTMLElement>('[data-guide-directory]') ??
          null)
        : guideRecoveryTarget(section.current);
    finishGuideFocusIntent(focusIntent, intent, target);
  }, [
    currentSelection.attempt,
    currentSelection.type,
    focusCompletion,
    key,
    pageQuery.isError,
    pageQuery.isFetching,
    pageRead,
    query,
    search.cursor,
    selectedRead,
    typeQuery.isError,
    typeQuery.isFetching,
  ]);

  return (
    <section ref={section} className="min-w-0 space-y-5">
      <div className="grid min-w-0 gap-2 border-y border-border py-4">
        <form className="flex min-w-0 flex-wrap items-end gap-2" onSubmit={submitPrefix}>
          <Field className="min-w-0 flex-1 basis-36">
            <FieldLabel htmlFor={prefixId}>{m.guide_prefix_label({}, o)}</FieldLabel>
            <Input
              id={prefixId}
              className="max-sm:placeholder:text-transparent"
              maxLength={512}
              value={search.draft}
              placeholder={m.guide_prefix_placeholder({}, o)}
              onChange={(event) => setSearch({ ...search, draft: event.target.value })}
            />
          </Field>
          <Button type="submit" variant="outline" className={actionClassName}>
            {m.guide_search({}, o)}
          </Button>
        </form>
        <details className="min-w-0 text-sm" data-guide-exact>
          <NativeDisclosureSummary className={summaryClassName}>{m.guide_lookup({}, o)}</NativeDisclosureSummary>
          <form className="flex min-w-0 flex-wrap items-end gap-2 pt-2" onSubmit={submitExact}>
            <Field className="min-w-0 flex-1 basis-36">
              <FieldLabel htmlFor={exactId}>{m.guide_exact_id_label({}, o)}</FieldLabel>
              <Input
                id={exactId}
                className="font-mono text-sm"
                required
                maxLength={guideIdentifierLimit}
                value={searchExactDraft}
                placeholder={m.guide_exact_id_placeholder({}, o)}
                onChange={(event) => setSearchExactDraft(event.target.value)}
              />
            </Field>
            <Button type="submit" variant="outline" className={actionClassName}>
              {m.search_submit({}, o)}
            </Button>
          </form>
        </details>
      </div>
      <div
        className={cn(
          'grid min-w-0 items-start gap-6',
          page && currentSelection.type && 'lg:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)]',
        )}
      >
        <div className="min-w-0 space-y-3 empty:hidden">
          {search.active && pageQuery.isFetching && <p role="status">{m.guide_loading({}, o)}</p>}
          {search.active && pageRead && !pageRead.ok && (
            <section className="space-y-3">
              <p role="alert" tabIndex={-1} data-guide-recovery className={recoveryClassName}>
                {pageRead.reason === 'stale'
                  ? m.guide_stale_results({}, o)
                  : pageRead.reason === 'invalid'
                    ? m.guide_invalid({}, o)
                    : pageRead.reason === 'denied'
                      ? m.guide_denied({}, o)
                      : pageRead.reason === 'concealed'
                        ? m.guide_concealed({}, o)
                        : m.guide_unavailable({}, o)}
              </p>
              {pageRead.reason !== 'invalid' && pageRead.reason !== 'concealed' && (
                <Button
                  variant="outline"
                  className={actionClassName}
                  onKeyDown={(event) => armGuideFocusIntent(focusIntent, event, key)}
                  onBlur={(event) => cancelGuideFocusIntentOnBlur(focusIntent, event)}
                  onClick={retryPage}
                  disabled={pageQuery.isFetching}
                  aria-busy={pageQuery.isFetching || undefined}
                >
                  {pageRead.reason === 'stale' ? m.guide_search({}, o) : m.guide_retry({}, o)}
                </Button>
              )}
            </section>
          )}
          {page && (
            <section
              aria-busy={search.active && pageQuery.isFetching}
              data-guide-directory
              tabIndex={-1}
              className={recoveryClassName}
              aria-label={m.guide_search_results({}, o)}
            >
              {page.types.length === 0 ? (
                <p role="status" tabIndex={-1} data-guide-recovery className={recoveryClassName}>
                  {query ? m.guide_no_prefix_matches({}, o) : m.guide_empty({}, o)}
                </p>
              ) : (
                <ul
                  className={cn(
                    'grid min-w-0 divide-y divide-border',
                    currentSelection.type
                      ? 'max-h-[28svh] overflow-y-auto p-1 lg:max-h-[65svh]'
                      : 'gap-x-6 sm:grid-cols-2 lg:grid-cols-3',
                  )}
                >
                  {page.types.map((entry) => (
                    <li key={entry.typeId}>
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-auto min-h-11 w-full min-w-0 flex-wrap justify-start gap-x-2 gap-y-1 whitespace-normal px-3 py-2 text-start [overflow-wrap:anywhere] aria-[current=true]:bg-muted aria-[current=true]:font-semibold"
                        onKeyDown={(event) => armGuideFocusIntent(focusIntent, event, key)}
                        onBlur={(event) => cancelGuideFocusIntentOnBlur(focusIntent, event)}
                        onClick={(event) => chooseType(entry.typeId, !!takeGuideFocusIntent(focusIntent, event, key))}
                        aria-controls={`${exactId}-selection`}
                        aria-current={currentSelection.type === entry.typeId ? 'true' : undefined}
                      >
                        <span lang={entry.language ?? undefined} dir="auto">
                          {entry.label && entry.label !== entry.typeId
                            ? entry.label
                            : m.catalogue_creation_type_unlabelled({}, o)}
                        </span>
                        {(!entry.label || entry.label === entry.typeId || peers.has(entry.typeId)) && (
                          <code dir="ltr" className="min-w-0 text-xs font-normal text-muted-foreground">
                            {shortenIdentifier(entry.typeId, peers.get(entry.typeId))}
                          </code>
                        )}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <VisitedPageNavigation
                section={m.guide_search_results({}, o)}
                locale={locale}
                busy={pageQuery.isFetching}
                {...cursorPageNavigation(search.pages, page.next, (pages, trigger, keyboard) => {
                  const cursor = pages.at(-1)?.cursor;
                  if (keyboard) focusIntent.current = { opener: trigger, scope: key, cancelled: false };
                  runFocusAction(
                    { currentTarget: trigger, detail: keyboard ? 0 : 1 },
                    'directory',
                    JSON.stringify([query, cursor ?? null]),
                    () => setSearch({ draft: search.draft, query, cursor, pages, active: true }),
                  );
                })}
              />
            </section>
          )}
          {search.active && !pageRead && !pageQuery.isFetching && <p role="status">{m.guide_loading({}, o)}</p>}
        </div>
        <div
          ref={selectionPanel}
          className={cn('min-w-0 scroll-mt-24 space-y-3 empty:hidden', recoveryClassName)}
          id={`${exactId}-selection`}
          data-guide-selection
          tabIndex={-1}
          role={currentSelection.type ? 'region' : undefined}
          aria-label={currentSelection.type || undefined}
          aria-busy={currentSelection.requested && typeQuery.isFetching}
        >
          {currentSelection.requested && typeQuery.isFetching && <p role="status">{m.guide_loading({}, o)}</p>}
          {typeFailure && (
            <section className="space-y-3">
              <p
                role={typeFailure === 'no-match' ? 'status' : 'alert'}
                tabIndex={-1}
                data-guide-recovery
                className={recoveryClassName}
              >
                {typeFailure === 'no-match'
                  ? m.guide_no_exact_match({}, o)
                  : typeFailure === 'stale'
                    ? m.guide_stale_results({}, o)
                    : typeFailure === 'invalid'
                      ? m.guide_invalid({}, o)
                      : typeFailure === 'denied'
                        ? m.guide_denied({}, o)
                        : typeFailure === 'concealed'
                          ? m.guide_concealed({}, o)
                          : m.guide_unavailable({}, o)}
              </p>
              {(typeFailure === 'unavailable' || typeFailure === 'denied' || typeFailure === 'stale') && (
                <Button
                  variant="outline"
                  className={actionClassName}
                  onKeyDown={(event) => armGuideFocusIntent(focusIntent, event, key)}
                  onBlur={(event) => cancelGuideFocusIntentOnBlur(focusIntent, event)}
                  onClick={(event) =>
                    runFocusAction(
                      event,
                      'type',
                      JSON.stringify([query, search.cursor ?? null, currentSelection.type, currentSelection.attempt]),
                      () => typeQuery.refetch(),
                    )
                  }
                  disabled={typeQuery.isFetching}
                  aria-busy={typeQuery.isFetching || undefined}
                >
                  {m.guide_retry({}, o)}
                </Button>
              )}
            </section>
          )}
          {currentSelection.requested && !selectedRead && typeQuery.isFetching === false && currentSelection.type && (
            <p role="status">{m.guide_loading({}, o)}</p>
          )}

          {invalidAddressProperty && (
            <p role="alert" data-guide-recovery tabIndex={-1}>
              {m.guide_invalid({}, o)}
            </p>
          )}
          {descriptor && release && type && !invalidAddressProperty && (
            <section className="space-y-5">
              <details className="text-sm text-muted-foreground">
                <NativeDisclosureSummary className={summaryClassName}>{m.guide_active({}, o)}</NativeDisclosureSummary>
                <p className="mt-2 break-all">
                  {m.guide_digest({}, o)}{' '}
                  <ResourceIdentifier
                    label={m.guide_digest({}, o)}
                    value={descriptor.releaseDigest}
                    locale={locale}
                    full
                  />
                </p>
              </details>
              <header className="space-y-2">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                  <ContentItemHeading
                    level={2}
                    id={`${exactId}-meaning`}
                    tabIndex={-1}
                    data-guide-recovery
                    className={cn('text-xl font-semibold', recoveryClassName)}
                  >
                    <Meaning values={type.labels} locale={locale} />
                  </ContentItemHeading>
                  <ResourceIdentifier
                    value={descriptor.typeId}
                    label={m.guide_exact_id_label({}, o)}
                    locale={locale}
                    full
                  />
                </div>
                <p>
                  <Meaning values={type.descriptions} locale={locale} />
                </p>
              </header>
              {field && property ? (
                <section>
                  <ContentItemFrame
                    as="div"
                    className="flex min-w-0 flex-col gap-5 border-t border-border bg-transparent py-5"
                  >
                    <header className="space-y-2">
                      <ContentItemHeading
                        level={3}
                        tabIndex={-1}
                        data-guide-recovery
                        className={cn('text-lg font-semibold', recoveryClassName)}
                      >
                        <Meaning values={field.labels} locale={locale} />
                      </ContentItemHeading>
                      <p>
                        <Meaning values={field.descriptions} locale={locale} />
                      </p>
                    </header>
                    <Constraints
                      definition={field}
                      release={release}
                      targetLabels={descriptor.targetLabels}
                      locale={locale}
                    />
                    <p className="text-sm">
                      {field.disclosure === 'sourceOrConsent' ? m.guide_consent({}, o) : m.guide_references({}, o)}
                    </p>
                    <details className="text-sm text-muted-foreground">
                      <NativeDisclosureSummary className={summaryClassName}>
                        {m.guide_identifier({}, o)}
                      </NativeDisclosureSummary>
                      <ResourceIdentifier label={m.guide_identifier({}, o)} value={property} locale={locale} full />
                    </details>
                    <a
                      className={linkClassName}
                      href={definitionGuideHref(locale, {
                        ...address,
                        type: currentSelection.type,
                        property: undefined,
                      })}
                    >
                      {m.guide_fields({}, o)}
                    </a>
                  </ContentItemFrame>
                </section>
              ) : (
                <GuideFields
                  key={JSON.stringify([key, currentSelection.type, release.digest])}
                  address={{ ...address, type: currentSelection.type }}
                  locale={locale}
                  release={release}
                  properties={type.properties}
                />
              )}
            </section>
          )}
        </div>
      </div>
    </section>
  );
}

function GuideEditorEntry({ href, locale }: { href: string; locale: string }) {
  const o = { locale: locale as never };
  const hint = useId();
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm">
      <span id={hint} className="text-muted-foreground">
        {m.rwguilder_draft({}, o)}
      </span>
      <a href={href} aria-describedby={hint} className={cn(linkClassName, 'px-0 text-sm underline underline-offset-4')}>
        {m.rwguilder_editor({}, o)}
      </a>
    </p>
  );
}

export function DefinitionGuideContent({
  address,
  locale,
  transport,
  read,
  retry,
  retryPending = false,
  retryCompletion,
}: {
  address: GuideAddress;
  locale: string;
  transport?: GuideTransport;
  read?: GuideRead | undefined;
  retry: (intent?: GuideFocusIntent) => boolean | void;
  retryPending?: boolean;
  retryCompletion?: { token: object; intent?: GuideFocusIntent } | undefined;
}) {
  const o = { locale: locale as never };
  const typeId = useId();
  const article = useRef<HTMLElement>(null);
  const focusIntent = useGuideFocusIntent();
  const handledRetry = useRef<object | undefined>(undefined);
  const actionScope = JSON.stringify([
    address.type,
    address.property,
    address.release,
    address.compare,
    address.returnTo,
    locale,
  ]);
  if (focusIntent.current && focusIntent.current.scope !== actionScope) focusIntent.current = undefined;
  useEffect(() => {
    const completion = retryCompletion;
    if (!completion || retryPending || handledRetry.current === completion.token) return;
    handledRetry.current = completion.token;
    const intent = completion.intent;
    if (!intent || focusIntent.current !== intent) return;
    finishGuideFocusIntent(focusIntent, intent, guideRecoveryTarget(article.current));
  }, [retryCompletion, retryPending]);
  // A local choice belongs to this exact definition address. Object identity is
  // unsuitable here: route search objects can be recreated without navigation.
  const addressKey = actionScope;
  const [selection, setSelection] = useState({
    addressKey,
    type: address.type ?? '',
  });
  const selected = selection.addressKey === addressKey ? selection.type : (address.type ?? '');
  if (selection.addressKey !== addressKey) {
    // Reset during render so neither a stale frame nor a later Back navigation
    // can restore a local choice made for a previous address.
    setSelection({ addressKey, type: selected });
  }
  const back = guideReturnTo(address.returnTo, locale);
  const comparison = read?.ok && read.pin === 'compare' ? read.comparison : undefined;
  const release = read?.ok && read.pin === 'pinned' && !retryPending ? read.release : undefined;
  const types = release ? guideTypes(release, locale) : [];
  const typePeers = identityPeers(
    types,
    (entry) => entry.id,
    (entry) => [entry.label],
  );
  const type = selected && release?.types[selected];
  const property = selected === address.type ? address.property : undefined;
  const field = property && release && guideField(release, selected, property).field;
  return (
    <article
      ref={article}
      className={cn(
        'mx-auto w-full min-w-0 space-y-6 text-foreground [overflow-wrap:anywhere]',
        comparison || !address.release ? 'max-w-5xl' : 'max-w-3xl',
      )}
    >
      <header className="space-y-2">
        {back ? (
          <GuideEditorEntry href={back} locale={locale} />
        ) : (
          <a className={cn(linkClassName, 'px-0 text-sm')} href={`/${locale}/catalogue/new`}>
            {m.catalogue_create_title({}, o)}
          </a>
        )}
        <PageHeading tabIndex={-1} className={recoveryClassName}>
          {m.guide_title({}, o)}
        </PageHeading>
        {!comparison && !address.type && (
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.guide_intro({}, o)}</p>
        )}
      </header>
      {(!read || retryPending) && <p role="status">{m.guide_loading({}, o)}</p>}
      {address.compare === guideCompareValue && address.release && !comparison && (
        <p className="break-all text-sm text-muted-foreground">
          {m.guide_digest({}, o)}{' '}
          <ResourceIdentifier label={m.guide_digest({}, o)} value={address.release} locale={locale} full />
        </p>
      )}
      {comparison && (
        <ComparisonGuide
          address={address}
          locale={locale}
          comparison={comparison}
          retry={retry}
          retryPending={retryPending}
        />
      )}
      {read && !read.ok && (
        <section className="space-y-4">
          {!retryPending && (
            <p role="alert" tabIndex={-1} data-guide-recovery className={recoveryClassName}>
              {read.reason === 'invalid'
                ? m.guide_invalid({}, o)
                : read.reason === 'no-match'
                  ? m.guide_no_exact_match({}, o)
                  : read.reason === 'stale'
                    ? m.guide_stale_results({}, o)
                    : read.reason === 'denied'
                      ? m.guide_denied({}, o)
                      : read.reason === 'concealed'
                        ? m.guide_concealed({}, o)
                        : m.guide_unavailable({}, o)}
            </p>
          )}
          {(read.reason === 'unavailable' || read.reason === 'denied') && (
            <Button
              variant="outline"
              className={actionClassName}
              onKeyDown={(event) => armGuideFocusIntent(focusIntent, event, actionScope)}
              onBlur={(event) => cancelGuideFocusIntentOnBlur(focusIntent, event)}
              onClick={(event) => {
                const intent = takeGuideFocusIntent(focusIntent, event, actionScope);
                if (retry(intent) === false) focusIntent.current = undefined;
              }}
              disabled={retryPending}
              aria-busy={retryPending || undefined}
            >
              {m.guide_retry({}, o)}
            </Button>
          )}
        </section>
      )}
      {transport && address.release === undefined && address.compare !== guideCompareValue && (
        <ActiveGuide
          key={actionScope}
          address={address}
          locale={locale}
          initial={retryPending ? undefined : read}
          transport={transport}
        />
      )}
      {read?.ok && release && (
        <>
          <details className="text-sm text-muted-foreground">
            <NativeDisclosureSummary className={summaryClassName}>{m.guide_pinned({}, o)}</NativeDisclosureSummary>
            <p className="mt-2 break-all">
              {m.guide_digest({}, o)}{' '}
              <ResourceIdentifier label={m.guide_digest({}, o)} value={release.digest} locale={locale} full />
            </p>
          </details>
          {types.length === 0 ? (
            <p role="status" tabIndex={-1} data-guide-recovery className={recoveryClassName}>
              {m.guide_empty({}, o)}
            </p>
          ) : (
            <Field>
              <FieldLabel className="min-w-0 max-w-full flex-wrap" htmlFor={typeId}>
                {m.catalogue_create_type({}, o)}
              </FieldLabel>
              <Select
                value={selected === '' ? null : selected}
                onValueChange={(nextSelectValue) =>
                  setSelection({
                    addressKey,
                    type: nextSelectValue ?? '',
                  })
                }
              >
                <SelectTrigger
                  className="w-full min-w-0 max-w-full whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:min-w-0"
                  id={typeId}
                  aria-describedby={type ? `${typeId}-meaning` : undefined}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={null}>{m.catalogue_create_choose_type({}, o)}</SelectItem>
                    {types.map((entry) => (
                      <SelectItem
                        className="[&>span]:min-w-0 [&>span]:shrink [&>span]:whitespace-normal [overflow-wrap:anywhere]"
                        key={entry.id}
                        value={entry.id}
                      >
                        {entry.label}
                        {typePeers.has(entry.id) && (
                          <bdi dir="ltr" className="ms-2 font-mono text-xs">
                            {shortenIdentifier(entry.id, typePeers.get(entry.id))}
                          </bdi>
                        )}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          )}
          {type && (
            <section className="space-y-5">
              <header className="space-y-2">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2">
                  <ContentItemHeading
                    level={2}
                    id={`${typeId}-meaning`}
                    tabIndex={-1}
                    data-guide-recovery
                    className={cn('text-xl font-semibold', recoveryClassName)}
                  >
                    <Meaning values={type.labels} locale={locale} />
                  </ContentItemHeading>
                  <ResourceIdentifier value={selected} label={m.guide_exact_id_label({}, o)} locale={locale} full />
                </div>
                <p>
                  <Meaning values={type.descriptions} locale={locale} />
                </p>
              </header>
              {field && property ? (
                <section>
                  <ContentItemFrame
                    as="div"
                    className="flex min-w-0 flex-col gap-5 border-t border-border bg-transparent py-5"
                  >
                    <header className="space-y-2">
                      <ContentItemHeading
                        level={3}
                        tabIndex={-1}
                        data-guide-recovery
                        className={cn('text-lg font-semibold', recoveryClassName)}
                      >
                        <Meaning values={field.labels} locale={locale} />
                      </ContentItemHeading>
                      <p>
                        <Meaning values={field.descriptions} locale={locale} />
                      </p>
                    </header>
                    <Constraints definition={field} release={release} locale={locale} />
                    <p className="text-sm">
                      {field.disclosure === 'sourceOrConsent' ? m.guide_consent({}, o) : m.guide_references({}, o)}
                    </p>
                    <details className="text-sm text-muted-foreground">
                      <NativeDisclosureSummary className={summaryClassName}>
                        {m.guide_identifier({}, o)}
                      </NativeDisclosureSummary>
                      <ResourceIdentifier label={m.guide_identifier({}, o)} value={property} locale={locale} full />
                    </details>
                    <a
                      className={linkClassName}
                      href={definitionGuideHref(locale, { ...address, type: selected, property: undefined })}
                    >
                      {m.guide_fields({}, o)}
                    </a>
                  </ContentItemFrame>
                </section>
              ) : (
                <GuideFields
                  key={JSON.stringify([addressKey, selected, release.digest])}
                  address={{ ...address, type: selected }}
                  locale={locale}
                  release={release}
                  properties={type.properties}
                />
              )}
            </section>
          )}
          <div className="flex flex-wrap items-center gap-x-3 text-sm">
            <a
              className={linkClassName}
              href={definitionGuideHref(locale, {
                ...address,
                type: selected || undefined,
                property,
                release: undefined,
              })}
            >
              {m.guide_active({}, o)}
            </a>
            {field && property && <CompareCurrentLink address={address} locale={locale} />}
          </div>
        </>
      )}
      <a className={cn(linkClassName, 'px-0 text-sm')} href={publicationHref(locale)}>
        {m.definition_publication_title({}, o)}
      </a>
      {back && read?.ok && (
        <footer className="border-t pt-4">
          <GuideEditorEntry href={back} locale={locale} />
        </footer>
      )}
    </article>
  );
}

/** Opening guidance keeps the editor's draft and exact uncertain request in its original tab. */
export function DefinitionGuideLink({
  locale,
  address,
  field = false,
}: {
  locale: string;
  address: GuideAddress;
  field?: boolean;
}) {
  const o = { locale: locale as never };
  return (
    <a
      className="ui-touch-target inline-flex max-w-full items-center whitespace-normal text-sm text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
      href={definitionGuideHref(locale, address)}
      target="_blank"
      rel="noopener noreferrer"
    >
      {field ? m.guide_field_help({}, o) : m.guide_type_help({}, o)}
      <span className="sr-only"> · {m.guide_new_tab({}, o)}</span>
    </a>
  );
}

/** One bounded hierarchy page for an admitted catalogue concept; absence is not a complete-scheme proof. */
export function ConceptHierarchy({
  locale,
  rows,
  empty,
  broader,
  narrower,
}: {
  locale: string;
  rows: { id: string; label: string; lang: string | null; direction: 'broader' | 'narrower' }[];
  empty: string;
  broader: string;
  narrower: string;
}) {
  if (!rows.length) return <p>{empty}</p>;
  return (
    <section className="space-y-2">
      <h2 className="font-sans text-lg font-semibold">{broader}</h2>
      <ul className="space-y-1">
        {rows.map((row) => (
          <li key={`${row.direction}:${row.id}`}>
            <a
              className={linkClassName}
              href={subjectHref({ id: row.id, label: row.label }, locale).href}
              {...(row.lang ? { lang: row.lang } : {})}
            >
              {row.direction === 'narrower' ? `${narrower}: ${row.label || row.id}` : row.label || row.id}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
