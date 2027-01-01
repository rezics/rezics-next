import { classifySubjectInput } from '../subject/pasted-reference';
import { ResourceIdentifier } from '../resource-identifier';
import { entityPickerDistinction } from '@rezics/ui/entity-picker';
import { identityPeers, shortenIdentifier, type identifierPreview } from '@rezics/ui/short-identifier';
import { useLayoutEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { readerSessionSource } from '../reader/lifetime';
import { readWithin } from '../kernel/read-deadline';
import { Link, useRouter } from '@tanstack/react-router';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { ContentItem } from '@rezics/ui/content-item';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { CircleDotIcon, MapIcon, MapPinIcon, PlusIcon, RefreshCwIcon } from 'lucide-react';
import { hasAreaBoundary, pointForDirections } from '../features/geography/model';
import { useGeoAdmission } from '../features/geography/admission';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import {
  AreaPicker,
  CenterPicker,
  type AreaMatch,
  type AreaOption,
  type AreaLookup,
  type AreaQuery,
} from './area-picker';
import { createGeoReaderPort, readGeoPlacements } from '../features/geography/transport';
import { GeoChoice, GeographyLink } from '../geo/controls';
import { PageHeading } from '../shell/page-heading';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session';
import { subjectHref } from '../subject/subject-href';
import {
  GEO_SUBSCRIPTION_LIMIT,
  GEO_SUBSCRIPTION_RADIUS_LIMIT_METERS,
  geoSubscriptionCondition,
  type GeoSubscription,
  type GeoSubscriptionCommand,
  type GeoSubscriptionCondition,
} from './contract';
import {
  readGeoSubscription,
  readGeoSubscriptions,
  writeGeoSubscription,
  type GeoSubscriptionRead,
  type GeoSubscriptionWrite,
} from './server';

type Intent = { command: GeoSubscriptionCommand; key: string };
type Attempt = { intent: Intent; row: GeoSubscription | undefined };
type Review = {
  reason: 'gone' | 'conflict' | 'uncertain';
  original: Pick<GeoSubscription, 'id' | 'revision'> | undefined;
  state: 'failed' | 'changed' | 'gone';
};
type Notice =
  | 'saved'
  | 'invalid'
  | 'uncertain'
  | 'area_unavailable'
  | { failure: 'detail' | 'boundary'; id: string }
  | null;

function conditionLabel(condition: GeoSubscriptionCondition) {
  if (condition.kind === 'area') return m.geo_subscription_fixed_area();
  const format = new Intl.NumberFormat(getLocale(), { maximumSignificantDigits: 21 });
  return m.geo_subscription_distance_from({
    distance: format.format(condition.radiusMeters),
    latitude: format.format(condition.center[1]),
    longitude: format.format(condition.center[0]),
  });
}

function areaPeers(id: string, matches: Map<string, AreaMatch> | undefined) {
  return (
    matches &&
    identityPeers(
      [...matches.values()],
      (area) => area.id,
      (area) => [area.title],
    ).get(id)
  );
}

function AreaIdentity({
  id,
  name,
  peers,
  preview,
}: {
  id: string;
  name?: string | undefined;
  peers?: readonly string[] | undefined;
  preview?: ReturnType<typeof identifierPreview> | undefined;
}) {
  return (
    <span className="inline-flex max-w-full flex-wrap items-baseline gap-x-2">
      <bdi className="wrap-anywhere">{name || m.geo_subscription_fixed_area()}</bdi>
      {(!name || peers || preview) && (
        <ResourceIdentifier value={id} peers={peers} preview={preview} label={m.geo_subscription_fixed_area()} />
      )}
    </span>
  );
}

function ConditionSummary({
  condition,
  matches,
}: {
  condition: GeoSubscriptionCondition;
  matches: Map<string, AreaMatch> | undefined;
}) {
  return (
    <span className="block font-medium text-foreground">
      {condition.kind === 'area' ? (
        <AreaIdentity
          id={condition.areaSubjectId}
          name={matches?.get(condition.areaSubjectId)?.title}
          peers={areaPeers(condition.areaSubjectId, matches)}
        />
      ) : (
        conditionLabel(condition)
      )}
    </span>
  );
}

type Draft = { kind: 'create'; area?: string } | { kind: 'edit'; record: GeoSubscription };

function AreaReturn({
  area,
  matches,
  inline = false,
  original = true,
}: {
  area: string;
  matches: Map<string, AreaMatch> | undefined;
  inline?: boolean;
  original?: boolean;
}) {
  const description = useId();
  const name = matches?.get(area)?.title;
  const peers = areaPeers(area, matches);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <div id={description} className={inline ? 'sr-only' : 'min-w-0 flex-1 basis-48'}>
        <span className="block text-muted-foreground">
          {original ? m.rwgeoorigin_area() : m.geo_subscription_fixed_area()}
        </span>
        <span className="text-base font-semibold">
          {inline ? (
            name && !peers ? (
              name
            ) : (
              shortenIdentifier(area, peers)
            )
          ) : (
            <AreaIdentity id={area} name={name} peers={peers} />
          )}
        </span>
      </div>
      <Link
        to="/geography"
        search={{ area }}
        preload={false}
        aria-describedby={description}
        className={buttonVariants({ variant: inline ? 'ghost' : 'outline', size: 'sm', className: 'ui-control-sm' })}
      >
        <MapIcon aria-hidden="true" />
        {m.geography_view_map()}
      </Link>
    </div>
  );
}

