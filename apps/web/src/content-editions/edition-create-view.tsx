import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { firstCursorPage } from '../search/visited-pages';
import { websiteSignInHref } from '../session/return-target';
import { EditionCandidateList, type CandidatePosition } from './edition-candidate-list';
import type { ReadCandidates } from './edition-candidates';
import { readEditionCandidates } from './edition-candidates-read';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ResourceDetails } from '../resource-details';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import { EditionIdentitySummary, EditionTechnicalDetails } from './edition-identity';
import { editionRevisionDate, editionSubjectName } from './edition-format';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { DocumentBody } from '../document-body';
import { NativeDocumentImage } from '../threads/document-media';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react';
import { useRouter } from '@tanstack/react-router';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { useSession } from '../session/query';
import { exactRevisionHref } from '../threads/exact-revision-href';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import {
  addCreatorEditionOriginToken,
  bindCreatorEditionOriginEdition,
  creatorEditionOriginReturnHref,
  readCreatorEditionOrigin,
  retireCreatorEditionOrigin,
  restartCreatorEditionOrigin,
  type CreatorEditionOriginResolution,
} from './creator-edition-origin';
import { CreatorEditionOriginPanel } from './creator-edition-origin-panel';
import {
  commandEditionPublication,
  readEditionCreateSource,
  readEditionResume,
  reviewEditionPublication,
} from './edition-create-actions';
import {
  EditionPublicationController,
  editionMatchesSource,
  editionSourceFromLink,
  type EditionCreateApi,
  type EditionSourceIdentity,
  type EditionResumeRead,
  type EditionPublicationState,
} from './edition-create';

function FixedRevision({ revisionId, createdAt }: { revisionId: string; createdAt?: string | null | undefined }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
      {createdAt
        ? m.edition_identity_revision_date({ date: editionRevisionDate(createdAt) })
        : m.creator_editions_revision()}
      <ResourceIdentifier label={m.creator_editions_revision()} value={revisionId} full />
    </p>
  );
}

const loadCandidates: ReadCandidates = (data) => readEditionCandidates({ data });

/** Route composition keeps token refresh independent of the mounted publication intent. */
export function EditionPublicationPanel({
  candidates,
  initialSource,
  initialEditionId,
  initialResume,
  initialOriginToken,
  api: override,
  controller: suppliedController,
}: {
  candidates?: ReadCandidates | undefined;
  initialSource?: EditionSourceIdentity | undefined;
  initialEditionId?: string | undefined;
  initialResume?: EditionResumeRead | undefined;
  initialOriginToken?: string | undefined;
  api?: EditionCreateApi | undefined;
  controller?: EditionPublicationController | undefined;
}) {
  const session = useSession();
  const csrf = useRef(session.csrfToken);
  const priorCredential = useRef<string | null>(null);
  const sawCredential = useRef(false);
  csrf.current = session.csrfToken;
  useEffect(() => {
    if (!sawCredential.current) {
      if (session.csrfToken) {
        priorCredential.current = session.csrfToken;
        sawCredential.current = true;
      }
      return;
    }
    if (priorCredential.current !== session.csrfToken) {
      retireCreatorEditionOrigin(initialOriginToken);
      priorCredential.current = session.csrfToken;
    }
  }, [initialOriginToken, session.csrfToken]);
  const api = useMemo<EditionCreateApi>(
    () =>
      override ?? {
        source: (data) => readEditionCreateSource({ data }),
        resume: (editionId) => readEditionResume({ data: { editionId } }),
        command: (data) =>
          csrf.current
            ? commandEditionPublication({ data, headers: { 'X-CSRF-Token': csrf.current } })
            : Promise.resolve({ kind: 'refused', status: 401 }),
        review: (source, editionId) => reviewEditionPublication({ data: { source, editionId } }),
      },
    [override],
  );
  const controller = useMemo(
    () => suppliedController ?? new EditionPublicationController(api),
    [api, suppliedController, session.subject],
  );
  // Loader metadata belongs to the initial session; a replacement session must read it again.
  const initialController = useRef(controller);
  if (!override && session.state !== 'signed-in') {
    const search = new URLSearchParams(
      initialEditionId !== undefined ? { editionId: initialEditionId } : initialSource,
    );
    if (initialOriginToken) search.set('editionOrigin', initialOriginToken);
    return (
      <article className="mx-auto w-full max-w-3xl space-y-4">
        <PageHeading>{m.creator_editions_heading()}</PageHeading>
        {session.state === 'signed-out' ? (
          <a
            className={buttonVariants({ className: 'ui-control' })}
            href={websiteSignInHref(localizeHref('/editions/new' + (search.size ? '?' + search : '')))}
          >
            {initialEditionId === undefined ? m.creator_editions_create() : m.creator_editions_open()}
          </a>
        ) : (
          <p role="status">{m.edition_publication_loading()}</p>
        )}
      </article>
    );
  }
  return (
    <EditionPublication
      key={session.subject}
      candidates={candidates ?? (override ? undefined : loadCandidates)}
      controller={controller}
      initialSource={initialSource}
      initialEditionId={initialEditionId}
      initialResume={controller === initialController.current ? initialResume : undefined}
      originToken={initialOriginToken}
      originAccountId={session.subject ?? undefined}
    />
  );
}

