import { ExternalLink } from 'lucide-react';
import { CreatedSubjectIdentity, CreateSubjectActions } from './create-subject-layout';
import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { pickText } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { metaText } from '@rezics/ui/meta-line';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import type { EntityPickerSearch, EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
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
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { cn } from '@rezics/ui/utils';
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import { CorrectionSubject } from './correction-subject';
import { CorrectionIdentityDetails } from './correction-identity-details';
import { relatedReadable, relatedTarget, selectedStatements } from './release-fidelity/model';
import { PageHeading } from '../../shell/page-heading';
import { discoverySearchHref } from '../../search/search-params';
import { subjectHref } from '../../subject/subject-href';
import type { CreateFailure, CreateResult, TermDraft } from './create-subject';
import { isAllowedCreateAuthority, observedCreateAuthority, type CreateAuthority } from './identity-intake';
import { CreateAuthorityStatus } from './identity-intake-view';
import {
  publicationDraft,
  publicationWorkStatement,
  type PublicationCommand,
  type PublicationItem,
  type PublicationProfile,
  type PublicationRead,
  type PublicationTransport,
} from './publication-editor';
import { PublicationFacts } from './publication-editor-facts';
import {
  publicationCorrections,
  publicationCurrentHolders,
  type PublicationCorrection,
  type PublicationFactRow,
  type PublicationTerm,
} from './publication-editor-guidance';
import { usePublicationEditorNavigation } from './publication-editor-navigation';
import { PublicationReview } from './publication-editor-review';
import { PublicationBookPicker } from './publication-isbn-work-picker';
import { PublicationTerms } from './publication-editor-terms';
import { emptyCreationStatement, type StatementInput } from './statement-editor';
import { publicationEditorHref } from './publication-editor-address';
import type { StatementFieldsRead } from './statement-editor-view';

const actionClassName = 'ui-control text-center';
const recoveryFocusClassName = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const selectClassName =
  'w-full min-w-0 max-w-full whitespace-normal data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:min-w-0';
const labelClassName = 'min-w-0 max-w-full flex-wrap [overflow-wrap:anywhere]';
const linkClassName = 'inline-flex max-w-full items-center underline underline-offset-4 [overflow-wrap:anywhere]';
const actionLinkClassName = cn(buttonVariants(), actionClassName);
const outlineLinkClassName = cn(buttonVariants({ variant: 'outline' }), actionClassName);

/** Recheck credits on the chosen public Work. A suggestion may no longer be visible or current. */
function parentDetail(read: Extract<PublicationRead, { ok: true }>, locale: string, title: string) {
  const { subject, related } = read.public;
  const property = 'schema:author';
  const authors = selectedStatements(subject.statements[property]).flatMap((statement) => {
    if (statement.property.id !== property || statement.property.data_type !== 'wikibase-item') return [];
    const id = relatedTarget(statement);
    if (!id || relatedReadable(related, id) !== 'readable') return [];
    const label = pickText(related[id]?.labels ?? {}, locale).text.trim();
    return label ? [label] : [];
  });
  if (authors.length)
    return metaText([pickText(read.release.properties[property]?.labels ?? {}, locale).text, ...authors]);
  const description = pickText(subject.descriptions ?? {}, locale).text.trim();
  return description !== title ? description : '';
}

/** Ordinary initial facts for one independently identified publication, anchored to an existing work. */
export const PublicationEditor = catalogueEditor(PublicationEditorLive);

function PublicationEditorLive({
  work,
  initialIsbn,
  locale,
  session,
  transport,
  search,
  searchBooks,
  onNavigate,
}: {
  work: string;
  initialIsbn?: string | undefined;
  locale: string;
  session: 'unknown' | 'signed-in' | 'signed-out' | 'unavailable';
  transport: PublicationTransport;
  search: EntityPickerSearch;
  searchBooks?: EntityPickerSearch;
  onNavigate: (href: string) => void;
}) {
  const id = useId();
  const lifetime = useEditorLifetime();
  const client = useQueryClient();
  const localDraft = useRef(false);
  const navigation = usePublicationEditorNavigation(() => localDraft.current);
  const stay = useRef<HTMLButtonElement>(null);
  const o = { locale: locale as never };
  const viewer = useRef({ work, locale, session });
  viewer.current = { work, locale, session };
  const query = useQuery({
    queryKey: [...['publication-editor', work, locale], lifetime.generation],
    queryFn: () => transport.load(),
    retry: false,
  });
  const eligibilityKey = ['publication-editor', 'eligibility', locale, String(lifetime.generation), session];
  const eligibilityQuery = useQuery({
    queryKey: eligibilityKey,
    queryFn: async () => {
      if (session === 'signed-out') return { state: 'guest' } satisfies CreateAuthority;
      if (!transport.eligibility) return { state: 'unknown', reason: 'unavailable' } satisfies CreateAuthority;
      return observedCreateAuthority(await transport.eligibility());
    },
    enabled: !!transport.eligibility && session !== 'unknown' && session !== 'unavailable',
    retry: false,
    staleTime: 0,
  });
  const observedAuthority: CreateAuthority | null = !transport.eligibility
    ? null
    : session === 'signed-out'
      ? { state: 'guest' }
      : session === 'unknown' || session === 'unavailable'
        ? null
        : eligibilityQuery.data
          ? observedCreateAuthority(eligibilityQuery.data)
          : eligibilityQuery.isError
            ? { state: 'unknown', reason: 'unavailable' }
            : null;
  async function refreshCreateEligibility(): Promise<CreateAuthority> {
    if (!transport.eligibility) return { state: 'unknown', reason: 'unavailable' };
    if (session === 'signed-out') return { state: 'guest' };
    const started = viewer.current;
    try {
      const next = observedCreateAuthority(
        await client.fetchQuery({
          queryKey: eligibilityKey,
          queryFn: () => transport.eligibility!(),
          staleTime: 0,
          retry: false,
        }),
      );
      if (
        !lifetime.active() ||
        viewer.current.session !== started.session ||
        viewer.current.locale !== started.locale ||
        viewer.current.work !== started.work
      )
        return { state: 'unknown', reason: 'unavailable' };
      return next;
    } catch {
      const next: CreateAuthority = { state: 'unknown', reason: 'unavailable' };
      if (
        lifetime.active() &&
        viewer.current.session === started.session &&
        viewer.current.locale === started.locale &&
        viewer.current.work === started.work
      )
        client.setQueryData(eligibilityKey, next);
      return next;
    }
  }
  const recoveryScope = JSON.stringify([work, locale, session, lifetime.generation]);
  const recoveryFocus = useRef<
    | {
        scope: string;
        generation: number;
        opener: HTMLButtonElement;
        result?: Awaited<ReturnType<typeof query.refetch>>;
        cancel: () => void;
      }
    | undefined
  >(undefined);
  const [completedRecovery, setCompletedRecovery] = useState(0);
  useLayoutEffect(() => () => recoveryFocus.current?.cancel(), []);
  const [draftProfile, setDraftProfile] = useState<PublicationProfile>();
  const [draftNames, setDraftNames] = useState<Record<string, string>>({});
  const privateDefinitions = useRef<Pick<Extract<PublicationRead, { ok: true }>, 'release' | 'profiles'> | undefined>(
    undefined,
  );
  const [reviewDefinitions, setReviewDefinitions] = useState(false);
  const [refreshRequired, setRefreshRequired] = useState(false);
  const refreshRequiredRef = useRef(false);
  const readingGeneration = useRef(0);
  const renderedReadingGeneration = readingGeneration.current;
  const matchingRead = query.data?.ok && query.data.public.subject.id === work ? query.data : undefined;
  const read = matchingRead && !refreshRequired && !refreshRequiredRef.current ? matchingRead : undefined;
  const currentProfile = read?.profiles.find(
    (entry) =>
      (!draftProfile || entry.id === draftProfile.id) &&
      (!initialIsbn || (entry.id === 'bf:Instance' && entry.fields.includes('schema:isbn'))),
  );
  const profile = currentProfile ?? draftProfile;
  const displayRelease =
    (reviewDefinitions || refreshRequired) && privateDefinitions.current?.release
      ? privateDefinitions.current.release
      : (read?.release ?? privateDefinitions.current?.release);
  const [relationChoice, setRelation] = useState('');
  const relation = relationChoice || profile?.relations[0] || '';
  const nextTermId = useRef(1);
  const [terms, setTerms] = useState<PublicationTerm[]>([
    { id: 0, language: locale, label: '', description: '', aliases: '' },
  ]);
  const [workLink, setWorkLink] = useState<StatementInput>();
  const [facts, setFacts] = useState<PublicationFactRow[]>([]);
  const [isbnSeeded, setIsbnSeeded] = useState(false);
  const [picked, setPicked] = useState<Record<string, EntityPickerSubject>>({});
  const [field, setField] = useState('');
  const [independent, setIndependent] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [reviewed, setReviewed] = useState<PublicationItem>();
  const [failure, setFailure] = useState<CreateFailure>();
  const [corrections, setCorrections] = useState<PublicationCorrection[]>([]);
  const [created, setCreated] = useState<Extract<CreateResult, { ok: true }>>();
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const command = useRef<PublicationCommand | null>(null);
  const uncertain = failure?.reason === 'unavailable' && command.current !== null;
  const locked = checking || busy || uncertain || (failure?.reason === 'conflict' && !reviewDefinitions);
  const disabled = locked || session !== 'signed-in' || !read || refreshRequiredRef.current;
  const eligibilityBlocksNewCreate =
    checking || (!!transport.eligibility && !command.current && !isAllowedCreateAuthority(observedAuthority));
  const admission = useRef({ disabled, created, field });
  admission.current = { disabled, created, field };
  const editable = () =>
    lifetime.active() &&
    renderedReadingGeneration === readingGeneration.current &&
    !refreshRequiredRef.current &&
    !running.current &&
    !admission.current.disabled &&
    !admission.current.created;
  if (read && relation && !workLink) setWorkLink(publicationWorkStatement(relation, work, read.release));
  if (read && currentProfile && initialIsbn && !isbnSeeded) {
    setIsbnSeeded(true);
    setFacts([
      {
        key: 'isbn-handoff',
        statement: {
          ...emptyCreationStatement('schema:isbn', read.release),
          value: { type: 'value', content: initialIsbn },
        },
      },
    ]);
  }
  const editorHref = publicationEditorHref({ locale, work, isbn: initialIsbn });
  const chooseBookHref = initialIsbn ? publicationEditorHref({ locale, isbn: initialIsbn }) : undefined;
  const name = (property: string) =>
    pickText(displayRelease?.properties[property]?.labels ?? {}, locale).text || draftNames[property] || '';
  const title = read ? pickText(read.public.subject.labels, locale).text : '';
  const directBook = !initialIsbn && currentProfile?.id === 'bf:Instance';
  const changeWorkId = `${id}-change-work`;
  const detail = read && (directBook || initialIsbn) ? parentDetail(read, locale, title) : '';
  const workDetail = detail || (directBook ? shortenIdentifier(work) : '');
  const back = read ? subjectHref({ id: work, label: title }, locale).href : `/${locale}/search`;
  const searchLabel = terms.map((term) => term.label.trim()).find(Boolean) || title;
  const currentWorkLink =
    workLink &&
    ({
      ...workLink,
      property: { id: relation },
      value: { type: 'value' as const, content: work },
      rank: 'normal' as const,
    } satisfies StatementInput);
  const reviewErrors =
    reviewDefinitions && read && profile && currentWorkLink
      ? publicationDraft(
          read,
          profile.id,
          relation,
          terms,
          currentWorkLink,
          facts.map((row) => row.statement),
          independent,
        ).errors
      : [];
  const unsupportedRelation = reviewDefinitions && !currentProfile?.relations.includes(relation);
  const unsupportedFact = (property: string) => reviewDefinitions && !currentProfile?.fields.includes(property);
  const correctionsRequired =
    !currentProfile ||
    unsupportedRelation ||
    facts.some((row) => unsupportedFact(row.statement.property.id)) ||
    reviewErrors.length > 0;
  const holders = publicationCurrentHolders(terms, facts);
  const errorRows = corrections.map((error) =>
    error.target && holders.has(error.holder) ? error : { ...error, target: undefined },
  );
  const hasControlError = (target: string) => errorRows.some((error) => error.target === target);
  const pendingHolderFocus = useRef<string | undefined>(undefined);
  const controlErrorId = (target: string) => errorRows.find((error) => error.target === target)?.id;
  const reviewContext: StatementFieldsRead | undefined = displayRelease
    ? {
        release: displayRelease,
        source: null,
        public: {
          related: {
            ...Object.fromEntries(
              Object.values(picked)
                .filter((item) => item.id !== work)
                .map((item) => [item.id, { labels: { [locale]: item.title }, type: item.types[0] ?? '' }]),
            ),
            ...(read ? { [work]: { labels: read.public.subject.labels, type: read.public.subject.type } } : {}),
          },
          subject: { type: profile?.id ?? '' },
        },
      }
    : undefined;

  useLayoutEffect(() => {
    const intent = recoveryFocus.current;
    if (!intent) return;
    if (intent.scope !== recoveryScope || intent.generation !== readingGeneration.current || !lifetime.active())
      return intent.cancel();
    const result = intent.result;
    if (
      completedRecovery !== intent.generation ||
      query.isFetching ||
      !result ||
      result.data !== query.data ||
      result.error !== query.error ||
      result.dataUpdatedAt !== query.dataUpdatedAt ||
      result.errorUpdatedAt !== query.errorUpdatedAt
    )
      return;
    const document = intent.opener.ownerDocument;
    const active = document.activeElement;
    intent.cancel();
    if (active === intent.opener && intent.opener.isConnected && !intent.opener.disabled) return;
    if (active && active !== document.body) return;
    const recovered = !query.isError && !!read;
    const target = recovered
      ? !currentProfile
        ? `${id}-unsupported-profile`
        : reviewDefinitions
          ? `${id}-review-heading`
          : reviewing
            ? `${id}-whole-review`
            : `${id}-profile-heading`
      : `${id}-load-error`;
    document.getElementById(target)?.focus();
  });
  useLayoutEffect(() => {
    const target = pendingHolderFocus.current;
    if (!target || (reviewing && target !== `${id}-whole-review`)) return;
    pendingHolderFocus.current = undefined;
    const control = document.getElementById(target);
    if (target === changeWorkId) control?.closest('details')?.setAttribute('open', '');
    control?.focus();
  });

  function keepPrivateDraft() {
    if (!read) return;
    privateDefinitions.current = { release: read.release, profiles: read.profiles };
    if (profile) setDraftProfile(profile);
    const properties = [relation, ...facts.map((row) => row.statement.property.id), field, 'schema:url'].filter(
      Boolean,
    );
    setDraftNames((names) => ({
      ...names,
      ...Object.fromEntries(
        properties.map((property) => [
          property,
          pickText(read.release.properties[property]?.labels ?? {}, locale).text || names[property] || property,
        ]),
      ),
    }));
  }

  async function refreshDefinitions(event?: MouseEvent<HTMLButtonElement>) {
    if (!lifetime.active()) return;
    if (event && (renderedReadingGeneration !== readingGeneration.current || query.isFetching)) return;
    recoveryFocus.current?.cancel();
    keepPrivateDraft();
    const generation = ++readingGeneration.current;
    const opener = event?.currentTarget;
    if (event?.detail === 0 && opener && opener.ownerDocument.activeElement === opener) {
      const document = opener.ownerDocument;
      const cancel = () => {
        document.removeEventListener('focusin', moved, true);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('keydown', tabbed, true);
        if (recoveryFocus.current?.cancel === cancel) recoveryFocus.current = undefined;
      };
      const moved = (event: FocusEvent) => {
        if (event.target !== opener) cancel();
      };
      const tabbed = (event: KeyboardEvent) => {
        if (event.key === 'Tab') cancel();
      };
      recoveryFocus.current = { scope: recoveryScope, generation, opener, cancel };
      document.addEventListener('focusin', moved, true);
      document.addEventListener('pointerdown', cancel, true);
      document.addEventListener('keydown', tabbed, true);
    }
    const intent = recoveryFocus.current;
    refreshRequiredRef.current = true;
    setRefreshRequired(true);
    const refreshed = await query.refetch();
    if (!lifetime.active() || generation !== readingGeneration.current) return;
    if (intent && recoveryFocus.current === intent) {
      intent.result = refreshed;
      setCompletedRecovery(generation);
    }
    if (!refreshed.isError && refreshed.data?.ok && refreshed.data.public.subject.id === work) {
      refreshRequiredRef.current = false;
      setRefreshRequired(false);
    }
  }

  function reject(errors: NonNullable<CreateFailure['errors']>, extra?: CreateFailure) {
    setCorrections(
      publicationCorrections(
        errors,
        terms,
        currentWorkLink,
        facts,
        relation,
        (read ?? privateDefinitions.current)?.release ?? displayRelease!,
        locale,
        id,
      ),
    );
    setFailure(extra ?? { ok: false, reason: 'invalid', errors });
  }

  function edit(change: () => void, current: () => boolean = () => true) {
    if (!editable() || !current()) return;
    change();
    localDraft.current = true;
    command.current = null;
    setReviewing(false);
    setReviewed(undefined);
    setFailure(undefined);
    setCorrections([]);
  }

  async function submit(event: FormEvent) {
    if (!lifetime.active()) return;
    event.preventDefault();
    if (renderedReadingGeneration !== readingGeneration.current || refreshRequiredRef.current) return;
    if (
      running.current ||
      created ||
      !read ||
      !profile ||
      !currentWorkLink ||
      session !== 'signed-in' ||
      failure?.reason === 'conflict' ||
      reviewDefinitions ||
      refreshRequired ||
      eligibilityBlocksNewCreate
    )
      return;
    const started = viewer.current;
    if (!command.current) {
      if (!reviewing) {
        const draft = publicationDraft(
          read,
          profile.id,
          relation,
          terms,
          currentWorkLink,
          facts.map((row) => row.statement),
          independent,
        );
        if (draft.errors.length) {
          reject(draft.errors);
          return;
        }
        pendingHolderFocus.current = `${id}-whole-review`;
        setReviewed(draft.item);
        setReviewing(true);
        return;
      }
      if (!reviewed) return;
      if (transport.eligibility) {
        // A second confirmation or an edit must not race the last authority read.
        running.current = true;
        setChecking(true);
        const current = await refreshCreateEligibility();
        running.current = false;
        setChecking(false);
        if (
          !lifetime.active() ||
          viewer.current.session !== started.session ||
          viewer.current.locale !== started.locale ||
          viewer.current.work !== started.work ||
          renderedReadingGeneration !== readingGeneration.current ||
          refreshRequiredRef.current
        )
          return;
        if (!isAllowedCreateAuthority(current)) return;
      }
      command.current = { work, relation, item: structuredClone(reviewed), key: crypto.randomUUID() };
      setDraftProfile(profile);
      setDraftNames(
        Object.fromEntries(
          [relation, ...facts.map((row) => row.statement.property.id), 'schema:url'].map((property) => [
            property,
            name(property),
          ]),
        ),
      );
      setRelation(relation);
    }
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const result = await transport.submit(command.current);
      if (
        !lifetime.active() ||
        renderedReadingGeneration !== readingGeneration.current ||
        viewer.current.session !== started.session ||
        viewer.current.locale !== started.locale ||
        viewer.current.work !== started.work
      )
        return;
      if (result.ok) {
        admission.current.created = result;
        localDraft.current = false;
        setCreated(result);
        if (result.reader.state === 'ready') onNavigate(result.reader.href);
      } else {
        if (result.reason === 'unavailable' || result.reason === 'conflict') admission.current.disabled = true;
        setReviewing(false);
        if (result.errors) reject(result.errors, result);
        else setFailure(result);
        if (result.refreshDefinitions && result.reason !== 'unavailable') {
          setReviewDefinitions(true);
          await refreshDefinitions();
        }
        if (!lifetime.active()) return;
      }
    } catch {
      if (!lifetime.active()) return;
      admission.current.disabled = true;
      setReviewing(false);
      setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }

  async function openCreated() {
    if (!lifetime.active()) return;
    if (!created || running.current) return;
    const started = viewer.current;
    const acknowledged = created;
    running.current = true;
    setBusy(true);
    try {
      const reader = await transport.read(acknowledged.id);
      if (
        !lifetime.active() ||
        viewer.current.session !== started.session ||
        viewer.current.locale !== started.locale ||
        viewer.current.work !== started.work
      )
        return;
      setCreated({ ...acknowledged, reader });
      if (reader.state === 'ready') onNavigate(reader.href);
    } catch {
      if (
        !lifetime.active() ||
        viewer.current.session !== started.session ||
        viewer.current.locale !== started.locale ||
        viewer.current.work !== started.work
      )
        return;
      setCreated({ ...acknowledged, reader: { state: 'unavailable' } });
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      setBusy(false);
    }
  }

  function focusHolder(target: string) {
    if (!editable()) return;
    pendingHolderFocus.current = target;
    edit(() => {});
  }

  return (
    <article className="mx-auto w-full min-w-0 max-w-3xl space-y-6 px-1 text-foreground [overflow-wrap:anywhere] [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring">
      <AlertDialog
        open={navigation.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open) navigation.reset?.();
        }}
      >
        <AlertDialogContent initialFocus={stay} finalFocus={() => (lifetime.active() ? undefined : false)}>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.thread_authoring_leave_title({}, o)}</AlertDialogTitle>
            <AlertDialogDescription>
              {busy || uncertain ? m.thread_authoring_leave_pending({}, o) : m.thread_authoring_leave_unsaved({}, o)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="ui-control" ref={stay}>
              {m.thread_authoring_stay({}, o)}
            </AlertDialogCancel>
            <AlertDialogAction className="ui-control" variant="destructive" onClick={() => navigation.proceed?.()}>
              {m.thread_authoring_leave({}, o)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <header className="space-y-3">
        <PageHeading>{m.publication_add({}, o)}</PageHeading>
        {read && !created && (
          <CorrectionSubject
            heading="h2"
            identity={{
              id: work,
              typeId: read.public.subject.type,
              label: title || m.subject_value_unlabelled({}, o),
              lang: pickText(read.public.subject.labels, locale).lang ?? undefined,
              summary: read.public.summary,
              href: back,
              type: m.publication_work({}, o),
            }}
            actions={<CorrectionIdentityDetails subject={read.public.subject} locale={locale} />}
          >
            {workDetail && <bdi className="line-clamp-2 min-w-0">{workDetail}</bdi>}
            {(directBook || chooseBookHref) && !detail && (
              <a href={back} target="_blank" rel="noreferrer" className={cn(linkClassName, 'min-h-11 gap-1')}>
                {m.library_entry_reading_open_work({}, o)}
                <ExternalLink aria-hidden className="size-3.5 shrink-0" />
              </a>
            )}
            {chooseBookHref && !reviewing && (
              <div className="flex flex-wrap items-center gap-x-3 text-sm">
                {facts.some(
                  ({ key, statement }) =>
                    key === 'isbn-handoff' &&
                    statement.value.type === 'value' &&
                    statement.value.content === initialIsbn,
                ) && <bdi dir="ltr">ISBN {initialIsbn}</bdi>}
                <a href={chooseBookHref} className={outlineLinkClassName}>
                  {m.publication_change_work({}, o)}
                </a>
              </div>
            )}
          </CorrectionSubject>
        )}
      </header>
      {created ? (
        <ContentItemFrame
          as="div"
          role="region"
          aria-labelledby={`${id}-result`}
          className="flex min-w-0 flex-col items-start gap-4 p-4 sm:p-6"
        >
          <ContentItemHeading id={`${id}-result`} className="text-xl font-semibold">
            <span role="status">{m.catalogue_create_created({}, o)}</span>
          </ContentItemHeading>
          <CreatedSubjectIdentity id={created.id} item={command.current?.item} locale={locale} />
          {created.reader.state === 'ready' ? (
            <a href={created.reader.href} className={actionLinkClassName}>
              {m.catalogue_create_open({}, o)}
            </a>
          ) : (
            <>
              <p>
                {created.reader.state === 'concealed'
                  ? m.catalogue_create_concealed({}, o)
                  : m.catalogue_create_reader_unavailable({}, o)}
              </p>
              <Button className={actionClassName} variant="outline" disabled={busy} onClick={() => void openCreated()}>
                {m.catalogue_retry_loading_result({}, o)}
              </Button>
            </>
          )}
          <a href={back} className={outlineLinkClassName}>
            {m.publication_back({}, o)}
          </a>
        </ContentItemFrame>
      ) : (
        <>
          {transport.eligibility && session !== 'unknown' && session !== 'unavailable' ? (
            <CreateAuthorityStatus
              locale={locale}
              authority={observedAuthority}
              href={editorHref}
              {...(eligibilityQuery.isPending || eligibilityQuery.isFetching ? { pending: true } : {})}
              onRetry={() => {
                void refreshCreateEligibility();
              }}
            />
          ) : null}
          {query.isPending && (
            <ContentItemFrame as="div" role="status" className="p-4">
              {m.catalogue_create_loading({}, o)}
            </ContentItemFrame>
          )}
          {(query.isError ||
            query.data?.ok === false ||
            (query.data?.ok && !matchingRead) ||
            (refreshRequired && !query.isFetching)) && (
            <ContentItemFrame
              as="div"
              role="alert"
              aria-labelledby={`${id}-load-error`}
              className="min-w-0 space-y-3 p-4"
            >
              <ContentItemHeading
                tabIndex={-1}
                id={`${id}-load-error`}
                className={cn('text-lg font-semibold', recoveryFocusClassName)}
              >
                {query.data?.ok === false && query.data.reason === 'concealed'
                  ? m.catalogue_create_concealed({}, o)
                  : query.data?.ok === false && query.data.reason === 'invalid'
                    ? m.publication_missing_work({}, o)
                    : m.catalogue_create_unavailable({}, o)}
              </ContentItemHeading>
              {chooseBookHref && query.data?.ok === false && query.data.reason === 'concealed' && !refreshRequired ? (
                <a href={chooseBookHref} className={outlineLinkClassName}>
                  {m.publication_choose_book({}, o)}
                </a>
              ) : query.data?.ok === false && query.data.reason === 'invalid' && !refreshRequired ? (
                <a href={`/${locale}/search`} className={outlineLinkClassName}>
                  {m.catalogue_create_search({}, o)}
                </a>
              ) : (
                <Button
                  className={actionClassName}
                  variant="outline"
                  disabled={busy || query.isFetching}
                  onClick={(event) => void refreshDefinitions(event)}
                >
                  {reviewDefinitions ? m.publication_refresh({}, o) : m.catalogue_create_retry({}, o)}
                </Button>
              )}
            </ContentItemFrame>
          )}
          {refreshRequired && query.isFetching && (
            <ContentItemFrame as="div" role="status" className="p-4">
              {m.catalogue_create_loading({}, o)}
            </ContentItemFrame>
          )}
          {read && (
            <>
              {currentProfile && !reviewing && (
                <div className="flex flex-wrap items-center gap-x-5 border-b border-border pb-2 text-sm">
                  {directBook && searchBooks && !locked && (
                    <NativeDisclosure className="min-w-0 open:w-full" label={m.publication_change_work({}, o)}>
                      <PublicationBookPicker
                        inputId={changeWorkId}
                        work={work}
                        locale={locale}
                        search={searchBooks}
                        onNavigate={onNavigate}
                      />
                    </NativeDisclosure>
                  )}
                  <a
                    href={discoverySearchHref(locale, {
                      query: searchLabel,
                      type: currentProfile.id,
                      facets: {},
                      cursor: undefined,
                      sort: undefined,
                    })}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(linkClassName, 'min-h-11 gap-1 font-medium')}
                  >
                    {m.publication_search({}, o)}
                    <ExternalLink aria-hidden className="size-3.5 shrink-0" />
                  </a>
                  <NativeDisclosure className="open:w-full" label={m.rw_works_scope({}, o)}>
                    <p>{m.publication_duplicate({}, o)}</p>
                    <p className="max-w-prose text-muted-foreground">{m.publication_intro({}, o)}</p>
                  </NativeDisclosure>
                </div>
              )}
              {!profile && (
                <ContentItemFrame
                  id={`${id}-unsupported-profile`}
                  tabIndex={-1}
                  as="div"
                  role="status"
                  className={cn('space-y-3 p-4', recoveryFocusClassName)}
                >
                  <p>{m.publication_empty({}, o)}</p>
                </ContentItemFrame>
              )}
            </>
          )}
          {profile && (read || (refreshRequired && privateDefinitions.current)) && (
            <form
              onSubmit={(event) => void submit(event)}
              noValidate
              className="space-y-7 [&_[id]]:scroll-mt-[calc(var(--shell-header-height,4rem)+3rem)]"
              aria-busy={busy || checking}
            >
              {reviewDefinitions && (
                <ContentItemFrame as="div" role="status" className="min-w-0 space-y-3 p-4">
                  <ContentItemHeading id={`${id}-review-heading`} tabIndex={-1} className={recoveryFocusClassName}>
                    {m.publication_definitions_review({}, o)}
                  </ContentItemHeading>
                  {!currentProfile && (
                    <div id={`${id}-unsupported-profile`} tabIndex={-1} className={recoveryFocusClassName}>
                      {m.publication_empty({}, o)}
                    </div>
                  )}
                  {reviewErrors.length > 0 && (
                    <ul className="list-inside list-disc">
                      {[...new Set(reviewErrors.map((error) => error.pointer))].map((pointer) => (
                        <li key={pointer}>
                          {pointer}: {m.catalogue_create_invalid_field({}, o)}
                        </li>
                      ))}
                    </ul>
                  )}
                  {!refreshRequired && (
                    <Button
                      className={actionClassName}
                      type="button"
                      variant="outline"
                      disabled={busy || query.isFetching}
                      onClick={(event) => void refreshDefinitions(event)}
                    >
                      {m.publication_refresh({}, o)}
                    </Button>
                  )}
                  <Button
                    className={actionClassName}
                    type="button"
                    disabled={busy || query.isFetching || refreshRequired || correctionsRequired}
                    onClick={() => edit(() => setReviewDefinitions(false))}
                  >
                    {m.catalogue_create_review_new({}, o)}
                  </Button>
                </ContentItemFrame>
              )}
              {session === 'unknown' && (
                <ContentItemFrame as="div" role="status" className="p-4">
                  {m.catalogue_create_loading({}, o)}
                </ContentItemFrame>
              )}
              {session === 'unavailable' && (
                <ContentItemFrame as="div" role="alert" className="p-4">
                  {m.catalogue_create_unavailable({}, o)}
                </ContentItemFrame>
              )}
              {session === 'signed-out' && !transport.eligibility && (
                <p>
                  {m.catalogue_create_signed_out({}, o)}{' '}
                  <a className={linkClassName} href={`/auth/sign-in?return_to=${encodeURIComponent(editorHref)}`}>
                    {m.account_sign_in({}, o)}
                  </a>
                </p>
              )}
              {reviewing && reviewed && profile && reviewContext ? (
                <PublicationReview
                  id={id}
                  item={reviewed}
                  profile={profile}
                  relation={relation}
                  workDetail={workDetail}
                  changeWorkId={directBook && searchBooks ? changeWorkId : undefined}
                  terms={terms}
                  facts={facts}
                  read={reviewContext}
                  locale={locale}
                  onEdit={focusHolder}
                  disabled={locked}
                />
              ) : (
                <>
                  <ContentItemFrame as="div" className="min-w-0 bg-transparent">
                    <FieldSet
                      disabled={disabled}
                      aria-describedby={profile.description ? `${id}-profile-description` : undefined}
                      className="min-w-0 gap-4"
                    >
                      <FieldLegend lang={profile.labelLang ?? undefined} className="max-w-full">
                        <ContentItemHeading
                          id={`${id}-profile-heading`}
                          tabIndex={-1}
                          className={cn('text-xl font-semibold [overflow-wrap:anywhere]', recoveryFocusClassName)}
                        >
                          {profile.label}
                        </ContentItemHeading>
                      </FieldLegend>
                      {profile.description && (
                        <FieldDescription
                          id={`${id}-profile-description`}
                          lang={profile.descriptionLang ?? undefined}
                          className="min-w-0 text-start [overflow-wrap:anywhere]"
                        >
                          {profile.description}
                          {profile.descriptionLang && profile.descriptionLang !== locale && (
                            <span lang={locale} className="ms-2">
                              {m.guide_fallback({ language: profile.descriptionLang }, o)}
                            </span>
                          )}
                        </FieldDescription>
                      )}
                      <Field orientation="horizontal" data-invalid={hasControlError(`${id}-independent`) || undefined}>
                        <Checkbox
                          nativeButton
                          render={<button type="button" />}
                          id={`${id}-independent`}
                          aria-describedby={controlErrorId(`${id}-independent`)}
                          checked={independent}
                          aria-invalid={hasControlError(`${id}-independent`) || undefined}
                          onCheckedChange={(value) => edit(() => setIndependent(value))}
                        />
                        <FieldLabel className={`${labelClassName} min-h-11 items-center`} htmlFor={`${id}-independent`}>
                          {m.publication_independent({}, o)}
                        </FieldLabel>
                      </Field>
                      <PublicationTerms
                        id={id}
                        terms={terms}
                        locale={locale}
                        disabled={disabled}
                        errors={errorRows}
                        onChange={(termId, fieldName, value) =>
                          edit(() =>
                            setTerms((rows) =>
                              rows.map((row) => (row.id === termId ? { ...row, [fieldName]: value } : row)),
                            ),
                          )
                        }
                        onAdd={() =>
                          edit(() =>
                            setTerms((rows) => [
                              ...rows,
                              { id: nextTermId.current++, language: '', label: '', description: '', aliases: '' },
                            ]),
                          )
                        }
                        onRemove={(termId) => {
                          if (!editable()) return false;
                          edit(() => setTerms((rows) => rows.filter((row) => row.id !== termId)));
                          return true;
                        }}
                      />
                      <Field className="border-t border-border pt-5">
                        <FieldLabel className={labelClassName} htmlFor={`${id}-relation`}>
                          {m.relation_property({}, o)}
                        </FieldLabel>
                        <Select
                          value={relation === '' ? null : relation}
                          onValueChange={(nextSelectValue) =>
                            edit(() => {
                              const next = nextSelectValue ?? '';
                              setRelation(next);
                              setWorkLink((current) => (current ? { ...current, property: { id: next } } : current));
                            })
                          }
                        >
                          <SelectTrigger
                            className={selectClassName}
                            id={`${id}-relation`}
                            aria-describedby={controlErrorId(`${id}-relation`)}
                            aria-invalid={hasControlError(`${id}-relation`) || undefined}
                          >
                            <SelectValue>{name(relation) || relation}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {unsupportedRelation && (
                                <SelectItem value={relation} data-value={relation} disabled>
                                  {name(relation) || relation}
                                </SelectItem>
                              )}
                              {(read ? (currentProfile?.relations ?? []) : profile.relations).map((property) => (
                                <SelectItem
                                  className="[&>span]:min-w-0 [&>span]:shrink [&>span]:whitespace-normal [overflow-wrap:anywhere]"
                                  key={property}
                                  value={property}
                                  data-value={property}
                                >
                                  {name(property) || property}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        {unsupportedRelation && <FieldError>{m.publication_choice_review({}, o)}</FieldError>}
                      </Field>
                    </FieldSet>
                  </ContentItemFrame>
                  {currentWorkLink && displayRelease && (
                    <PublicationFacts
                      id={id}
                      work={work}
                      workTitle={title}
                      workDetail={directBook ? (title ? workDetail : detail) : ''}
                      relation={relation}
                      workLink={currentWorkLink}
                      facts={facts}
                      profile={profile}
                      currentProfile={currentProfile}
                      release={displayRelease}
                      locale={locale}
                      search={search}
                      picked={picked}
                      disabled={disabled}
                      reviewDefinitions={reviewDefinitions}
                      guideReturn={editorHref}
                      field={field}
                      errors={errorRows}
                      onWorkChange={(statement) => edit(() => setWorkLink(statement))}
                      onFactsChange={(next) => {
                        if (!editable()) return;
                        const removed = next.length < facts.length;
                        setFacts(next);
                        localDraft.current = true;
                        command.current = null;
                        setReviewing(false);
                        setReviewed(undefined);
                        if (!removed) {
                          setFailure(undefined);
                          setCorrections([]);
                        }
                      }}
                      onPicked={(subject, item) =>
                        edit(() =>
                          setPicked((current) => {
                            if (!item) {
                              const { [subject]: _removed, ...rest } = current;
                              return rest;
                            }
                            return { ...current, [subject]: item };
                          }),
                        )
                      }
                      onFieldChoice={(property) => edit(() => setField(property))}
                    />
                  )}
                </>
              )}
              {failure && (
                <ContentItemFrame
                  as="div"
                  role="alert"
                  aria-labelledby={`${id}-recovery`}
                  className="min-w-0 space-y-3 border-s-2 border-destructive/40 p-4"
                >
                  <ContentItemHeading id={`${id}-recovery`} className="text-lg font-semibold">
                    {failure.reason === 'denied'
                      ? m.catalogue_create_denied({}, o)
                      : failure.reason === 'signed-out'
                        ? m.catalogue_create_signed_out({}, o)
                        : failure.reason === 'conflict'
                          ? m.catalogue_create_conflict({}, o)
                          : failure.reason === 'invalid'
                            ? m.catalogue_create_invalid({}, o)
                            : m.catalogue_create_uncertain({}, o)}
                  </ContentItemHeading>
                  {errorRows.length ? (
                    <ul className="list-inside list-disc">
                      {errorRows.map((error) => (
                        <li key={error.id} id={error.id}>
                          {error.target ? (
                            <a className={linkClassName} href={`#${encodeURIComponent(error.target)}`}>
                              {error.label}
                            </a>
                          ) : (
                            error.label
                          )}
                          {error.instruction && <> — {error.instruction}</>}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {failure.refreshDefinitions && <p>{m.catalogue_create_refresh({}, o)}</p>}
                  {failure.reason === 'conflict' && !reviewDefinitions && (
                    <Button
                      className={actionClassName}
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (!lifetime.active() || running.current) return;
                        command.current = null;
                        localDraft.current = true;
                        admission.current.disabled = false;
                        setReviewing(false);
                        setReviewed(undefined);
                        setFailure(undefined);
                        setCorrections([]);
                      }}
                    >
                      {m.catalogue_create_review_new({}, o)}
                    </Button>
                  )}
                </ContentItemFrame>
              )}
              <CreateSubjectActions
                name={reviewing ? undefined : terms[0]?.label}
                detail={
                  reviewing &&
                  directBook &&
                  facts.length > 0 && (
                    <>
                      <bdi>{metaText([m.publication_work({}, o), title])}</bdi>
                      <bdi className="block">{workDetail}</bdi>
                    </>
                  )
                }
              >
                {reviewing && !uncertain && (
                  <Button
                    className={actionClassName}
                    type="button"
                    variant="outline"
                    disabled={locked}
                    onClick={() => focusHolder(`${id}-profile-heading`)}
                  >
                    {m.publication_continue({}, o)}
                  </Button>
                )}
                <Button
                  className="ui-control-lg"
                  type="submit"
                  size="lg"
                  disabled={
                    busy ||
                    session !== 'signed-in' ||
                    failure?.reason === 'conflict' ||
                    reviewDefinitions ||
                    refreshRequired ||
                    eligibilityBlocksNewCreate
                  }
                >
                  {busy
                    ? m.catalogue_create_saving({}, o)
                    : uncertain
                      ? m.catalogue_create_retry({}, o)
                      : reviewing
                        ? m.publication_submit({}, o)
                        : m.publication_review({}, o)}
                </Button>
                {read && (
                  <a href={back} className={outlineLinkClassName}>
                    {m.publication_back({}, o)}
                  </a>
                )}
              </CreateSubjectActions>
            </form>
          )}
        </>
      )}
    </article>
  );
}
