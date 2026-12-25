import { pageText } from '../../pages/shared';
import { websiteSignInHref } from '../../../session/return-target';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { pickText, pickZoneName, UI_LOCALES, type ZoneConfiguration, type ZoneLanguage } from '@rezics/composition';
import {
  BookOpen,
  ChefHat,
  Clapperboard,
  FilePenLine,
  Gamepad2,
  LibraryBig,
  LockKeyhole,
  MessagesSquare,
  PanelsTopLeft,
  UsersRound,
  ChevronRight,
  type LucideIcon,
} from 'lucide-react';
import { LayoutIdentity, type LayoutSummary } from './layout-summary';
import { MyZonesLink } from './return-link';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Field, FieldLabel, FieldDescription } from '@rezics/ui/shadcn/field';
import { ZoneNameFields } from '../editor/name-fields';
import { PageHeading } from '../../../shell/page-heading';
import { m } from '../../../paraglide/messages.js';
import type { NavigationSession } from '../../../shell/navigation';
import { starterChoices } from './starters';
import {
  editorHref,
  invalidLabels,
  zonePaths,
  type CommandOutcome,
  type CreateCommand,
  type DuplicateCommand,
} from './model';
import { CreateNavigationGuard } from './create-navigation';
import { ZoneFeedback, useSettlementFocus, type KeyboardActivation } from './feedback';
import { hasValidOwnerCsrfToken, type OwnerCapture, type OwnerLifetime } from '../editor/owner-lifetime';

// Only describe the paths in the bundled starters. These labels never enter the saved configuration.
const starterPageLabels = new Map<string, typeof m.zone_home>([
  ['editions', m.subject_editions],
  ['works', m.subject_works],
  ['add-ons', m.zones_create_addons],
  ['releases', m.subject_releases],
  ['volumes', m.book_contents_manga_volumes],
  ['films', m.discover_films],
  ['series', m.discover_tv],
  ['book-series', m.work_franchise_kind_book_series],
  ['creative-works', m.zones_create_series],
]);

const starterIcons: Record<string, LucideIcon> = {
  simple: FilePenLine,
  anime: Clapperboard,
  book: BookOpen,
  character: UsersRound,
  game: Gamepad2,
  manga: PanelsTopLeft,
  recipe: ChefHat,
  series: LibraryBig,
  'visual-novel': MessagesSquare,
};

type NamedCommand = Pick<DuplicateCommand, 'labels' | 'primaryLanguage' | 'key'>;

type DraftProps = {
  locale: string;
  session: NavigationSession;
  initialStarter?: string | null;
  owner?: OwnerLifetime;
  onNavigate: (href: string) => void;
};

export type CreateProps = DraftProps & {
  onCreate: (command: CreateCommand, capture?: OwnerCapture) => Promise<CommandOutcome>;
};

type DuplicateProps = DraftProps & {
  source: LayoutSummary;
  listCursor?: string | undefined;
  sourceName: ReturnType<typeof pickZoneName>;
  returnTo: string;
  onDuplicate: (command: DuplicateCommand, capture?: OwnerCapture) => Promise<CommandOutcome>;
};

type DraftFormProps<T extends CreateCommand | DuplicateCommand> = DraftProps & {
  duplicate?: Pick<DuplicateProps, 'listCursor' | 'source' | 'sourceName' | 'returnTo'>;
  makeCommand: (names: NamedCommand, starter: string) => T;
  onCreate: (command: T, capture?: OwnerCapture) => Promise<CommandOutcome>;
};

const actionClassName = 'ui-control min-w-0 text-start';

const noSubscription = () => () => {};
const fixtureSnapshot = () => null;
export function CreateZone(props: CreateProps) {
  return <ZoneDraft {...props} makeCommand={(names, starter) => ({ ...names, starter })} />;
}

export function DuplicateZone({ listCursor, source, sourceName, returnTo, onDuplicate, ...props }: DuplicateProps) {
  return (
    <ZoneDraft
      {...props}
      duplicate={{ listCursor, source, sourceName, returnTo }}
      makeCommand={(names) => ({ id: source.id, revision: source.revision, ...names })}
      onCreate={onDuplicate}
    />
  );
}

