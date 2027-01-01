import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { useAdmittedWindow } from '../../../search/use-admitted-page-trail';
import { SearchProgress, preparationDelay } from '../../../search/search-window/progress';
import { SortMenu } from '@rezics/ui/sort-selector';
import { ListToolbar } from '@rezics/ui/toolbar';
import { FilterError, parseFilter, type FilterDocument, type FilterQualifier } from '@rezics/filter';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useEffect, useMemo, useRef, useState } from 'react';
import { browserSessionOwner } from '../../../session/browser-state';
import { useSession } from '../../../session/query';
import { useCatalogueLifetime } from '../../../subject/candidate-lifetime';
import { subjectHref, type SubjectHrefInput } from '../../../subject/subject-href';
import { m } from '../../../paraglide/messages.js';
import { locales } from '../../../paraglide/runtime.js';
import { conditionChoiceLabels } from '../../../search/condition-editor-model';
import { ConceptWorksConditions } from './conditions';
import { DiscoveryResults } from '../../../search/discovery-results';
import { useDiscoveryPersonalResults } from '../../../search/discovery-personal-host';
import { readDiscoveryPersonalPage } from '../../../search/discovery-personal-server';
import { localizedLabel } from '../../../search/results';
import { catalogueEntries } from '../catalogue-entry';
import type { ConceptRead } from '../source-concept-explorer';
import { subjectVisitHref } from '../../pages/source-concept-reading/navigation';
import {
  boundedConceptWorksState,
  conceptWorksExactEmpty,
  conceptWorksKindOptions,
  conceptWorksRequest,
  publicConceptWorksState,
  receiveConceptWorksPage,
  type ConceptWorksSelection,
} from './index';
import { readPublicConceptWorks } from './actions';
import { ConceptWeightRange } from '../../../search/condition-weight';
import type { DiscoveryRequest, DiscoveryState } from '../../../search/discovery';
import type { ConceptWorksRoutePatch, ConceptWorksRouteState } from './contract';

type Props = {
  workSectionTarget: string;
  workSelectClass: string;
  read: Extract<ConceptRead, { ok: true }>;
  locale: string;
  route: ConceptWorksRouteState;
  onChange?: ((patch: ConceptWorksRoutePatch, options?: { replace?: boolean }) => void) | undefined;
  conceptReturnForResult?: ((subject: SubjectHrefInput) => string | undefined) | undefined;
};

const loading: DiscoveryState = { status: 'loading' };
const worksActionClass = 'ui-control justify-start text-start';

function requestCondition(value: string | undefined): FilterDocument | undefined {
  if (!value) return;
  try {
    return parseFilter(JSON.parse(value));
  } catch (error) {
    if (error instanceof FilterError) return;
    return;
  }
}

function requestQualifiers(value: string | undefined): readonly FilterQualifier[] | undefined {
  if (!value) return;
  try {
    const parsed = parseFilter({
      statement: { property: 'rezics:conceptTag', in: ['x'], qualifiers: JSON.parse(value) },
    });
    return 'statement' in parsed ? parsed.statement.qualifiers : undefined;
  } catch {
    return;
  }
}

function routeHref(id: string, label: string, locale: string, route: ConceptWorksRouteState, includeCursor: boolean) {
  const base = catalogueEntries.concepts({ id, label, locale }).href;
  const search = new URLSearchParams();
  if (route.role) search.set('role', route.role);
  if (route.returnTo) search.set('returnTo', route.returnTo);
  if (route.property) search.set('property', route.property);
  if (route.scheme) search.set('scheme', route.scheme);
  if (route.type) search.set('type', route.type);
  if (route.sort) search.set('sort', route.sort);
  if (route.includeChildren) search.set('children', 'true');
  if (route.spoilerThreshold !== undefined && route.spoilerThreshold !== 0)
    search.set('spoiler', String(route.spoilerThreshold));
  if (route.conditionText) search.set('condition', route.conditionText);
  if (route.tagQualifiersText) search.set('tagQualifiers', route.tagQualifiersText);
  if (includeCursor && route.cursor) search.set('cursor', route.cursor);
  return `${base}${search.size ? `?${search}` : ''}`;
}