function ConditionEditor({
  draft,
  query,
  lookup,
  matches,
  rejected,
  onChangeDraft,
  disabled,
  stale,
  onSave,
  onCancel,
}: {
  draft: Draft;
  query: AreaQuery | undefined;
  lookup: AreaLookup;
  rejected: boolean;
  onChangeDraft: () => void;
  matches: Map<string, AreaMatch> | undefined;
  disabled: boolean;
  stale: boolean;
  onSave: (condition: GeoSubscriptionCondition) => void;
  onCancel: () => void;
}) {
  const original = draft.kind === 'edit' ? draft.record.condition : undefined;
  const [kind, setKind] = useState<GeoSubscriptionCondition['kind']>(original?.kind ?? 'area');
  const [invalid, setInvalid] = useState(false);
  const id = useId();
  const areaId = draft.kind === 'create' ? draft.area : original?.kind === 'area' ? original.areaSubjectId : undefined;
  const [area, setArea] = useState(areaId ?? '');
  const [choice, setChoice] = useState<AreaOption>();
  const [mode, setMode] = useState<'search' | 'selected'>(areaId ? 'selected' : 'search');
  const searching = mode === 'search' && !!query;
  const selected = mode === 'selected';
  const areaFields = useRef<HTMLFieldSetElement>(null);
  const moveFocus = useRef(false);
  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    areaFields.current?.querySelector<HTMLElement>('h3, input')?.focus();
  }, [searching, selected]);
  // A newly chosen point cannot be promoted to a boundary by the inventory's earlier placement read.
  const match = query && choice?.id === area ? choice : matches?.get(area);
  const label = match?.title;
  const unavailable = kind === 'area' && !searching && (rejected || match?.boundary === false);
  const radius = original?.kind === 'radius' ? original : undefined;
  const [latitude, setLatitude] = useState(String(radius?.center[1] ?? ''));
  const [longitude, setLongitude] = useState(String(radius?.center[0] ?? ''));
  const [centerName, setCenterName] = useState('');
  const [findingCenter, setFindingCenter] = useState(false);
  const choosing = kind === 'area' ? searching : findingCenter && !!query;
  const distance = useRef<HTMLInputElement>(null);
  const focusRadius = useRef(false);
  useLayoutEffect(() => {
    if (!focusRadius.current || kind !== 'radius') return;
    focusRadius.current = false;
    if (latitude && longitude) distance.current?.focus();
    else distance.current?.form?.querySelector<HTMLInputElement>('input[name="latitude"]')?.focus();
  }, [kind, latitude, longitude]);
  const field = (name: string) => `${id}-${name}`;

  function switchCondition(next: GeoSubscriptionCondition['kind']) {
    setKind(next);
    setInvalid(false);
    onChangeDraft();
  }

  function changeArea() {
    moveFocus.current = true;
    onChangeDraft();
    setMode('search');
    setArea('');
    setChoice(undefined);
    setInvalid(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || stale || choosing || unavailable) return;
    const values = new FormData(event.currentTarget);
    const exact = classifySubjectInput(area, location.origin);
    const condition =
      kind === 'area'
        ? { kind, areaSubjectId: exact.kind === 'exact' ? exact.subjectId : '' }
        : {
            kind,
            center: [Number(values.get('longitude')), Number(values.get('latitude'))],
            radiusMeters: Number(values.get('distance')),
          };
    const parsed = v.safeParse(geoSubscriptionCondition, condition);
    setInvalid(!parsed.success);
    if (parsed.success) onSave(parsed.output);
  }

  return (
    <form
      className="space-y-4"
      onSubmit={submit}
      onInput={() => {
        setInvalid(false);
        onChangeDraft();
      }}
    >
      <fieldset className="space-y-4" disabled={disabled}>
        <div className="max-w-sm">
          <GeoChoice
            label={m.geo_subscription_condition()}
            options={['area', 'radius'] as const}
            value={kind}
            disabled={disabled}
            describe={(option) =>
              option === 'area' ? m.geo_subscription_fixed_area() : m.geo_subscription_fixed_radius()
            }
            onChange={switchCondition}
          />
        </div>
        <fieldset
          ref={areaFields}
          hidden={kind !== 'area'}
          disabled={kind !== 'area'}
          className="min-w-0 max-w-lg space-y-2"
        >
          {searching ? (
            <AreaPicker
              lookup={lookup}
              query={query}
              disabled={disabled || stale || kind !== 'area'}
              onSelect={(selected) => {
                moveFocus.current = true;
                onChangeDraft();
                setChoice(selected);
                setArea(selected.id);
                setMode('selected');
                setInvalid(false);
              }}
            />
          ) : selected ? (
            <div className="flex min-w-0 items-start gap-2">
              <MapPinIcon aria-hidden="true" className="mt-1 size-5 shrink-0" />
              <div className="min-w-0">
                <h3 tabIndex={-1} className="scroll-mt-24 text-lg font-semibold wrap-anywhere">
                  <AreaIdentity
                    id={area}
                    name={label}
                    peers={areaPeers(area, matches)}
                    preview={query ? entityPickerDistinction(choice)?.preview : undefined}
                  />
                </h3>
              </div>
            </div>
          ) : (
            <>
              <Label htmlFor={field('area')}>{m.geo_subscription_area_link()}</Label>
              <Input
                id={field('area')}
                name="area"
                value={area}
                onChange={(event) => {
                  setArea(event.currentTarget.value);
                  setInvalid(false);
                }}
                required
                maxLength={2048}
                spellCheck={false}
                autoComplete="off"
              />
              {label && <bdi className="block font-medium">{label}</bdi>}
            </>
          )}
          {selected && (
            <Button type="button" variant="link" className="ui-control px-0" disabled={stale} onClick={changeArea}>
              {m.geo_subscription_change_area()}
            </Button>
          )}
        </fieldset>
        <fieldset hidden={kind !== 'radius'} disabled={kind !== 'radius'} className="min-w-0">
          {query && (
            <NativeDisclosure
              label={m.geography_search_label()}
              open={findingCenter}
              onToggle={(event) => setFindingCenter(event.currentTarget.open)}
              className="mb-2 max-w-lg"
            >
              {findingCenter && (
                <CenterPicker
                  query={query}
                  disabled={disabled || stale || kind !== 'radius'}
                  onSelect={({ title, center }) => {
                    setLongitude(String(center[0]));
                    setLatitude(String(center[1]));
                    setCenterName(title);
                    setFindingCenter(false);
                    setInvalid(false);
                    distance.current?.focus();
                  }}
                />
              )}
            </NativeDisclosure>
          )}
          {query && centerName && <bdi className="mb-3 block text-lg font-semibold wrap-anywhere">{centerName}</bdi>}
          <div className="grid min-w-0 gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor={field('latitude')}>{m.geo_subscription_latitude()}</Label>
              <Input
                id={field('latitude')}
                name="latitude"
                type="number"
                required
                step="any"
                min={-90}
                max={90}
                value={latitude}
                onChange={(event) => {
                  setLatitude(event.currentTarget.value);
                  setCenterName('');
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={field('longitude')}>{m.geo_subscription_longitude()}</Label>
              <Input
                id={field('longitude')}
                name="longitude"
                type="number"
                required
                step="any"
                min={-180}
                max={180}
                value={longitude}
                onChange={(event) => {
                  setLongitude(event.currentTarget.value);
                  setCenterName('');
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={field('distance')}>{m.geo_subscription_radius_meters()}</Label>
              <Input
                ref={distance}
                id={field('distance')}
                name="distance"
                type="number"
                required
                step="any"
                min={1}
                max={GEO_SUBSCRIPTION_RADIUS_LIMIT_METERS}
                defaultValue={radius?.radiusMeters}
              />
            </div>
          </div>
        </fieldset>
        {invalid ? <p role="alert">{m.geo_subscription_invalid()}</p> : null}
        <div className="flex flex-wrap gap-2">
          {unavailable ? (
            <>
              {!rejected && (
                <p className="basis-full text-sm" role="status">
                  {m.geo_subscription_area_unavailable()}
                </p>
              )}
              <Button
                type="button"
                className="ui-control"
                disabled={stale}
                onClick={() => {
                  if (match?.center && !latitude && !longitude) {
                    setLatitude(String(match.center[1]));
                    setLongitude(String(match.center[0]));
                    setCenterName(match.title);
                  }
                  setFindingCenter(false);
                  focusRadius.current = true;
                  switchCondition('radius');
                }}
              >
                {m.geo_subscription_fixed_radius()}
              </Button>
            </>
          ) : (
            <Button className="ui-control" type="submit" disabled={stale || choosing}>
              {m.settings_notification_save()}
            </Button>
          )}
          <Button className="ui-control" type="button" variant="outline" onClick={onCancel}>
            {m.action_cancel()}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

export type SubscriptionPort = {
  areas(viewer: string, locale: string, ids: string[], signal: AbortSignal): Promise<Map<string, AreaMatch>>;
  list(accountId: string, csrfToken: string, signal: AbortSignal): Promise<GeoSubscriptionRead>;
  detail(
    accountId: string,
    id: string,
    csrfToken: string,
  ): Promise<{ kind: 'ready'; subscription: GeoSubscription } | { kind: 'denied' | 'gone' | 'unavailable' }>;
  write(accountId: string, csrfToken: string, intent: Intent): Promise<GeoSubscriptionWrite>;
};

const nativePort: SubscriptionPort = {
  async areas(expectedReader, locale, subjectIds, signal) {
    const result = await readGeoPlacements({ expectedReader, locale, subjectIds }, signal);
    const matches = new Map<string, AreaMatch>();
    if (result.state === 'ready') {
      for (const { subjectId, subject, geometry } of result.data) {
        if (subject)
          matches.set(subjectId, {
            id: subjectId,
            title: subject.label ?? '',
            boundary: hasAreaBoundary(subject.type, geometry),
            center: pointForDirections(geometry),
          });
      }
    }
    return matches;
  },
  list: (accountId, csrfToken, signal) =>
    readGeoSubscriptions({ data: { accountId }, headers: { 'x-csrf-token': csrfToken }, signal }),
  detail: (accountId, id, csrfToken) =>
    readGeoSubscription({ data: { accountId, id }, headers: { 'x-csrf-token': csrfToken } }),
  write: (accountId, csrfToken, intent) =>
    writeGeoSubscription({ data: { accountId, ...intent }, headers: { 'x-csrf-token': csrfToken } }),
};

type PageProps = { initial: GeoSubscriptionRead; area?: string | undefined };

export function GeoSubscriptionsPage(props: PageProps) {
  const session = useSession();
  const source = readerSessionSource(useQueryClient());
  const generation = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const reader = useGeoAdmission();
  const router = useRouter();
  const { initial } = props;
  if (
    session.state !== 'signed-in' ||
    !session.subject ||
    !session.csrfToken ||
    (initial.kind === 'ready' && (session.subject !== initial.accountId || session.csrfToken !== initial.csrfToken))
  ) {
    const checking = session.state === 'unknown';
    return (
      <section className="mx-auto w-full min-w-0 max-w-4xl space-y-3">
        <GeographyLink />
        <PageHeading>{m.geo_subscription_heading()}</PageHeading>
        <p role="status">{checking ? m.access_loading() : m.geo_subscription_unavailable()}</p>
        {!checking && (
          <Button className="ui-control" type="button" variant="outline" onClick={() => void router.invalidate()}>
            {m.geography_check_access()}
          </Button>
        )}
      </section>
    );
  }
  return (
    <SubscriptionInventory
      {...props}
      key={session.subject + ':' + generation}
      current={() => source.snapshot() === generation && source.read()?.state === 'signed-in'}
      port={nativePort}
      areaQuery={
        reader.state === 'ready' && reader.subject === session.subject
          ? createGeoReaderPort(reader, getLocale()).query
          : undefined
      }
      canReadNames={reader.state === 'ready' && reader.subject === session.subject}
      viewer={session.subject}
      credential={session.csrfToken}
    />
  );
}

export function SubscriptionInventory({
  initial,
  area,
  port,
  viewer,
  credential,
  current = () => true,
  canReadNames = true,
  areaQuery,
}: PageProps & {
  areaQuery?: AreaQuery | undefined;
  canReadNames?: boolean;
  current?: () => boolean;
  port: SubscriptionPort;
  viewer: string;
  credential: string;
}) {
  const [observation, setPage] = useState(initial);
  const page =
    observation.kind === 'ready' && (observation.accountId !== viewer || observation.csrfToken !== credential)
      ? { kind: 'denied' as const }
      : observation;
  const [draft, setDraft] = useState<Draft | null>(area ? { kind: 'create', area } : null);
  const edit = draft?.kind === 'edit' ? draft.record : undefined;
  const [deleteTarget, setDeleteTarget] = useState<GeoSubscription | null>(null);
  const [pending, setPending] = useState<Attempt | null>(null);
  const [review, setReview] = useState<Review>();
  const visit = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    visit.current = controller;
    return () => controller.abort();
  }, [viewer, credential]);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const newButton = useRef<HTMLButtonElement>(null);
  const occupied = useRef(false);
  const editor = useRef<HTMLHeadingElement>(null);
  const opened = useRef<Draft | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const saved = useRef<HTMLHeadingElement>(null);
  const message = useRef<HTMLDivElement>(null);
  const full = page.kind === 'ready' && page.subscriptions.length >= GEO_SUBSCRIPTION_LIMIT;
  const matchesOrigin = (row: GeoSubscription) => row.condition.kind === 'area' && row.condition.areaSubjectId === area;
  const existing = page.kind === 'ready' && page.subscriptions.find(matchesOrigin);
  const editing =
    draft !== null && (draft.kind === 'edit' || !!review || !!pending || (!full && !(draft.area && existing)));
  const disabled = busy || pending !== null;
  const stale = review?.state === 'failed';
  const latest =
    edit && review?.state === 'changed' && page.kind === 'ready'
      ? page.subscriptions.find((row) => row.id === edit.id)
      : undefined;
  const blocked = stale || (!!edit && review?.state === 'gone') || (!edit && full);
  const failedRow = notice && typeof notice === 'object' ? notice : undefined;
  const hideActions = editing || stale || pending !== null;
  const pendingCommand = pending?.intent.command;
  const pendingRow = pendingCommand?.kind === 'delete' || pendingCommand?.kind === 'state' ? pending?.row : undefined;
  const origin = page.kind === 'ready' ? area : undefined;
  const areas =
    page.kind === 'ready'
      ? page.subscriptions.flatMap(({ condition }) => (condition.kind === 'area' ? [condition.areaSubjectId] : []))
      : [];
  const showOrigin = editing || !existing;
  const ids = [...new Set(origin ? [origin, ...areas] : areas)].sort().join(',');
  const locale = getLocale();
  const [matches, setMatches] = useState<Map<string, AreaMatch>>();
  useLayoutEffect(() => {
    setMatches(undefined);
    if (!ids || !canReadNames) return;
    const controller = new AbortController();
    void port.areas(viewer, locale, ids.split(','), controller.signal).then(
      (matches) => {
        if (!controller.signal.aborted) setMatches(matches);
      },
      () => {
        /* The inventory and its exact area IDs remain usable. */
      },
    );
    return () => controller.abort();
  }, [ids, viewer, credential, port, locale, canReadNames]);
  useLoadingFeedback(busy);

  useLayoutEffect(() => {
    if (busy) return;
    const opening = editing && draft !== opened.current;
    opened.current = draft;
    if (notice || review) message.current?.focus();
    else if (opening && opener.current) editor.current?.focus();
    else if (opener.current && !editing) {
      (opener.current.isConnected ? opener.current : saved.current)?.focus();
      opener.current = null;
    }
  }, [busy, draft, editing, notice, review]);

  function closeEditor() {
    setDraft(null);
    setNotice(null);
    if (!stale) setReview(undefined);
  }

  async function run(action: () => Promise<void>) {
    if (occupied.current || !current()) return;
    occupied.current = true;
    setBusy(true);
    try {
      await action();
    } finally {
      occupied.current = false;
      setBusy(false);
    }
  }

  function retire() {
    setPage({ kind: 'denied' });
    setDraft(null);
    setPending(null);
    setReview(undefined);
    setDeleteTarget(null);
    setNotice(null);
  }

  async function inventory(): Promise<GeoSubscriptionRead> {
    const signal = visit.current?.signal;
    if (!signal || signal.aborted || !current()) return { kind: 'denied' };
    const result = await readWithin((read) => port.list(viewer, credential, read), signal, 10_000).catch(() => ({
      kind: 'unavailable' as const,
    }));
    if (
      signal.aborted ||
      !current() ||
      (result.kind === 'ready' && (result.accountId !== viewer || result.csrfToken !== credential))
    )
      return { kind: 'denied' };
    return result;
  }

  async function compare({ reason, original }: Pick<Review, 'reason' | 'original'>) {
    const result = await inventory();
    if (result.kind === 'denied') return retire();
    const row =
      original && result.kind === 'ready' ? result.subscriptions.find((item) => item.id === original.id) : undefined;
    // Never bind a new Save to an old revision returned by a lagging inventory.
    const behind =
      row &&
      original &&
      (reason === 'gone' ||
        row.revision < original.revision ||
        (reason === 'conflict' && row.revision === original.revision));
    if (result.kind !== 'ready' || behind) {
      setReview({ reason, original, state: 'failed' });
      return;
    }
    setPage(result);
    setReview({ reason, original, state: original && !row ? 'gone' : 'changed' });
  }

  function reload() {
    void run(async () => {
      if (review?.state === 'failed') return compare(review);
      const result = await inventory();
      if (result.kind === 'denied') return retire();
      setPage(result);
      if (page.kind === 'ready') setDraft(null);
      setReview(undefined);
      setNotice(null);
    });
  }

  function open(id: string) {
    if (page.kind !== 'ready') return;
    const { accountId, csrfToken } = page;
    void run(async () => {
      setReview(undefined);
      setDraft(null);
      try {
        const result = await port.detail(accountId, id, csrfToken);
        if (!current()) return retire();
        if (result.kind === 'ready') {
          setDraft({ kind: 'edit', record: result.subscription });
          setNotice(null);
          return;
        }
        if (result.kind === 'gone') {
          setNotice(null);
          return compare({ reason: 'gone', original: page.subscriptions.find((row) => row.id === id) });
        }
        if (result.kind === 'denied') return retire();
      } catch {
        // Keep the current list and let the reader reopen or refresh it.
      }
      setNotice({ failure: 'detail', id });
    });
  }

  function submit(attempt: Attempt) {
    if (page.kind !== 'ready') return;
    const { accountId, csrfToken } = page;
    const { intent, row } = attempt;
    void run(async () => {
      if (intent.command.kind === 'state' || intent.command.kind === 'delete') setDraft(null);
      setPending(attempt);
      setNotice(null);
      let result: GeoSubscriptionWrite;
      try {
        result = await port.write(accountId, csrfToken, intent);
      } catch {
        result = { kind: 'uncertain' };
      }
      if (!current() || result.kind === 'denied') return retire();
      if (result.kind === 'uncertain') {
        setNotice('uncertain');
        return compare({ reason: 'uncertain', original: row });
      }
      setPending(null);
      if (result.kind === 'saved') {
        const { observation } = result;
        if (
          observation.kind === 'denied' ||
          (observation.kind === 'ready' && (observation.accountId !== viewer || observation.csrfToken !== credential))
        )
          return retire();
        setPage(observation);
        setReview(undefined);
        setDraft(null);
        opener.current = null;
        setNotice('saved');
      } else if (result.kind === 'gone' || result.kind === 'conflict') {
        return compare({ reason: result.kind, original: row });
      } else if (result.kind === 'area_unavailable' && intent.command.kind === 'state') {
        setNotice({ failure: 'boundary', id: intent.command.id });
      } else setNotice(result.kind);
    });
  }

  function write(command: GeoSubscriptionCommand) {
    if (page.kind !== 'ready') return;
    const row =
      command.kind === 'create'
        ? undefined
        : command.kind === 'edit'
          ? (latest ?? edit)
          : page.subscriptions.find((item) => item.id === command.id);
    submit({ intent: { command, key: crypto.randomUUID() }, row });
  }

  const noticeText =
    typeof notice === 'string'
      ? {
          saved: m.settings_saved,
          invalid: m.geo_subscription_invalid,
          uncertain: m.geo_subscription_uncertain,
          area_unavailable: m.geo_subscription_area_unavailable,
        }[notice]()
      : !notice && review
        ? {
            failed: m.geo_subscription_conflict,
            changed: m.geo_subscription_changed,
            gone: m.geo_subscription_gone,
          }[review.state]()
        : null;

  return (
    <section
      className="mx-auto w-full min-w-0 max-w-4xl space-y-5 pb-8 wrap-anywhere"
      aria-busy={busy}
      aria-labelledby="subscription-title"
    >
      <header className="space-y-2">
        {!origin && !disabled && <GeographyLink />}
        <PageHeading id="subscription-title">{m.geo_subscription_heading()}</PageHeading>
        {page.kind === 'ready' && (page.subscriptions.length === 0 || (editing && !edit)) && (
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {m.geo_subscription_description()}
          </p>
        )}
      </header>
      {noticeText && page.kind !== 'denied' && (
        <div
          ref={message}
          tabIndex={-1}
          className="flex scroll-mt-24 flex-wrap items-center gap-3 rounded-md bg-muted px-3 py-2 text-sm focus-visible:ring-2"
        >
          <div role={notice === 'saved' ? 'status' : 'alert'}>
            {pendingRow && (
              <>
                <strong>
                  {pendingCommand?.kind === 'delete'
                    ? m.library_collection_delete()
                    : pendingCommand?.kind === 'state' && pendingCommand.state === 'paused'
                      ? m.geo_subscription_pause()
                      : m.geo_subscription_resume()}
                </strong>
                <ConditionSummary matches={matches} condition={pendingRow.condition} />
              </>
            )}
            <span>{noticeText}</span>
            {latest && !pending && (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <ConditionSummary matches={matches} condition={latest.condition} />
                <Badge variant="outline">
                  {latest.state === 'active' ? m.access_active() : m.library_state_paused()}
                </Badge>
              </div>
            )}
            {pending && stale && <p>{m.geo_subscription_unavailable()}</p>}
            {editing && !edit && full && <p>{m.geo_subscription_limit()}</p>}
          </div>
          {pending && notice === 'uncertain' && (
            <Button className="ui-control" type="button" disabled={busy} onClick={() => submit(pending)}>
              {m.guide_retry()}
            </Button>
          )}
          {stale && !pending && (
            <Button className="ui-control" type="button" variant="outline" disabled={disabled} onClick={reload}>
              {m.guide_retry()}
            </Button>
          )}
        </div>
      )}
      {showOrigin && origin && !disabled && <AreaReturn area={origin} matches={matches} />}
      {page.kind !== 'ready' ? (
        <div className="space-y-3">
          <p role="status">{page.kind === 'denied' ? m.geo_subscription_denied() : m.geo_subscription_unavailable()}</p>
          <Button className="ui-control" type="button" variant="outline" disabled={busy} onClick={reload}>
            {m.guide_retry()}
          </Button>
        </div>
      ) : (
        <>
          {editing && (
            <section aria-labelledby="geo-editor-heading" className="space-y-4 border-y py-5">
              <h2 id="geo-editor-heading" ref={editor} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold">
                {edit ? m.geo_subscription_edit_heading() : m.geo_subscription_new_heading()}
              </h2>
              <ConditionEditor
                key={edit?.id ?? 'create'}
                draft={draft}
                query={canReadNames ? areaQuery : undefined}
                lookup={async (id, signal) => (await port.areas(viewer, locale, [id], signal)).get(id)}
                matches={matches}
                rejected={notice === 'area_unavailable'}
                onChangeDraft={() => {
                  if (notice === 'invalid' || notice === 'area_unavailable') setNotice(null);
                }}
                stale={blocked}
                disabled={disabled}
                onSave={(condition) =>
                  write(
                    edit
                      ? { kind: 'edit', id: edit.id, expectedRevision: (latest ?? edit).revision, condition }
                      : { kind: 'create', condition },
                  )
                }
                onCancel={() => {
                  opener.current ??= newButton.current;
                  closeEditor();
                }}
              />
            </section>
          )}
          <section aria-labelledby="geo-current-heading" hidden={stale || (editing && page.subscriptions.length === 0)}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
              <h2 id="geo-current-heading" tabIndex={-1} ref={saved} className="scroll-mt-24 text-lg font-semibold">
                {m.geo_subscription_saved_heading()}
              </h2>
              <div className={hideActions ? 'hidden' : 'flex flex-wrap items-center gap-2'}>
                <Button
                  className="ui-touch-target"
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  title={m.settings_reload()}
                  aria-label={m.settings_reload()}
                  disabled={busy || hideActions}
                  onClick={reload}
                >
                  <RefreshCwIcon aria-hidden="true" />
                </Button>
                {!full && (
                  <Button
                    ref={newButton}
                    type="button"
                    className="ui-control"
                    disabled={busy || hideActions}
                    onClick={(e) => {
                      opener.current = e.currentTarget;
                      setReview(undefined);
                      setDraft({ kind: 'create' });
                      setNotice(null);
                    }}
                  >
                    <PlusIcon aria-hidden="true" />
                    {m.geo_subscription_new_heading()}
                  </Button>
                )}
              </div>
            </div>
            {full && !editing && <p className="py-3 text-sm">{m.geo_subscription_limit()}</p>}
            {page.subscriptions.length === 0 ? (
              <p className="py-5 text-muted-foreground">{m.geo_subscription_empty()}</p>
            ) : (
              <ul className="divide-y px-1">
                {(existing
                  ? [existing, ...page.subscriptions.filter((row) => row !== existing)]
                  : page.subscriptions
                ).map((row) => {
                  const id = row.condition.kind === 'area' ? row.condition.areaSubjectId : undefined;
                  const name = id && matches?.get(id)?.title;
                  return (
                    <ContentItem
                      key={row.id}
                      headingLevel={3}
                      title={
                        id ? (
                          <AreaIdentity id={id} name={name || undefined} peers={areaPeers(id, matches)} />
                        ) : (
                          conditionLabel(row.condition)
                        )
                      }
                      visual={
                        row.condition.kind === 'area' ? (
                          <MapPinIcon aria-hidden="true" className="mt-1 size-5" />
                        ) : (
                          <CircleDotIcon aria-hidden="true" className="mt-1 size-5" />
                        )
                      }
                      metadata={
                        <>
                          <Badge variant={row.state === 'active' ? 'secondary' : 'outline'}>
                            {row.state === 'active' ? m.access_active() : m.library_state_paused()}
                          </Badge>
                          {id && id === origin && areas.length > 1 && !editing && <span>{m.rwgeoorigin_area()}</span>}
                          {id && !disabled && (
                            <a
                              href={subjectHref({ id, label: '' }, locale).href}
                              className="underline underline-offset-4"
                            >
                              {m.geography_open_subject()}
                            </a>
                          )}
                          {id && !disabled && !editing && (
                            <AreaReturn inline original={id === origin} area={id} matches={matches} />
                          )}
                        </>
                      }
                      state={
                        failedRow?.id === row.id ? (
                          <div ref={message} role="alert" tabIndex={-1} className="scroll-mt-24 text-sm">
                            {failedRow.failure === 'boundary'
                              ? m.geo_subscription_area_unavailable()
                              : m.geography_details_failed()}
                          </div>
                        ) : null
                      }
                      actions={
                        <div className={hideActions ? 'hidden' : 'flex flex-wrap gap-1'}>
                          <Button
                            size="sm"
                            type="button"
                            variant="outline"
                            className="ui-control-sm"
                            disabled={busy || hideActions}
                            onClick={(e) => {
                              opener.current = e.currentTarget;
                              open(row.id);
                            }}
                          >
                            {failedRow?.id === row.id && failedRow.failure === 'detail'
                              ? m.geography_retry()
                              : m.library_collection_edit()}
                          </Button>
                          <Button
                            size="sm"
                            type="button"
                            variant="outline"
                            className="ui-control-sm"
                            disabled={busy || hideActions}
                            onClick={() =>
                              write({
                                kind: 'state',
                                id: row.id,
                                expectedRevision: row.revision,
                                state: row.state === 'active' ? 'paused' : 'active',
                              })
                            }
                          >
                            {row.state === 'active' ? m.geo_subscription_pause() : m.geo_subscription_resume()}
                          </Button>
                          <Button
                            size="sm"
                            type="button"
                            variant="ghost"
                            className="ui-control-sm"
                            disabled={busy || hideActions}
                            onClick={() => setDeleteTarget(row)}
                          >
                            {m.library_collection_delete()}
                          </Button>
                        </div>
                      }
                    />
                  );
                })}
              </ul>
            )}
          </section>
          <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
            <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
              <AlertDialogHeader>
                <AlertDialogTitle>{m.geo_subscription_delete_heading()}</AlertDialogTitle>
                <AlertDialogDescription className="wrap-anywhere">
                  {deleteTarget && <ConditionSummary matches={matches} condition={deleteTarget.condition} />}
                  {m.geo_subscription_delete_description()}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{m.action_cancel()}</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => {
                    if (!deleteTarget) return;
                    write({ kind: 'delete', id: deleteTarget.id, expectedRevision: deleteTarget.revision });
                    setDeleteTarget(null);
                  }}
                >
                  {m.library_collection_delete()}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </>
      )}
    </section>
  );
}