function ZoneDraft<T extends CreateCommand | DuplicateCommand>(props: DraftFormProps<T>) {
  const snapshot = useSyncExternalStore(
    props.owner?.subscribe ?? noSubscription,
    props.owner?.snapshot ?? fixtureSnapshot,
    props.owner?.snapshot ?? fixtureSnapshot,
  );
  return <CreateVisit key={`${snapshot?.incarnation ?? 'fixture'}:${props.session}`} {...props} />;
}

function CreateVisit<T extends CreateCommand | DuplicateCommand>({
  locale,
  session,
  owner,
  duplicate,
  initialStarter,
  makeCommand,
  onCreate,
  onNavigate,
}: DraftFormProps<T>) {
  const starterId = useId();
  const options = { locale: locale as never };
  const settlementFocus = useSettlementFocus();
  const initialLanguage = UI_LOCALES.find((language) => language === locale) ?? 'en';
  const guest = !duplicate && session === 'signed-out';
  const initial = (!duplicate && starterChoices.find((choice) => choice.id === initialStarter)?.id) || '';
  const [starter, setStarter] = useState(initial);
  const [labels, setLabels] = useState<ZoneConfiguration['labels'] | null>(duplicate || initial ? {} : null);
  const [primaryLanguage, setPrimaryLanguage] = useState<ZoneLanguage>(initialLanguage);
  const [command, setCommand] = useState<T | null>(null);
  const [result, setResult] = useState<CommandOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const submitActivation = useRef<KeyboardActivation | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const inFlight = useRef(false);
  const retained = useRef<T | null>(null);
  const creationSucceeded = useRef(false);
  const leftVisit = useRef(false);
  const clearBlockedDeparture = useRef<(() => void) | null>(null);
  const alert = useRef<HTMLElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const gallery = useRef<HTMLElement>(null);
  const namesSection = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const capture = owner?.capture();
  const isCurrent = (admission: OwnerCapture | null | undefined) =>
    sessionRef.current === 'signed-in' && (!owner || owner.isCurrent(admission));
  const canWrite = session === 'signed-in' && (!owner || hasValidOwnerCsrfToken(capture?.csrfToken));
  const isDuplicate = duplicate !== undefined;
  const sourceNeedsReview =
    isDuplicate && (result?.kind === 'missing' || (result?.kind === 'conflict' && !!result.sourceLayout));
  const frozen = busy || command !== null || sourceNeedsReview;
  const selectedStarter = starterChoices.find((choice) => choice.id === starter);
  const rejectedNames =
    !duplicate && result?.kind === 'invalid'
      ? result.fields?.filter((field) => field.startsWith('/configuration/labels/'))
      : undefined;
  const nameErrors = rejectedNames?.length ? rejectedNames : labels ? invalidLabels(labels, primaryLanguage) : [];
  const needsName = !duplicate && nameErrors.length > 0;
  const returnTo = duplicate?.returnTo ?? zonePaths(locale).list;
  const signInReturnTo = duplicate?.returnTo ?? zonePaths(locale).create;
  useEffect(() => {
    if (isDuplicate && (!owner || owner.isCurrent(capture))) heading.current?.focus();
  }, [capture, isDuplicate, owner]);

  function changeStarter(value: string | null) {
    if (!guest && !isCurrent(capture)) return;
    const id = value ?? '';
    setStarter(id);
    setLabels((current) => current ?? (id ? {} : null));
    setResult(null);
    if (!starter || !id) {
      requestAnimationFrame(() => {
        if (!guest && !isCurrent(capture)) return;
        const target = id
          ? choose.current
          : gallery.current?.querySelector<HTMLButtonElement>(`button[value="${starter}"]`);
        target?.focus({ preventScroll: true });
        target?.scrollIntoView?.({ block: 'center' });
      });
    }
  }

  function pageLabel(route: string) {
    return route ? (starterPageLabels.get(route)?.({}, options) ?? route) : m.zone_home({}, options);
  }

  function tile(choice: (typeof starterChoices)[number]) {
    const name = pickText(choice.labels, locale);
    const simple = choice.id === 'simple';
    const Icon = starterIcons[choice.id] ?? PanelsTopLeft;
    const description = starterId + '-' + choice.id;
    return (
      <div
        key={choice.id}
        className={cn(
          'relative flex min-w-0 w-full items-center gap-3 hover:bg-muted',
          simple
            ? 'rounded-xl bg-muted/60 p-4 @min-[48rem]/create-zone:flex-col @min-[48rem]/create-zone:items-start @min-[48rem]/create-zone:p-6'
            : 'py-3 border-b border-border',
        )}
      >
        <Icon className={cn('size-5 shrink-0', simple && '@min-[48rem]/create-zone:size-10')} aria-hidden />
        <span className="min-w-0 flex-1 space-y-1">
          <button
            type="button"
            value={choice.id}
            ref={simple ? choose : undefined}
            aria-describedby={description}
            onClick={() => changeStarter(choice.id)}
            className="block text-start font-semibold after:absolute after:inset-0 after:z-[1] after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring"
          >
            <bdi lang={name.lang}>{name.text}</bdi>
          </button>
          <span id={description} className="block text-sm text-muted-foreground">
            {simple
              ? m.zones_create_simple_help({}, options)
              : choice.pages.map(({ route }) => pageLabel(route)).join(' · ')}
          </span>
        </span>
        <ChevronRight
          className={cn(
            'size-4 shrink-0 text-muted-foreground rtl:rotate-180',
            simple && '@min-[48rem]/create-zone:absolute @min-[48rem]/create-zone:end-6 @min-[48rem]/create-zone:top-7',
          )}
          aria-hidden
        />
      </div>
    );
  }

  async function send(input: T, activation: KeyboardActivation | null) {
    const admission = capture;
    if (!isCurrent(admission)) return;
    if (owner && (!admission || !hasValidOwnerCsrfToken(admission.csrfToken))) return;
    if (inFlight.current || (retained.current && retained.current !== input)) return;
    // The original command and credentials belong to this rendered admission.
    const original = retained.current ?? structuredClone(input);
    retained.current = original;
    inFlight.current = true;
    setBusy(true);
    setCommand(original);
    let saved: CommandOutcome;
    let received = true;
    try {
      saved = await onCreate(structuredClone(original), admission ?? undefined);
    } catch {
      saved = { kind: 'unavailable' };
      received = false;
    }
    const responseMatches =
      !owner ||
      !received ||
      (!!admission &&
        saved.ownerObservation?.reader === admission.observation.reader &&
        saved.ownerObservation?.admission === admission.observation.admission);
    if (!isCurrent(admission) || !responseMatches) {
      owner?.retire(admission ?? undefined);
      return;
    }
    setResult(saved);
    if (saved.kind !== 'unavailable' && saved.kind !== 'conflict' && saved.kind !== 'saved') {
      retained.current = null;
      setCommand(null);
    }
    setBusy(false);
    inFlight.current = false;
    if (saved.kind === 'saved') {
      if (isCurrent(admission)) {
        creationSucceeded.current = true;
        clearBlockedDeparture.current?.();
        if (!leftVisit.current) onNavigate(editorHref(locale, saved.zone.id, duplicate?.listCursor));
      }
    } else
      settlementFocus.focusResult(
        () => alert.current,
        activation,
        () => isCurrent(admission),
      );
  }

  function submit(event: FormEvent, activation: KeyboardActivation | null) {
    event.preventDefault();
    submitActivation.current = null;
    if (frozen || !canWrite || !isCurrent(capture)) return;
    if ((!duplicate && !selectedStarter) || !labels) {
      setResult({ kind: 'invalid' });
      settlementFocus.focusResult(
        () => choose.current,
        activation,
        () => isCurrent(capture),
      );
      return;
    }
    if (nameErrors.length) {
      setResult({ kind: 'invalid', fields: nameErrors });
      settlementFocus.focusResult(
        () => alert.current,
        activation,
        () => isCurrent(capture),
      );
      return;
    }
    void send(
      makeCommand({ primaryLanguage, labels: structuredClone(labels), key: crypto.randomUUID() }, starter),
      activation,
    );
  }

  if (!guest && owner && !owner.isCurrent(capture))
    return session === 'signed-out' ? (
      <ZoneFeedback failure={{ kind: 'signed-out' }} locale={locale} returnTo={signInReturnTo} />
    ) : (
      <p role="status">{m.zones_owner_loading({}, options)}</p>
    );
  const invalid = result?.kind === 'invalid';
  const hasAuthoredNames = Object.values(labels ?? {}).some((name) => name.length > 0);
  const hasEffectiveDraft = starter !== initial || primaryLanguage !== initialLanguage || hasAuthoredNames;
  const requestMayComplete = busy || inFlight.current || result?.kind === 'unavailable';
  const createdName = result?.kind === 'saved' ? pickZoneName(result.zone, locale) : null;
  const requestStarter =
    command && 'starter' in command ? starterChoices.find((choice) => choice.id === command.starter) : undefined;
  return (
    <article
      onClickCapture={(event) => {
        if (session === 'signed-in' && !isCurrent(capture)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      className="@container/create-zone mx-auto w-full max-w-4xl min-w-0 space-y-5 [overflow-wrap:anywhere] text-foreground"
    >
      <CreateNavigationGuard
        locale={locale}
        session={session}
        {...(owner ? { owner } : {})}
        capture={capture}
        needsDecision={() => !guest && !creationSucceeded.current && (hasEffectiveDraft || requestMayComplete)}
        requestMayComplete={requestMayComplete}
        onLeave={() => {
          leftVisit.current = true;
        }}
        clearBlockedDeparture={clearBlockedDeparture}
      />
      <header className="space-y-2">
        <MyZonesLink locale={locale} {...(duplicate ? { returnTo } : {})} />
        <PageHeading {...(duplicate ? { ref: heading, tabIndex: -1 } : {})}>
          {duplicate ? m.zones_duplicate_layout({}, options) : m.zones_owner_create({}, options)}
        </PageHeading>
        {duplicate ? (
          <p className="min-w-0 [overflow-wrap:anywhere]">
            <strong lang={duplicate.sourceName.lang} dir="auto">
              {duplicate.sourceName.text}
            </strong>
          </p>
        ) : null}
        {duplicate && <LayoutIdentity zone={duplicate.source} locale={locale} identify />}
        {duplicate ? (
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {m.zones_duplicate_intro({}, options)}
          </p>
        ) : null}
      </header>
      {result?.kind === 'saved' ? (
        <section role="status" className="min-w-0 space-y-3">
          <p>{m.zones_create_saved({}, options)}</p>
          <p className="min-w-0 [overflow-wrap:anywhere]">
            <strong lang={createdName?.lang ?? undefined}>
              {createdName?.text || m.zones_owner_unnamed({}, options)}
            </strong>
          </p>
          <div className="flex flex-wrap gap-2">
            <a
              className={cn(buttonVariants(), actionClassName)}
              href={editorHref(locale, result.zone.id, duplicate?.listCursor)}
            >
              {m.zones_owner_configure({}, options)}
            </a>
            <a
              className={cn(buttonVariants({ variant: 'outline' }), actionClassName)}
              href={zonePaths(locale, result.zone.id).reader}
            >
              {m.zones_owner_open({}, options)}
            </a>
          </div>
        </section>
      ) : session === 'unknown' ? (
        <p role="status">{m.zones_owner_loading({}, options)}</p>
      ) : !guest && session !== 'signed-in' ? (
        <ZoneFeedback
          failure={{ kind: session === 'signed-out' ? 'signed-out' : 'unavailable' }}
          locale={locale}
          returnTo={signInReturnTo}
        />
      ) : !guest && owner && !capture ? (
        <p role="status">{m.zones_owner_loading({}, options)}</p>
      ) : (
        <form
          className="min-w-0 space-y-6"
          noValidate
          onSubmit={(event) => submit(event, submitActivation.current)}
          onPointerDownCapture={() => {
            submitActivation.current = null;
          }}
          onKeyDownCapture={(event: ReactKeyboardEvent<HTMLFormElement>) => {
            submitActivation.current =
              event.key === 'Enter' && !(event.target instanceof HTMLTextAreaElement)
                ? settlementFocus.captureActivation(
                    undefined,
                    event.target instanceof HTMLElement ? event.target : null,
                  )
                : null;
          }}
          aria-busy={busy}
        >
          <div
            className={cn(
              'grid min-w-0 gap-4 border-t border-border py-5',
              (duplicate || selectedStarter) && 'border-b',
              duplicate
                ? 'max-w-2xl'
                : selectedStarter &&
                    '@min-[42rem]/create-zone:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] @min-[42rem]/create-zone:gap-8',
            )}
          >
            {!duplicate ? (
              <section className="min-w-0 space-y-3">
                <div className="flex items-start gap-2 text-sm leading-relaxed">
                  <LockKeyhole aria-hidden="true" className="mt-1 size-4 shrink-0" />
                  <p>{m.zones_create_visibility({}, options)}</p>
                </div>
                {!selectedStarter ? (
                  <section ref={gallery} aria-labelledby={starterId} className="space-y-4">
                    <h2 id={starterId} className="text-xl font-semibold">
                      {m.zones_create_choose({}, options)}
                    </h2>
                    {hasAuthoredNames && <p role="status">{m.rwzonestart_resume({}, options)}</p>}
                    <div className="grid items-start gap-5 @min-[48rem]/create-zone:grid-cols-[minmax(0,1fr)_minmax(0,2.6fr)] @min-[48rem]/create-zone:gap-8">
                      {starterChoices.filter((choice) => choice.id === 'simple').map(tile)}
                      <div className="min-w-0 space-y-1">
                        <h3 className="font-semibold">{m.zones_create_catalogues({}, options)}</h3>
                        <p className="text-sm text-muted-foreground">{m.zones_create_starter_help({}, options)}</p>
                        <div className="grid gap-x-6 @min-[36rem]/create-zone:grid-cols-2">
                          {starterChoices.filter((choice) => choice.id !== 'simple').map(tile)}
                        </div>
                      </div>
                    </div>
                  </section>
                ) : (
                  <Field>
                    <FieldLabel className="whitespace-normal" htmlFor={`${starterId}-zone-starter`}>
                      {m.zones_create_starter({}, options)}
                    </FieldLabel>
                    <SharedSelect.Select
                      value={starter}
                      disabled={frozen}
                      items={[
                        { value: null, label: m.zones_create_choose({}, options) },
                        ...starterChoices.map((choice) => ({
                          value: choice.id,
                          label: pickText(choice.labels, locale).text,
                        })),
                      ]}
                      onValueChange={changeStarter}
                    >
                      <SharedSelect.SelectTrigger
                        id={`${starterId}-zone-starter`}
                        ref={choose}
                        aria-describedby={`${starterId}-zone-starter-help`}
                        aria-required="true"
                        className="min-h-9 w-full scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] whitespace-normal data-[size=default]:h-auto [&_[data-slot=select-value]]:line-clamp-none"
                      >
                        <SharedSelect.SelectValue />
                      </SharedSelect.SelectTrigger>
                      <SharedSelect.SelectContent>
                        <SharedSelect.SelectGroup>
                          <SharedSelect.SelectItem value={null}>
                            {m.zones_create_choose({}, options)}
                          </SharedSelect.SelectItem>
                          {starterChoices.map((choice) => (
                            <SharedSelect.SelectItem
                              key={choice.id}
                              value={choice.id}
                              lang={pickText(choice.labels, locale).lang ?? undefined}
                              dir="auto"
                            >
                              {pickText(choice.labels, locale).text}
                            </SharedSelect.SelectItem>
                          ))}
                        </SharedSelect.SelectGroup>
                      </SharedSelect.SelectContent>
                    </SharedSelect.Select>
                  </Field>
                )}
              </section>
            ) : null}
            {selectedStarter ? (
              <section className="min-w-0 self-start space-y-3 @min-[42rem]/create-zone:col-start-2 @min-[42rem]/create-zone:row-span-2 @min-[42rem]/create-zone:row-start-1 @min-[42rem]/create-zone:border-s @min-[42rem]/create-zone:border-border @min-[42rem]/create-zone:ps-6">
                <div aria-live="polite" aria-atomic="true">
                  <h2 className="font-semibold">{m.rw_curation_starter_pages({}, options)}</h2>
                  <ul className="min-w-0 divide-y divide-border text-sm">
                    {selectedStarter.pages.map(({ route, listTitle }) => (
                      <li
                        key={route}
                        className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-0.5 py-2"
                      >
                        <span className="font-medium">{pageLabel(route)}</span>
                        {route && (
                          <code dir="ltr" className="justify-self-end select-text text-xs text-muted-foreground">
                            /{route}
                          </code>
                        )}
                        {selectedStarter.id !== 'book' && selectedStarter.id !== 'simple' && (
                          <span className="col-span-2 text-muted-foreground">
                            {listTitle ? pageText(listTitle, locale).text : m.zones_create_text_only({}, options)}
                          </span>
                        )}
                        {selectedStarter.id === 'book' && (
                          <span className="col-span-2 text-muted-foreground">
                            {route === 'works'
                              ? m.zones_create_book_works({}, options)
                              : route === 'editions'
                                ? m.zones_create_book_editions({}, options)
                                : m.zones_create_book_home({}, options)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
                <FieldDescription id={`${starterId}-zone-starter-help`} className="text-sm leading-relaxed">
                  {selectedStarter.id === 'simple'
                    ? m.zones_create_simple_help({}, options)
                    : m.zones_create_starter_help({}, options)}
                </FieldDescription>
              </section>
            ) : null}
            {labels && !guest ? (
              <section
                ref={namesSection}
                hidden={!duplicate && !selectedStarter}
                tabIndex={duplicate ? -1 : undefined}
                className={cn(
                  'min-w-0',
                  !duplicate &&
                    'border-t border-border pt-4 [&_input]:scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)]',
                )}
              >
                <ZoneNameFields
                  locale={locale}
                  labels={labels}
                  primaryLanguage={primaryLanguage}
                  disabled={frozen}
                  errors={invalid ? result.fields : undefined}
                  onChange={(names) => {
                    if (!isCurrent(capture)) return;
                    setLabels(names.labels);
                    setPrimaryLanguage(names.primaryLanguage);
                    setResult(null);
                  }}
                />
              </section>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-col gap-3 empty:hidden @min-[32rem]/create-zone:flex-row @min-[32rem]/create-zone:flex-wrap @min-[32rem]/create-zone:items-start @min-[32rem]/create-zone:justify-end">
            {result ? (
              <section
                ref={alert}
                tabIndex={-1}
                className="min-w-0 flex-1 space-y-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {command && requestStarter ? (
                  <p className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="text-muted-foreground">{m.zones_create_starter({}, options)}:</span>{' '}
                    <strong lang={pickText(requestStarter.labels, locale).lang ?? undefined}>
                      {pickText(requestStarter.labels, locale).text}
                    </strong>
                  </p>
                ) : null}
                <ZoneFeedback
                  failure={result}
                  locale={locale}
                  {...(duplicate ? { returnTo } : {})}
                  retryPending={busy}
                  onRetry={
                    result.kind === 'unavailable' && command && !busy
                      ? (event) => {
                          const activation = settlementFocus.captureActivation(event, event.currentTarget);
                          if (retained.current === command) void send(command, activation);
                        }
                      : undefined
                  }
                />
                {result.kind === 'unavailable' ? <p>{m.zones_create_uncertain({}, options)}</p> : null}
                {result.kind === 'conflict' && !sourceNeedsReview ? (
                  <Button
                    type="button"
                    variant="outline"
                    className={actionClassName}
                    onClick={(event) => {
                      if (!isCurrent(capture)) return;
                      // Explicit review returns to the retained draft, including from the bottom of a phone page.
                      const activation = settlementFocus.captureActivation(
                        duplicate ? event : undefined,
                        event.currentTarget,
                      );
                      retained.current = null;
                      setCommand(null);
                      setResult(null);
                      settlementFocus.focusResult(
                        () => (duplicate ? namesSection.current : choose.current),
                        activation,
                        () => isCurrent(capture),
                      );
                    }}
                  >
                    {m.zones_create_review({}, options)}
                  </Button>
                ) : null}
              </section>
            ) : null}
            {selectedStarter && needsName && labels && Object.keys(labels).length > 0 && !frozen ? (
              <Button
                type="button"
                variant="outline"
                className={actionClassName}
                onClick={(event) => {
                  if (!isCurrent(capture)) return;
                  const activation = settlementFocus.captureActivation(undefined, event.currentTarget);
                  setResult({ kind: 'invalid', fields: nameErrors });
                  settlementFocus.focusResult(
                    () => namesSection.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]') ?? null,
                    activation,
                    () => isCurrent(capture),
                  );
                }}
              >
                {m.rwzonestart_review({}, options)}
              </Button>
            ) : null}
            {guest && selectedStarter ? (
              <a
                className={cn(buttonVariants({ size: 'lg' }), 'ui-control-lg min-w-0 text-start')}
                href={websiteSignInHref(signInReturnTo + '?starter=' + encodeURIComponent(selectedStarter.id))}
              >
                {m.zones_create_submit({}, options)}
              </a>
            ) : duplicate || selectedStarter ? (
              <Button
                className="ui-control-lg min-w-0 text-start"
                size="lg"
                type="submit"
                variant={needsName ? 'secondary' : 'default'}
                disabled={frozen || !canWrite || needsName}
                onClick={(event) => {
                  submitActivation.current = settlementFocus.captureActivation(event, event.currentTarget);
                }}
              >
                {busy ? m.zones_owner_working({}, options) : m.zones_create_submit({}, options)}
              </Button>
            ) : null}
          </div>
        </form>
      )}
    </article>
  );
}