/** A fixed-edition creator has no shadcn equivalent. Shared document rendering owns canonical bytes. */
export function EditionPublication({
  controller,
  candidates,
  initialSource,
  initialEditionId,
  initialResume,
  originToken,
  originAccountId,
}: {
  controller: EditionPublicationController;
  candidates?: ReadCandidates | undefined;
  initialSource?: EditionSourceIdentity | undefined;
  initialEditionId?: string | undefined;
  initialResume?: EditionResumeRead | undefined;
  originToken?: string | undefined;
  originAccountId?: string | undefined;
}) {
  const session = useSession();
  const router = useRouter({ warn: false });
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  const [position, setPosition] = useState<CandidatePosition>({ kind: 'review', pages: firstCursorPage() });
  const { previousSource } = state;
  const sourceLink = state.sourceLink ?? '';
  const sourceInput = useRef<HTMLInputElement>(null);
  const revisionChooser = useRef<HTMLDetailsElement>(null);
  const linkDisclosure = useRef<HTMLDetailsElement>(null);
  const pendingChoice = useRef<HTMLParagraphElement>(null);
  const [invalidLink, setInvalidLink] = useState(false);
  const [choosingRevision, setChoosingRevision] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const sourceId = useId();
  const subjectId = useId();
  const confirmId = useId();
  const locale = getLocale();
  const initialPostId = initialSource?.postId;
  const initialRevisionId = initialSource?.revisionId;
  const problem = useRef<HTMLParagraphElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const handoff = useRef<{
    caller: Element;
    operation: EditionPublicationState | null;
    result: EditionPublicationState | null;
  } | null>(null);
  useLayoutEffect(() => {
    const cancel = () => {
      handoff.current = null;
    };
    const moved = (event: FocusEvent) => {
      if (event.target !== handoff.current?.caller) cancel();
    };
    // Every admitted command/read starts with a new busy snapshot. A second update while
    // busy supersedes this caller even if its old response arrives after the newer read.
    const unsubscribe = controller.subscribe(() => {
      const pending = handoff.current;
      const next = controller.snapshot();
      if (!pending || next === pending.operation) return;
      if (!pending.operation) {
        pending.operation = next;
        if (!next.busy) pending.result = next;
        return;
      }
      if (pending.result || next.busy) cancel();
      else pending.result = next;
    });
    document.addEventListener('focusin', moved);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', cancel, true);
    window.addEventListener('blur', cancel);
    return () => {
      cancel();
      unsubscribe();
      document.removeEventListener('focusin', moved);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('keydown', cancel, true);
      window.removeEventListener('blur', cancel);
    };
  }, [controller, initialPostId, initialRevisionId, initialEditionId, initialResume]);
  useLayoutEffect(() => {
    const pending = handoff.current;
    if (!pending?.result) return;
    handoff.current = null;
    // Retirement changes the controller snapshot without notifying its old subscribers.
    // A surviving caller (including retry/failure controls) keeps its ordinary focus.
    if (
      pending.result !== state ||
      controller.snapshot() !== state ||
      state.busy ||
      state.uncertain ||
      state.intent ||
      state.review ||
      pending.caller.isConnected ||
      (document.activeElement !== pending.caller && document.activeElement !== document.body)
    )
      return;
    if (state.failure) problem.current?.focus();
    else resultHeading.current?.focus();
  }, [controller, state]);
  const followResult = (caller: Element, keyboard: boolean, run: () => void) => {
    handoff.current = null;
    const pending = keyboard ? { caller, operation: null, result: null } : null;
    handoff.current = pending;
    run();
    if (pending && !pending.operation && handoff.current === pending) handoff.current = null;
  };
  const activate = (event: MouseEvent<HTMLButtonElement>, run: () => void) =>
    followResult(event.currentTarget, event.detail === 0 && document.activeElement === event.currentTarget, run);
  const unresolvedCommand = !!state.intent && (state.busy || state.uncertain);
  const hasLink = !!sourceLink.trim();
  const localSelection = state.resumeEditionId === null && !state.edition && (hasLink || !!state.identity);
  const needsDeparture = localSelection || (confirmed && state.edition?.state === 'draft') || unresolvedCommand;
  const departure = useAuthoringDeparture(
    needsDeparture,
    unresolvedCommand,
    JSON.stringify([
      state.sourceLink,
      state.identity,
      state.targetSubjectId,
      state.edition?.editionId,
      state.edition?.editionRevision,
      state.intent,
      confirmed,
    ]),
    undefined,
    controller.retire,
  );
  const [origin, setOrigin] = useState<CreatorEditionOriginResolution | null>(null);
  const originEditionId = state.edition?.editionId ?? initialEditionId ?? null;
  const originSource = useRef<{ token: string; identity: string } | null>(null);
  const originCredential = useRef(session.csrfToken);
  const sourceIdentity = state.identity
    ? `${state.identity.postId}:${state.identity.revisionId}`
    : initialSource
      ? `${initialSource.postId}:${initialSource.revisionId}`
      : null;
  useEffect(() => {
    if (!originToken) {
      originSource.current = null;
      return;
    }
    // A blank creation address belongs to the inventory visit. Choosing a different
    // candidate before the first draft does not replace that address.
    if (!sourceIdentity || (!initialSource && !originEditionId)) return;
    if (!originSource.current || originSource.current.token !== originToken) {
      originSource.current = { token: originToken, identity: sourceIdentity };
      return;
    }
    if (originSource.current.identity !== sourceIdentity) {
      retireCreatorEditionOrigin(originToken);
      originSource.current = { token: originToken, identity: sourceIdentity };
      setOrigin({ kind: 'lost', reason: 'replaced' });
    }
  }, [originToken, sourceIdentity, initialSource, originEditionId]);
  useEffect(() => {
    if (originCredential.current === session.csrfToken) return;
    originCredential.current = session.csrfToken;
    retireCreatorEditionOrigin(originToken);
    if (originToken) setOrigin({ kind: 'lost', reason: 'account' });
  }, [originToken, session.csrfToken]);
  useEffect(() => {
    if (!originToken) {
      setOrigin(null);
      return;
    }
    if (!originAccountId) return;
    const resolution = readCreatorEditionOrigin(originToken, originAccountId, originEditionId);
    if (
      resolution.kind === 'current' &&
      state.edition &&
      !bindCreatorEditionOriginEdition(originToken, state.edition.editionId)
    ) {
      setOrigin({ kind: 'lost', reason: 'edition' });
      return;
    }
    setOrigin(
      resolution.kind === 'current' && state.edition
        ? readCreatorEditionOrigin(originToken, originAccountId, state.edition.editionId)
        : resolution,
    );
  }, [originToken, originAccountId, originEditionId, state.edition]);

  function currentOriginReceipt() {
    if (origin?.kind !== 'current' || !originToken || !originAccountId) return null;
    if (originCredential.current !== session.csrfToken) {
      retireCreatorEditionOrigin(originToken);
      setOrigin({ kind: 'lost', reason: 'account' });
      return null;
    }
    if (state.edition && !bindCreatorEditionOriginEdition(originToken, state.edition.editionId)) {
      setOrigin({ kind: 'lost', reason: 'edition' });
      return null;
    }
    const resolution = readCreatorEditionOrigin(originToken, originAccountId, originEditionId);
    if (resolution.kind !== 'current') setOrigin(resolution);
    return resolution.kind === 'current' ? resolution.receipt : null;
  }

  function returnToInventory() {
    const receipt = currentOriginReceipt();
    if (!receipt || !router) return;
    departure.requestNavigation(() => {
      void router.navigate({ href: creatorEditionOriginReturnHref(receipt) });
    });
  }

  function restartInventory() {
    if (!router) return;
    if (origin?.kind === 'current' && originToken) {
      const current = currentOriginReceipt();
      const receipt = current && restartCreatorEditionOrigin(originToken);
      if (receipt) {
        departure.requestNavigation(() => {
          void router.navigate({ href: creatorEditionOriginReturnHref(receipt) });
        });
        return;
      }
    }
    departure.requestNavigation(() => {
      void router.navigate({ href: localizeHref('/editions') });
    });
  }

  function handoffToOffer(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (event.currentTarget.target && event.currentTarget.target !== '_self') ||
      !router
    )
      return;
    const canonical = event.currentTarget.getAttribute('href');
    if (!canonical) return;
    event.preventDefault();
    const receipt = currentOriginReceipt();
    const destination = receipt && originToken ? addCreatorEditionOriginToken(canonical, originToken) : canonical;
    departure.requestNavigation(() => {
      void router.navigate({ href: destination });
    });
  }
  useEffect(() => {
    if (initialEditionId !== undefined) {
      void controller.resume(initialEditionId, initialResume);
      return;
    }
    if (!controller.snapshot().identity && initialPostId && initialRevisionId)
      void controller.select({ postId: initialPostId, revisionId: initialRevisionId });
  }, [controller, initialPostId, initialRevisionId, initialEditionId, initialResume]);
  useEffect(() => {
    if (state.intent && (state.busy || state.uncertain)) return;
    setConfirmed(false);
  }, [state.review, state.failure, state.busy, state.edition?.editionRevision, state.targetSubjectId]);
  const { source, failure, intent } = state;
  const checked = useRef<EditionPublicationState['intent']>(null);
  const credential = useMemo(() => session.csrfToken, [intent]);
  const checking =
    !!intent &&
    checked.current !== intent &&
    !state.busy &&
    !state.review &&
    !!failure &&
    !failure.concealSource &&
    failure.reason !== 'binding' &&
    session.state === 'signed-in' &&
    !!credential &&
    credential === session.csrfToken &&
    ((!state.uncertain && failure.kind === 'conflict') ||
      (failure.kind === 'uncertain' && !!failure.receipt && (failure.status === 412 || failure.status >= 500)));
  useVisibleRead(intent, checking ? (failure?.receipt ? 500 : 0) : null, () => {
    if (!intent || controller.snapshot() !== state || checked.current === intent) return;
    checked.current = intent;
    void controller.refresh();
  });
  const concealed =
    state.busy ||
    failure?.concealSource ||
    failure?.kind === 'refused' ||
    failure?.kind === 'unavailable' ||
    failure?.kind === 'missing' ||
    (state.uncertain && !!failure?.receipt);
  const edition = concealed ? null : (state.review?.edition ?? state.edition);
  const previewSource = concealed ? null : source;
  const review = !state.uncertain && (source || edition) ? state.review : null;
  const target = edition
    ? edition.identity?.subject
    : previewSource?.recognition?.subjects.find((subject) => subject.id === state.targetSubjectId);
  const recognized = target?.kind === 'available';
  const subjects = new Map(previewSource?.recognition?.subjects.map((subject) => [subject.id, subject]));
  const named = [...subjects.values()].filter((subject) => subject.kind === 'available');
  const peers = identityPeers(
    named,
    (subject) => subject.id,
    (subject) => [subject.label.value],
  );
  const choices = (previewSource?.subjectIds ?? []).map((id, index) => {
    const subject = subjects.get(id);
    const matches = peers.get(id);
    const suffix =
      subject?.kind !== 'available' ? ` (${index + 1})` : matches ? ' · ' + shortenIdentifier(id, matches) : '';
    return { value: id, label: editionSubjectName(subject) + suffix, subject };
  });
  // Media is part of the exact delivered source, never a separately retained image query.
  const images = useMemo(
    () =>
      new Map(
        previewSource?.media.kind === 'ready' ? previewSource.media.images.map((image) => [image.id, image]) : [],
      ),
    [previewSource],
  );
  const published =
    edition?.state === 'published' &&
    (state.resumeEditionId !== null || source !== null) &&
    !state.busy &&
    !state.uncertain &&
    !failure &&
    (source
      ? editionMatchesSource(edition, source, state.targetSubjectId)
      : edition.editionId === state.resumeEditionId);
  const controls = useRef<HTMLDivElement>(null);
  const browse =
    !state.busy && (!previewSource || choosingRevision) && (!initialSource || !!state.identity || !!failure);
  const pendingPreview = state.sourceLink === null ? null : previewSource;
  const linkedSource = hasLink ? editionSourceFromLink(sourceLink, window.location.origin) : null;
  const comparing = [state.identity, linkedSource, previousSource].flatMap((item) => (item ? [item.revisionId] : []));
  const failedReplacement = failure && previousSource && state.identity;
  const readButton = (
    <Button
      className="ui-control h-auto whitespace-normal"
      type="submit"
      form={`${sourceId}-form`}
      disabled={state.busy || !hasLink}
    >
      {m.edition_publication_load()}
      {linkedSource && <bdi>{shortenIdentifier(linkedSource.revisionId, comparing)}</bdi>}
    </Button>
  );
  const candidateList = browse && candidates && originAccountId && (
    <EditionCandidateList
      position={position}
      onMove={setPosition}
      accountId={originAccountId}
      read={candidates}
      onChoose={(event, identity) => {
        setChoosingRevision(false);
        setInvalidLink(false);
        activate(event, () => void controller.select(identity));
      }}
    />
  );
  const sourceForm = (
    <section className="space-y-4" aria-label={m.edition_publication_source_heading()}>
      {!failedReplacement && candidateList}
      <details ref={linkDisclosure} open={!candidates || !!failure} className="space-y-3">
        <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center text-sm font-medium text-primary">
          {m.edition_publication_source_link()}
        </NativeDisclosureSummary>
        <p className="text-sm text-muted-foreground">{m.edition_publication_selection_help()}</p>
        <form
          id={`${sourceId}-form`}
          className={pendingPreview ? 'min-w-0' : 'grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]'}
          onSubmit={(event) => {
            event.preventDefault();
            if (!linkedSource) {
              setInvalidLink(true);
              if (revisionChooser.current) revisionChooser.current.open = true;
              if (linkDisclosure.current) linkDisclosure.current.open = true;
              sourceInput.current?.focus();
              return;
            }
            setChoosingRevision(false);
            const caller = document.activeElement ?? event.currentTarget;
            followResult(
              caller,
              caller.matches(':focus-visible'),
              () => void controller.select(linkedSource, sourceLink),
            );
          }}
        >
          <Field data-invalid={invalidLink}>
            <FieldLabel htmlFor={sourceId}>{m.edition_publication_source_link()}</FieldLabel>
            <Input
              id={sourceId}
              ref={sourceInput}
              value={sourceLink}
              onChange={(event) => {
                controller.setSourceLink(event.target.value);
                setInvalidLink(false);
              }}
              aria-describedby={invalidLink ? `${sourceId}-error` : undefined}
              disabled={state.busy}
              aria-invalid={invalidLink}
              placeholder={`/${locale}/posts/…/revisions/…`}
            />
            {invalidLink ? (
              <p id={`${sourceId}-error`} role="alert" className="text-sm">
                {m.edition_publication_invalid_link()}
              </p>
            ) : null}
          </Field>
          {!pendingPreview && readButton}
        </form>
      </details>
      {failedReplacement && candidateList}
    </section>
  );
  return (
    <article
      className={`@container/publication mx-auto w-full ${previewSource ? 'max-w-6xl' : 'max-w-3xl'} space-y-5 text-foreground wrap-anywhere`}
      aria-busy={state.busy}
    >
      {origin?.kind === 'current' ? (
        <Button
          data-creator-edition-origin="current"
          type="button"
          variant="ghost"
          className="ui-control px-0 text-muted-foreground"
          onClick={returnToInventory}
        >
          <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
          {m.creator_edition_origin_return()}
        </Button>
      ) : origin ? (
        <CreatorEditionOriginPanel resolution={origin} onRestart={restartInventory} />
      ) : null}
      <header className="space-y-1">
        {!originToken && (
          <a
            href={localizeHref('/editions')}
            className="inline-flex min-h-10 items-center text-sm font-medium text-muted-foreground underline underline-offset-4"
            onClick={(event) => {
              if (
                !router ||
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.altKey ||
                event.shiftKey
              )
                return;
              event.preventDefault();
              restartInventory();
            }}
          >
            {m.creator_editions_heading()}
          </a>
        )}
        <PageHeading lang={edition?.state === 'draft' ? edition.identity?.subject.label?.language : undefined}>
          {edition?.state === 'draft'
            ? editionSubjectName(edition.identity?.subject)
            : !edition && initialEditionId === undefined
              ? m.creator_editions_create()
              : m.edition_publication_heading()}
        </PageHeading>
      </header>
      {state.busy || checking ? <p role="status">{m.edition_publication_loading()}</p> : null}
      {failure && !state.busy && !checking ? (
        <section
          className="max-w-3xl space-y-4 border-s-2 border-destructive ps-4"
          aria-label={m.edition_publication_status_heading()}
        >
          <p role="alert" ref={problem} tabIndex={-1} className="scroll-mt-24">
            {failedReplacement
              ? m.edition_publication_revision_unverified({
                  revision: shortenIdentifier(failedReplacement.revisionId, comparing),
                })
              : failure.receipt
                ? review
                  ? m.edition_identity_changed({ revision: failure.receipt.editionRevision })
                  : m.edition_identity_recorded()
                : failure.kind === 'uncertain'
                  ? m.edition_publication_uncertain()
                  : failure.kind === 'conflict'
                    ? m.edition_publication_conflict()
                    : failure.kind === 'refused'
                      ? state.identity && !state.edition && !state.intent && !source
                        ? m.edition_candidates_refused()
                        : m.edition_publication_refused()
                      : failure.kind === 'missing'
                        ? m.edition_publication_missing()
                        : m.edition_publication_unavailable()}
          </p>
          <div className="flex flex-wrap gap-3">
            {state.uncertain &&
            state.intent &&
            failure.kind === 'uncertain' &&
            !failure.concealSource &&
            !failure.receipt &&
            (source || state.resumeEditionId !== null) ? (
              <Button className="ui-control" disabled={state.busy} onClick={() => void controller.retry()}>
                {m.edition_publication_retry()}
              </Button>
            ) : null}
            {previousSource && failedReplacement ? (
              <Button
                className="ui-control h-auto whitespace-normal"
                variant="outline"
                disabled={state.busy}
                onClick={(event) => {
                  setInvalidLink(false);
                  activate(event, () => void controller.select(previousSource));
                }}
              >
                {m.edition_publication_previous_revision({
                  revision: shortenIdentifier(previousSource.revisionId, comparing),
                })}
              </Button>
            ) : !review &&
              (state.identity || state.resumeEditionId !== null) &&
              failure.status !== 400 &&
              state.sourceLink === null ? (
              <Button
                className="ui-control"
                variant="outline"
                disabled={state.busy}
                onClick={() => void controller.refresh()}
              >
                {m.edition_publication_refresh()}
              </Button>
            ) : null}
          </div>
        </section>
      ) : null}
      {!state.busy && !edition && !state.intent && state.resumeEditionId === null && initialEditionId === undefined ? (
        previewSource ? (
          <details
            className="max-w-3xl space-y-3"
            ref={revisionChooser}
            open={choosingRevision}
            onToggle={(event) => setChoosingRevision(event.currentTarget.open)}
          >
            <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center text-sm font-medium text-primary">
              {m.rw_editions_change_revision()}
            </NativeDisclosureSummary>
            {sourceForm}
          </details>
        ) : (
          <div className="max-w-3xl space-y-2">
            <h2 className="sr-only">{m.edition_publication_source_heading()}</h2>
            {sourceForm}
          </div>
        )
      ) : null}
      {pendingPreview && (
        <div className="max-w-3xl space-y-2">
          <p role="status" ref={pendingChoice} tabIndex={-1} className="scroll-mt-24 text-sm font-medium">
            {m.edition_publication_pending_link()}
          </p>
          <div className="flex flex-wrap gap-2">
            {readButton}
            <Button
              type="button"
              variant="outline"
              className="ui-control h-auto whitespace-normal"
              onClick={(event) => {
                setChoosingRevision(false);
                setInvalidLink(false);
                activate(event, () => controller.setSourceLink(null));
              }}
            >
              {m.edition_publication_keep_preview({
                revision: shortenIdentifier(pendingPreview.revisionId, comparing),
              })}
            </Button>
          </div>
        </div>
      )}
      <div
        className={
          previewSource
            ? 'grid min-w-0 items-start gap-7 border-t pt-5 @min-[54rem]/publication:grid-cols-[minmax(0,1fr)_minmax(19rem,32%)] @min-[54rem]/publication:gap-10'
            : 'max-w-3xl'
        }
      >
        {previewSource ? (
          <section className="min-w-0 space-y-5" aria-label={m.edition_publication_preview()}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b pb-3">
              <h2
                ref={!edition ? resultHeading : undefined}
                tabIndex={-1}
                className="me-auto scroll-mt-24 text-lg font-semibold"
              >
                <a
                  className="inline-flex ui-touch-target items-center gap-2 hover:underline underline-offset-4"
                  href={exactRevisionHref(previewSource, locale)}
                  title={m.edition_publication_open_revision()}
                >
                  {m.edition_publication_preview()}
                  <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
                </a>
              </h2>
              <ResourceDetails label={m.edition_identity_details()} className="text-xs">
                <dl className="space-y-3">
                  <IdentifierDetail label={m.exact_revision_post()} value={previewSource.postId} />
                  <IdentifierDetail label={m.exact_revision_id()} value={previewSource.revisionId} />
                  <IdentifierDetail label="SHA-256" value={previewSource.sha256} />
                  {state.targetSubjectId && (
                    <IdentifierDetail label={m.edition_publication_subject()} value={state.targetSubjectId} />
                  )}
                </dl>
              </ResourceDetails>
              <p className="me-auto text-sm text-muted-foreground">
                {m.edition_publication_licence()}:{' '}
                <bdi className="font-medium text-foreground">{previewSource.licence}</bdi>
              </p>
              <Button
                type="button"
                variant="link"
                className="ui-control px-0 @min-[54rem]/publication:hidden"
                onClick={() => controls.current?.focus()}
              >
                {m.rw_editions_go_to_actions()}
              </Button>
            </div>
            <DocumentBody
              document={previewSource.body}
              locale={locale}
              renderImage={(occurrence) => (
                <NativeDocumentImage
                  image={images.get(occurrence.mediaId) ?? null}
                  occurrence={occurrence}
                  alt={occurrence.alt}
                  locale={locale}
                />
              )}
            />
          </section>
        ) : null}
        <div
          ref={controls}
          tabIndex={-1}
          role="group"
          aria-label={m.edition_publication_heading()}
          className={
            previewSource
              ? 'min-w-0 scroll-mt-24 space-y-4 border-t pt-5 focus-visible:outline-2 focus-visible:outline-ring @min-[54rem]/publication:border-s @min-[54rem]/publication:border-t-0 @min-[54rem]/publication:ps-6 @min-[54rem]/publication:pt-0'
              : 'min-w-0 space-y-4 empty:hidden'
          }
        >
          {edition && state.resumeEditionId !== null ? (
            <div className="space-y-2 text-sm">
              {edition.state === 'draft' ? (
                <p className="max-w-prose text-muted-foreground">{m.edition_publication_resume_help()}</p>
              ) : null}
              <p>
                {m.edition_publication_licence()}: {edition.licence}
              </p>
            </div>
          ) : null}
          {edition?.state === 'withdrawn' && !review ? (
            <section className="space-y-3 border-t border-border pt-4 sm:p-5">
              <h2 ref={resultHeading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
                {m.edition_publication_withdrawn_heading()}
              </h2>
              <p role="status" className="text-sm">
                {m.edition_publication_withdrawn_help()}
              </p>
              <EditionIdentitySummary edition={edition} />
              <EditionTechnicalDetails edition={edition} />
            </section>
          ) : null}
          {previewSource && (
            <div className="space-y-3 empty:hidden">
              {!edition && (
                <Field>
                  <FieldLabel htmlFor={subjectId}>{m.edition_publication_subject()}</FieldLabel>
                  <p className="text-sm text-muted-foreground">{m.edition_publication_subject_help()}</p>
                  <SharedSelect.Select
                    value={state.targetSubjectId || null}
                    disabled={state.busy || !!state.intent || !!edition}
                    items={[{ value: null, label: m.edition_publication_choose_subject() }, ...choices]}
                    onValueChange={(value) => controller.chooseSubject(value ?? '')}
                  >
                    <SharedSelect.SelectTrigger
                      id={subjectId}
                      lang={target?.label?.language}
                      className="w-full min-w-0"
                    >
                      <SharedSelect.SelectValue />
                    </SharedSelect.SelectTrigger>
                    <SharedSelect.SelectContent>
                      <SharedSelect.SelectGroup>
                        <SharedSelect.SelectItem value={null}>
                          {m.edition_publication_choose_subject()}
                        </SharedSelect.SelectItem>
                        {choices.map(({ value, label, subject }) => (
                          <SharedSelect.SelectItem
                            key={value}
                            className="[&>span]:min-w-0 [&>span]:whitespace-normal [&>span]:wrap-anywhere"
                            value={value}
                            disabled={subject?.kind !== 'available'}
                            lang={subject?.label?.language}
                          >
                            {label}
                          </SharedSelect.SelectItem>
                        ))}
                      </SharedSelect.SelectGroup>
                    </SharedSelect.SelectContent>
                  </SharedSelect.Select>
                </Field>
              )}
              {!edition && (
                <FixedRevision
                  revisionId={previewSource.revisionId}
                  createdAt={previewSource.recognition?.revisionCreatedAt}
                />
              )}
              {!edition && !previewSource.recognition?.subjects.some((subject) => subject.kind === 'available') && (
                <p role="status" className="text-sm text-muted-foreground">
                  {m.edition_identity_recovery()}
                </p>
              )}
            </div>
          )}
          {review ? (
            <section
              className="space-y-4 border-t border-border pt-5"
              aria-label={m.edition_publication_review_heading()}
            >
              <h2 className="scroll-mt-24 text-lg font-semibold">{m.edition_publication_review_heading()}</h2>
              {review.edition ? (
                <p className="text-sm">
                  {m.edition_publication_edition_version({ revision: review.edition.editionRevision })} ·{' '}
                  {review.edition.state === 'draft'
                    ? m.creator_editions_draft()
                    : review.edition.state === 'published'
                      ? m.creator_editions_published()
                      : m.creator_editions_withdrawn()}
                </p>
              ) : null}
              {review.edition && (
                <>
                  <EditionIdentitySummary edition={review.edition} />
                  <EditionTechnicalDetails edition={review.edition} />
                </>
              )}
              <p className="text-sm">{m.edition_publication_review_help()}</p>
              <Button
                className="ui-control"
                disabled={state.busy}
                onClick={(event) => activate(event, () => controller.acceptReview())}
              >
                {m.edition_publication_accept_review()}
              </Button>
            </section>
          ) : null}
          {source && !failure && !edition && state.resumeEditionId === null ? (
            <Button
              className="ui-control w-full"
              disabled={state.busy || !!pendingPreview || !state.targetSubjectId || !recognized}
              onClick={(event) => activate(event, () => void controller.create())}
            >
              {m.edition_publication_create()}
            </Button>
          ) : null}
          {edition?.state === 'draft' && !review ? (
            <section className="space-y-3" aria-label={m.edition_publication_draft_heading()}>
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <h2 ref={resultHeading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
                  {m.edition_publication_draft_heading()}
                </h2>
                <EditionTechnicalDetails edition={edition} />
              </div>
              <FixedRevision revisionId={edition.revisionId} />
              <p className="text-sm">{m.edition_publication_draft_help()}</p>
              {!recognized && <EditionIdentitySummary edition={edition} />}
              <label htmlFor={confirmId} className="flex items-start gap-3 text-sm">
                <Checkbox
                  id={confirmId}
                  className="mt-0.5"
                  checked={confirmed}
                  disabled={state.busy || !!failure || !recognized}
                  onCheckedChange={(checked) => setConfirmed(checked === true)}
                />
                <span>
                  {recognized
                    ? m.edition_publication_confirm({
                        revision: editionRevisionDate(edition.identity?.revisionCreatedAt),
                        licence: edition.licence,
                        subject:
                          editionSubjectName(target) +
                          (peers.has(edition.targetSubjectId)
                            ? ' · ' + shortenIdentifier(edition.targetSubjectId, peers.get(edition.targetSubjectId))
                            : ''),
                      })
                    : m.edition_identity_recovery()}
                </span>
              </label>
              <Button
                className="ui-control w-full"
                disabled={!confirmed || state.busy || !!failure || !recognized}
                onClick={(event) => activate(event, () => void controller.publish())}
              >
                {m.edition_publication_publish()}
              </Button>
            </section>
          ) : null}
          {published ? (
            <section
              className="space-y-4 border-t border-border pt-5"
              aria-label={m.edition_publication_published_heading()}
              role="status"
            >
              <h2 ref={resultHeading} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
                {m.edition_publication_published_heading()}
              </h2>
              <EditionIdentitySummary edition={edition} />
              <EditionTechnicalDetails edition={edition} />
              <div className="flex flex-wrap items-center gap-2">
                <a
                  className={buttonVariants({ className: 'ui-control' })}
                  href={localizeHref(`/creator/offers/new?editionId=${encodeURIComponent(edition.editionId)}`)}
                  onClick={handoffToOffer}
                >
                  {m.edition_publication_create_offer()}
                </a>
                <a
                  className={buttonVariants({
                    variant: 'link',
                    className: 'ui-control',
                  })}
                  href={`/${locale}/editions/${encodeURIComponent(edition.editionId)}`}
                >
                  {m.edition_publication_open()}
                </a>
              </div>
            </section>
          ) : null}
          {pendingPreview ? (
            <Button type="button" variant="link" className="ui-control" onClick={() => pendingChoice.current?.focus()}>
              {m.rw_editions_change_revision()}
            </Button>
          ) : (
            !failure &&
            (previewSource || (edition && state.resumeEditionId !== null)) && (
              <Button
                className="ui-control"
                variant="outline"
                disabled={state.busy}
                onClick={() => void controller.refresh()}
              >
                {m.edition_publication_refresh()}
              </Button>
            )
          )}
        </div>
      </div>
    </article>
  );
}