function asDiscoveryState(
  value: DiscoveryState | { status: 'unsupported' | 'unavailable' | 'denied' },
): DiscoveryState {
  return value;
}

function privatePageWithinLimit(result: Awaited<ReturnType<typeof readDiscoveryPersonalPage>>) {
  const state = boundedConceptWorksState(result.state);
  try {
    if (state === result.state && new TextEncoder().encode(JSON.stringify(result)).byteLength <= 65_536) return result;
  } catch {
    // Strip viewer material below while retaining any independently bounded public cards.
  }
  return {
    ...result,
    state: boundedConceptWorksState(publicConceptWorksState(result.state)),
    capabilities: null,
  };
}

function ConceptWorksVisit({
  workSectionTarget,
  workSelectClass,
  read,
  locale,
  route,
  onChange,
  conceptReturnForResult,
  request,
  selectionKey,
  active,
  selection,
}: Props & {
  request: DiscoveryRequest | undefined;
  selectionKey: string;
  active: () => boolean;
  selection: ConceptWorksSelection | undefined;
}) {
  const session = useSession();
  const signedOut = session.state === 'signed-out';
  const [received, setReceived] = useState<{ key: string; state: DiscoveryState }>();
  const [editing, setEditing] = useState(false);
  const [retryNumber, setRetryNumber] = useState(0);
  const [lastReady, setLastReady] = useState<DiscoveryState>();
  const requestKey = JSON.stringify(request);
  const cursor = route.cursor;
  const publicState = received?.key === requestKey ? received.state : loading;
  const publicRead = useRef(0);
  const publicLoad = readPublicConceptWorks;

  useEffect(() => {
    if (!signedOut || !request || !selection) return;
    const readId = ++publicRead.current;
    const controller = new AbortController();
    setReceived(undefined);
    void publicLoad({ data: { request, locale }, signal: controller.signal })
      .then((result) => {
        if (publicRead.current !== readId) return;
        const state = boundedConceptWorksState(asDiscoveryState(result));
        setReceived({ key: requestKey, state });
        if (state.status === 'ready' && state.page.hits.length) setLastReady(publicConceptWorksState(state));
      })
      .catch(() => {
        if (publicRead.current === readId) setReceived({ key: requestKey, state: { status: 'unavailable' } });
      });
    return () => {
      publicRead.current++;
      controller.abort();
    };
  }, [signedOut, requestKey, retryNumber, locale, selection]);

  const privateSource = useMemo<DiscoveryState>(() => ({ status: 'loading' }), [selectionKey, requestKey, retryNumber]);
  const personal = useDiscoveryPersonalResults({
    source: signedOut ? publicState : privateSource,
    request,
    locale,
    returnTo: routeHref(read.public.subject.id, read.public.subject.labels[locale] ?? '', locale, route, false),
    enabled: session.state === 'signed-in',
    read: async (options) => privatePageWithinLimit(await readDiscoveryPersonalPage(options)),
  });
  const current = signedOut ? publicState : session.state === 'signed-in' ? (personal.state ?? loading) : loading;

  useEffect(() => {
    if (!signedOut && current.status === 'ready' && current.page.hits.length)
      setLastReady(publicConceptWorksState(current));
  }, [signedOut, current]);

  const [restarted, setRestarted] = useState(false);
  const restart = signedOut && !cursor && !restarted && current.status === 'restart';
  useVisibleRead(current, restart && !editing ? 0 : null, () => {
    if (!active()) return;
    setRestarted(true);
    setRetryNumber((value) => value + 1);
  });
  const waiting = current.status === 'preparing' || (current.status === 'not-ready' && current.retryAt !== undefined);
  const pending = useRef<DiscoveryState | undefined>(undefined);
  if (waiting) pending.current = current;
  else if (current.status !== 'loading') pending.current = undefined;
  const wait = pending.current;
  const available = current.status === 'ready' ? current.page : undefined;
  const next = available?.next && new TextEncoder().encode(available.next).length <= 4096 ? available.next : null;
  const sparse = available && !available.hits.length && !!next;
  const reading = useAdmittedWindow(
    selectionKey,
    cursor,
    next,
    available ? 'ready' : current.status === 'restart' || current.status === 'denied' ? 'reset' : 'pending',
    'concept-works',
    sparse && onChange && !editing && available.freshness?.state === 'current'
      ? (target) => {
          if (active()) onChange({ cursor: target }, { replace: true });
        }
      : undefined,
  );
  const continuing =
    !!cursor &&
    !!request &&
    (current.status === 'loading' || waiting || reading.pending) &&
    lastReady?.status === 'ready';
  const continuationFailure =
    !!cursor && (current.status === 'unavailable' || current.status === 'closed') && lastReady?.status === 'ready';
  // The selection lifetime includes the source revision, filters, visitor and session. Only a cursor can vary here.
  const source = (continuing || continuationFailure) && lastReady ? lastReady : current;
  const stalePublic = continuing || continuationFailure ? publicConceptWorksState(source) : source;
  const exactEmpty = conceptWorksExactEmpty(source);
  const partialEmpty = source.status === 'ready' && source.page.hits.length === 0 && !exactEmpty && !sparse;
  const display: DiscoveryState = restart
    ? loading
    : partialEmpty
      ? { status: source.page.freshness?.state === 'unavailable' ? 'unavailable' : 'preparing' }
      : stalePublic;
  const page = source.status === 'ready' ? source.page : undefined;
  const noSelection = !request && !route.invalid;
  const invalid = route.invalid || (!request && (!!route.conditionText || !!route.tagQualifiersText));
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const title = localizedLabel(read.public.subject.labels, locale).text.trim() || read.public.subject.id;
  const properties =
    read.works?.properties.map((property) => ({
      value: property.id,
      label: localizedLabel(property.labels, locale).text.trim() || property.id,
    })) ?? [];
  const schemes = conditionChoiceLabels(
    read.schemes
      .filter((scheme) => scheme.readable && scheme.conceptPage)
      .map((scheme) => ({ value: scheme.id, label: scheme.label || scheme.id })),
  );
  const selectedScheme = schemes.find((scheme) => scheme.value === route.scheme);
  const selectedProperty = read.works?.properties.find(
    (property) => property.id === (route.property ?? read.requestedRole),
  );
  const types = conceptWorksKindOptions(
    read.works?.types.filter((type) => selectedProperty?.types.includes(type.id)) ?? [],
    receiveConceptWorksPage(source).kinds,
    locale,
  ).map((type) => ({ value: type.id, label: type.label }));
  const sorts = [
    { value: 'name', label: m.release_search_sort_name({}, options) },
    { value: 'rating', label: m.release_search_sort_rating({}, options) },
  ] as const;
  const thresholds = [
    { value: '0', label: m.character_person_threshold_0({}, options) },
    { value: '1', label: m.character_person_threshold_1({}, options) },
    { value: '2', label: m.character_person_threshold_2({}, options) },
  ];
  const incomplete =
    !route.type &&
    !route.cursor &&
    (!route.property || !!selectedProperty) &&
    (!route.scheme || schemes.some((scheme) => scheme.value === route.scheme)) &&
    schemes.length > 0 &&
    (!selectedProperty || !route.scheme);
  const choose = { value: null, label: m.concept_tagged_works_choose({}, options) };
  const restartHref = routeHref(read.public.subject.id, title, locale, route, false);

  return (
    <section
      className="@container min-w-0 space-y-4"
      aria-labelledby="concept-tagged-works-heading"
      aria-busy={!!request && current.status === 'loading'}
    >
      <h2
        id="concept-tagged-works-heading"
        tabIndex={-1}
        className={`${workSectionTarget} font-sans text-xl font-semibold`}
      >
        {m.rw_works_search({}, options)}
      </h2>
      {read.works?.state === 'available' && (
        <fieldset disabled={editing} className="min-w-0 space-y-4 disabled:opacity-60">
          <div className="grid min-w-0 gap-4 @lg:grid-cols-2 @3xl:grid-cols-6">
            <Field className="min-w-0 @3xl:col-span-3">
              <FieldLabel htmlFor="concept-work-property">{m.concept_tagged_works_property({}, options)}</FieldLabel>
              <Select
                items={[choose, ...properties]}
                value={selectedProperty?.id ?? null}
                onValueChange={(nextSelectValue) =>
                  onChange?.({
                    property: (nextSelectValue ?? '') || undefined,
                    type: undefined,
                    cursor: undefined,
                    tagQualifiersText: undefined,
                  })
                }
              >
                <SelectTrigger id="concept-work-property" className={workSelectClass}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={null}>{m.concept_tagged_works_choose({}, options)}</SelectItem>
                    {properties.map(({ value, label }) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field className="min-w-0 @3xl:col-span-3">
              <FieldLabel htmlFor="concept-work-scheme">{m.concept_tagged_works_scheme({}, options)}</FieldLabel>
              <Select
                items={[choose, ...schemes]}
                value={selectedScheme?.value ?? null}
                onValueChange={(nextSelectValue) =>
                  onChange?.({ scheme: (nextSelectValue ?? '') || undefined, cursor: undefined })
                }
              >
                <SelectTrigger id="concept-work-scheme" className={workSelectClass}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={null}>{m.concept_tagged_works_choose({}, options)}</SelectItem>
                    {schemes.map(({ value, label }) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field className="min-w-0 @3xl:col-span-3">
              <FieldLabel htmlFor="concept-work-type">{m.concept_tagged_works_type({}, options)}</FieldLabel>
              <Select
                items={[{ value: null, label: m.search_all_subject_types({}, options) }, ...types]}
                value={route.type ?? null}
                disabled={!selectedProperty}
                onValueChange={(nextSelectValue) =>
                  onChange?.({ type: (nextSelectValue ?? '') || undefined, cursor: undefined })
                }
              >
                <SelectTrigger id="concept-work-type" className={workSelectClass}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={null}>{m.search_all_subject_types({}, options)}</SelectItem>
                    {types.map(({ value, label }) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
            <Field className="min-w-0 @3xl:col-span-3">
              <FieldLabel htmlFor="concept-work-spoiler">{m.concept_tagged_works_spoiler({}, options)}</FieldLabel>
              <Select
                items={thresholds}
                value={String(route.spoilerThreshold ?? 0)}
                onValueChange={(value) => {
                  if (value === '0' || value === '1' || value === '2')
                    onChange?.({ spoilerThreshold: value === '0' ? 0 : value === '1' ? 1 : 2, cursor: undefined });
                }}
              >
                <SelectTrigger id="concept-work-spoiler" className={workSelectClass}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {thresholds.map(({ value, label }) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </Field>
          </div>
          <ListToolbar
            label={m.search_context_about({}, options)}
            className="justify-between gap-3"
            fields={
              <Field orientation="horizontal" className="w-auto">
                <Checkbox
                  id="concept-work-descendants"
                  checked={route.includeChildren ?? false}
                  onCheckedChange={(checked) => onChange?.({ includeChildren: checked === true, cursor: undefined })}
                />
                <FieldLabel htmlFor="concept-work-descendants">
                  {m.concept_tagged_works_descendants({}, options)}
                </FieldLabel>
              </Field>
            }
            sort={
              <SortMenu
                label={m.search_sort_label({}, options)}
                options={sorts}
                value={route.sort ?? 'name'}
                disabled={editing || !onChange}
                closeOnNavigation
                onValueChange={(sort) => onChange?.({ sort, cursor: undefined })}
              />
            }
          />

          {selectedProperty && (
            <ConceptWeightRange
              metadata={read.works.metadata}
              property={selectedProperty.id}
              qualifiers={requestQualifiers(route.tagQualifiersText)}
              locale={locale}
              onChange={(qualifiers) =>
                onChange?.({
                  tagQualifiersText: qualifiers.length ? JSON.stringify(qualifiers) : undefined,
                  cursor: undefined,
                })
              }
            />
          )}
        </fieldset>
      )}
      {read.works?.state === 'available' &&
        selection &&
        selectedScheme &&
        (route.conditionText && !selection.condition ? (
          <Button
            type="button"
            variant="outline"
            className="ui-touch-target"
            onClick={() => onChange?.({ condition: undefined, cursor: undefined })}
          >
            {m.refinement_remove({ value: m.concept_tagged_works_additional({}, options) }, options)}
          </Button>
        ) : (
          <ConceptWorksConditions
            admission={read.works}
            schemes={read.schemes}
            selection={selection}
            locale={options.locale}
            title={title}
            scheme={selectedScheme.label}
            onEditing={setEditing}
            onApply={(condition) => onChange?.({ condition, cursor: undefined })}
          />
        ))}
      {read.works?.state !== 'available' ? (
        <div className="space-y-2">
          <p role="status">{m.discovery_unsupported({}, options)}</p>
          <a
            className={cn(buttonVariants({ variant: 'outline' }), 'ui-control justify-start text-start')}
            href={`${catalogueEntries.facts({ id: read.public.subject.id, label: title, locale }).href}${route.returnTo ? `?${new URLSearchParams({ returnTo: route.returnTo })}` : ''}`}
          >
            {m.concept_tagged_works_source({}, options)}
          </a>
        </div>
      ) : invalid ? (
        <div role="alert" aria-describedby="concept-works-invalid-summary">
          <p id="concept-works-invalid-summary">{m.concept_tagged_works_invalid({}, options)}</p>
          <DiscoveryResults state={{ status: 'invalid' }} locale={locale} restartHref={restartHref} />
        </div>
      ) : noSelection ? (
        incomplete ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.rw_works_choose({}, options)}
          </p>
        ) : (
          <DiscoveryResults state={{ status: 'unsupported' }} locale={locale} />
        )
      ) : (
        <div
          ref={(element) => {
            personal.regionRef.current = element;
          }}
          className="space-y-3"
          data-slot="concept-tagged-works-results"
        >
          {(continuing || reading.pending) && <p role="status">{m.candidate_loading({}, options)}</p>}
          {wait && (
            <SearchProgress
              key={cursor}
              receipt={wait}
              limit={8}
              delay={preparationDelay}
              retryAt={'retryAt' in wait ? wait.retryAt : undefined}
              canRead={active}
              suspended={editing || current.status === 'loading'}
              read={() => setRetryNumber((value) => value + 1)}
              locale={locale}
            />
          )}
          {sparse && !reading.pending && <p role="status">{m.rw_works_sparse({}, options)}</p>}
          {continuationFailure && (
            <div role="alert" tabIndex={-1} className="space-y-2">
              <p>{m.concept_tagged_works_continuation_failed({}, options)}</p>
              <Button
                type="button"
                variant="outline"
                className={worksActionClass}
                onClick={() => setRetryNumber((value) => value + 1)}
              >
                {m.concept_tagged_works_retry({}, options)}
              </Button>
            </div>
          )}
          {partialEmpty && <p role="status">{m.concept_tagged_works_lagging({}, options)}</p>}
          {source.status === 'ready' && source.page.hits.length > 0 && source.page.freshness?.state !== 'current' && (
            <p role="status">{m.concept_tagged_works_lagging({}, options)}</p>
          )}
          {(!sparse || continuing) && (
            <DiscoveryResults
              state={display}
              locale={locale}
              restartHref={restartHref}
              renderPersonal={continuing || continuationFailure ? undefined : personal.renderPersonal}
              subjectHrefFor={(subject: SubjectHrefInput) => {
                const returnAddress =
                  conceptReturnForResult?.(subject) ?? routeHref(read.public.subject.id, title, locale, route, false);
                return subjectVisitHref(subjectHref(subject, locale).href, returnAddress);
              }}
            />
          )}
          {page && !continuationFailure && onChange && !reading.pending && (
            <VisitedPageNavigation
              section={m.rw_works_search({}, options)}
              locale={locale}
              busy={editing || continuing || display.status !== 'ready'}
              current={cursor}
              offered={reading.cycle ? null : next}
              trail={reading.trail}
              onSelect={(target, _move, trigger, keyboard) => {
                if (keyboard) trigger.ownerDocument.getElementById('concept-tagged-works-heading')?.focus();
                onChange({ cursor: target });
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}

export function ConceptTaggedWorks(props: Props) {
  const session = useSession();
  const admission = props.read.works;
  const role = props.route.property ?? props.read.requestedRole ?? undefined;
  const roleAvailable = admission?.state === 'available' && admission.properties.some((entry) => entry.id === role);
  const schemeOptions = props.read.schemes.filter((scheme) => scheme.readable && scheme.conceptPage);
  const uniqueScheme = props.read.schemes.length === 1 && schemeOptions.length === 1 ? schemeOptions[0] : undefined;
  const scheme = props.route.scheme ?? uniqueScheme?.id;
  useEffect(() => {
    if (uniqueScheme && !props.route.scheme)
      props.onChange?.({ scheme: uniqueScheme.id, cursor: undefined }, { replace: true });
  }, [uniqueScheme?.id, props.route.scheme, props.onChange]);
  const condition = useMemo(() => requestCondition(props.route.conditionText), [props.route.conditionText]);
  const qualifiers = useMemo(() => requestQualifiers(props.route.tagQualifiersText), [props.route.tagQualifiersText]);
  const search = useMemo<ConceptWorksSelection>(
    () => ({
      conceptId: props.read.public.subject.id,
      ...(roleAvailable && role ? { property: role } : {}),
      ...(scheme ? { scheme } : {}),
      ...(props.route.type ? { type: props.route.type } : {}),
      sort: props.route.sort ?? 'name',
      ...(props.route.includeChildren ? { includeChildren: true } : {}),
      spoilerThreshold: props.route.spoilerThreshold ?? 0,
      ...(qualifiers ? { qualifiers } : {}),
      ...(condition ? { condition } : {}),
      ...(props.route.cursor ? { cursor: props.route.cursor } : {}),
    }),
    [
      props.read.public.subject.id,
      roleAvailable,
      role,
      scheme,
      props.route.type,
      props.route.sort,
      props.route.includeChildren,
      props.route.spoilerThreshold,
      qualifiers,
      condition,
      props.route.cursor,
    ],
  );
  const request = useMemo(
    () =>
      props.route.invalid ||
      (!!props.route.conditionText && !condition) ||
      (!!props.route.tagQualifiersText && !qualifiers)
        ? undefined
        : conceptWorksRequest(search, admission, props.read.schemes, props.locale),
    [
      props.route.invalid,
      props.route.conditionText,
      props.route.tagQualifiersText,
      condition,
      qualifiers,
      search,
      admission,
      props.read.schemes,
      props.locale,
    ],
  );
  const selectionKey = JSON.stringify([
    props.read.public.subject.id,
    props.read.public.subject.release,
    props.read.public.subject.revision,
    props.read.public.subject.context,
    props.locale,
    role,
    scheme,
    props.route.type,
    props.route.sort,
    props.route.includeChildren,
    props.route.spoilerThreshold,
    props.route.conditionText,
    props.route.tagQualifiersText,
    props.route.returnTo,
    session.state,
    session.subject,
    browserSessionOwner.getSnapshot().revision,
  ]);
  const lifetime = useCatalogueLifetime(JSON.stringify([selectionKey, props.read.session, session.csrfToken]));
  const route = { ...props.route, ...(scheme ? { scheme } : {}) };
  return (
    <ConceptWorksVisit
      key={lifetime.generation}
      {...props}
      route={route}
      request={request}
      selectionKey={selectionKey}
      active={lifetime.active}
      selection={search.property && search.scheme ? search : undefined}
      onChange={props.onChange}
    />
  );
}
