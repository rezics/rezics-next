import { readWithin } from '../kernel/read-deadline';
import { PublicationComparison } from './publication-comparison';
import { PublicationSubjects } from './publication-subjects';
import type { KnowledgeReadRequest, KnowledgeReadState } from './public-read';
import { knowledgeAuthoringImageSelection } from './media';
import { KnowledgeDetails, KnowledgeIdentity, KnowledgeValue, knowledgeControl, knowledgeLink } from './workspace';
import { startSeriesHref } from './series/address';
import { KnowledgePublicationReaderLink } from './publication-return';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { KnowledgeReferenceBody, KnowledgeReuseProvenance } from './reference-view';
import { m } from '../paraglide/messages.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import type { KnowledgePrivateHead } from './private-knowledge';
import type { KnowledgePrivateVisitRead } from './private-server';
import {
  knowledgePublicationDigest,
  knowledgePublicationObservation,
  reviewKnowledgePublication,
  type KnowledgePublicationBinding,
  type KnowledgePublicationIntent,
  type KnowledgePublicationPreviewInput,
  type KnowledgePublicationPreviewResult,
  type KnowledgePublicationReceipt,
  type KnowledgePublicationResult,
  type KnowledgePublicationSelection,
} from './publication';

type PreviewDocument = Extract<KnowledgePublicationPreviewResult, { state: 'ready' }>['preview']['document'];
type Review = { source: object; intent: KnowledgePublicationIntent } & (
  | { kind: 'withdraw' }
  | { kind: 'publish'; document: PreviewDocument }
);
type PreviewState = Exclude<KnowledgePublicationPreviewResult['state'], 'ready' | 'retired' | 'signed-out'> | 'loading';
type PublicationAdmission = 'unknown' | 'available' | 'denied' | 'unavailable';
type PresentationKind = 'review' | 'return' | 'command' | 'read';
type PresentationRequest = Readonly<{
  id: number;
  source: object;
  owner: HTMLButtonElement;
  kind: PresentationKind;
  returnTo: HTMLElement | null;
}>;
export type KnowledgePublicationOperations = Readonly<{
  read: (
    address: { notebookId: string; documentId: string },
    expected: Pick<KnowledgePublicationBinding, 'viewer' | 'csrfToken'>,
  ) => Promise<KnowledgePrivateVisitRead>;
  readPublic?: (request: KnowledgeReadRequest) => Promise<KnowledgeReadState>;
  readPublishedRevision?: (
    selection: KnowledgePublicationSelection,
    expected: Pick<KnowledgePublicationBinding, 'viewer' | 'csrfToken'>,
  ) => Promise<string | null>;
  preview?: (
    input: KnowledgePublicationPreviewInput,
    expected: Pick<KnowledgePublicationBinding, 'viewer' | 'csrfToken'>,
  ) => Promise<KnowledgePublicationPreviewResult>;
  selectPublication: (intent: KnowledgePublicationIntent) => Promise<KnowledgePublicationResult>;
}>;

const control = knowledgeControl;
const link = knowledgeLink;

/** This panel receives saved observations only; the editor draft is deliberately absent from its interface. */
export function KnowledgePublicationPanel({
  head,
  binding,
  admission,
  locale,
  blocked,
  operations,
  previewAdmission = operations.preview ? 'available' : 'unavailable',
  onObservation,
  onBusyChange,
  onRetire,
}: {
  head: KnowledgePrivateHead;
  binding: KnowledgePublicationBinding;
  admission: PublicationAdmission;
  previewAdmission?: PublicationAdmission | undefined;
  locale: string;
  blocked: boolean;
  operations: KnowledgePublicationOperations;
  onObservation: (head: KnowledgePrivateHead, binding: KnowledgePublicationBinding) => void;
  onBusyChange: (busy: boolean) => void;
  onRetire: (state?: 'retired' | 'denied' | 'signed-out') => void;
}) {
  const options = { locale: locale as never };
  const headingId = useId();
  const reviewId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const savedSourceRef = useRef<HTMLParagraphElement>(null);
  const reviewHeadingRef = useRef<HTMLHeadingElement>(null);
  // Keep one keyboard target through a lost response, its replay and the separate readback.
  const feedbackRef = useRef<HTMLDivElement>(null);
  const active = useRef(true);
  const commandBusy = useRef(false);
  const readSequence = useRef(0);
  const presentationSource = useRef({ observation: '', binding, locale, admission });
  const previewSource = useRef({
    source: presentationSource.current,
    admission: previewAdmission,
    operation: operations.preview,
  });
  const presentation = useRef<PresentationRequest | null>(null);
  const presentationListeners = useRef<(() => void) | null>(null);
  const nextPresentationId = useRef(0);
  const opener = useRef<{ element: HTMLElement; source: object } | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [comparison, setComparison] = useState<Review | null>(null);
  const previewBody = useRef<HTMLDivElement>(null);
  const returnReference = useRef<{ review: Review; id: string } | null>(null);
  const comparisonButton = useRef<HTMLButtonElement>(null);
  const previewRequest = useRef<{ source: object } | null>(null);
  const [previewState, setPreviewState] = useState<{ source: object; state: PreviewState } | null>(null);
  const [intent, setIntent] = useState<KnowledgePublicationIntent | null>(null);
  const intentRef = useRef(intent);
  intentRef.current = intent;
  const [state, setState] = useState('idle');
  const [readResult, setReadState] = useState<
    string | { revisionId: string; publicationId: string | null; state: 'changed' | 'unchanged' }
  >('idle');
  const readState =
    typeof readResult === 'string'
      ? readResult
      : readResult.revisionId === head.revisionId && readResult.publicationId === head.publicationId
        ? readResult.state
        : 'idle';
  const [needsRead, setNeedsRead] = useState(false);
  const [reading, setReading] = useState(false);
  const [receipt, setReceipt] = useState<{
    value: KnowledgePublicationReceipt;
    before: string | null;
  } | null>(null);
  const observation = knowledgePublicationObservation(head);
  const latestObservation = useRef(observation);
  latestObservation.current = observation;
  if (
    presentationSource.current.observation !== observation ||
    presentationSource.current.binding !== binding ||
    presentationSource.current.locale !== locale ||
    presentationSource.current.admission !== admission
  ) {
    presentationSource.current = { observation, binding, locale, admission };
    presentation.current = null;
    opener.current = null;
  }
  if (
    previewSource.current.source !== presentationSource.current ||
    previewSource.current.admission !== previewAdmission ||
    previewSource.current.operation !== operations.preview
  ) {
    previewSource.current = {
      source: presentationSource.current,
      admission: previewAdmission,
      operation: operations.preview,
    };
    if (previewRequest.current) {
      previewRequest.current = null;
      presentation.current = null;
      opener.current = null;
    }
  }
  const currentReview =
    review?.source === (review?.kind === 'publish' ? previewSource.current : presentationSource.current)
      ? review
      : null;
  const currentPreview = previewState?.source === previewSource.current ? previewState.state : null;
  const currentReceipt =
    receipt && (receipt.before === observation || (!needsRead && receipt.value.publicationId === head.publicationId))
      ? receipt.value
      : null;
  // A previous public lookup cannot establish what is current during a change or after a conflict.
  const { documentId } = head;
  const publicationId = intent || needsRead ? null : head.publicationId;
  const { viewer, csrfToken } = binding;
  const { readPublishedRevision } = operations;
  const selection = useMemo(
    () =>
      publicationId && readPublishedRevision
        ? { request: { documentId, publicationId, locale }, expected: { viewer, csrfToken }, readPublishedRevision }
        : null,
    [documentId, publicationId, locale, viewer, csrfToken, readPublishedRevision],
  );
  const [observedSelection, setObservedSelection] = useState<{
    selection: NonNullable<typeof selection>;
    revisionId: string;
  } | null>(null);
  const publishedRevisionId = currentReceipt
    ? currentReceipt.revisionId
    : observedSelection?.selection === selection
      ? observedSelection.revisionId
      : null;
  const publishedId = currentReceipt ? currentReceipt.publicationId : publicationId;
  const unresolved = !!intent;

  useEffect(() => {
    if (!selection || currentReceipt) return;
    let cancelled = false;
    void selection.readPublishedRevision(selection.request, selection.expected).then(
      (revisionId) => {
        if (!cancelled && revisionId) setObservedSelection({ selection, revisionId });
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [selection, currentReceipt]);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      readSequence.current++;
      previewRequest.current = null;
      cancelPresentation();
      opener.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    stopPresentationListeners();
  }, [observation, binding, locale, admission, previewAdmission, operations.preview]);

  useLayoutEffect(() => {
    const request = presentation.current;
    if (!request) return;
    if (request.kind === 'review' && currentPreview === 'loading') return;
    stopPresentationListeners();
    const document = request.owner.ownerDocument;
    const focused = document.activeElement;
    const focusWasRetained =
      focused === request.owner || focused === document.body || focused === document.documentElement;
    if (!active.current || request.source !== presentationSource.current || !focusWasRetained) {
      presentation.current = null;
      return;
    }
    presentation.current = null;

    const target =
      request.kind === 'review'
        ? currentReview
          ? reviewHeadingRef.current
          : null
        : request.kind === 'return'
          ? isVisibleFocusTarget(request.returnTo)
            ? request.returnTo
            : headingRef.current
          : (feedbackRef.current ?? savedSourceRef.current);
    (isVisibleFocusTarget(target) ? target : headingRef.current)?.focus();
  });

  useEffect(() => {
    if (review && !currentReview) {
      setReview(null);
      setComparison(null);
    }
    // Keep a replay receipt available for matching readback without presenting it as current.
    if (receipt && !currentReceipt && !(receipt.before === null && needsRead)) setReceipt(null);
  }, [review, currentReview, receipt, currentReceipt, needsRead]);

  useEffect(() => {
    onBusyChange(reading || state === 'pending');
  }, [reading, state, onBusyChange]);

  function stopPresentationListeners() {
    presentationListeners.current?.();
    presentationListeners.current = null;
  }

  function cancelPresentation() {
    presentation.current = null;
    stopPresentationListeners();
  }

  function requestPresentation(
    event: ReactMouseEvent<HTMLButtonElement>,
    kind: PresentationKind,
    returnTo: HTMLElement | null = null,
  ) {
    cancelPresentation();
    if (event.detail !== 0) return null;
    return presentWhileFocused(event.currentTarget, kind, returnTo);
  }

  function presentWhileFocused(owner: HTMLButtonElement, kind: PresentationKind, returnTo: HTMLElement | null) {
    const document = owner.ownerDocument;
    if (document.activeElement !== owner) return null;

    const request: PresentationRequest = {
      id: ++nextPresentationId.current,
      source: presentationSource.current,
      owner,
      kind,
      returnTo,
    };
    presentation.current = request;
    const cancelIfMoved = () => {
      if (presentation.current?.id === request.id) cancelPresentation();
    };
    const cancelOnFocusMove = (focusEvent: FocusEvent) => {
      if (
        focusEvent.target !== owner &&
        focusEvent.target !== document.body &&
        focusEvent.target !== document.documentElement
      )
        cancelIfMoved();
    };
    document.addEventListener('pointerdown', cancelIfMoved, true);
    document.addEventListener('keydown', cancelIfMoved, true);
    document.addEventListener('focusin', cancelOnFocusMove, true);
    presentationListeners.current = () => {
      document.removeEventListener('pointerdown', cancelIfMoved, true);
      document.removeEventListener('keydown', cancelIfMoved, true);
      document.removeEventListener('focusin', cancelOnFocusMove, true);
    };
    return request;
  }

  function clearReview(event?: ReactMouseEvent<HTMLButtonElement>) {
    if (event) {
      const source = presentationSource.current;
      const returnTo = opener.current?.source === source ? opener.current.element : null;
      requestPresentation(event, 'return', returnTo);
      opener.current = null;
    } else {
      cancelPresentation();
      opener.current = null;
    }
    resetPreview();
    setReview(null);
  }

  function resetPreview() {
    setComparison(null);
    previewRequest.current = null;
    setPreviewState(null);
  }

  function retire() {
    active.current = false;
    readSequence.current++;
    cancelPresentation();
    opener.current = null;
    resetPreview();
    setReview(null);
    setReceipt(null);
    setIntent(null);
    intentRef.current = null;
  }

  useAuthoringDeparture(
    !!currentReview || unresolved || state === 'pending',
    unresolved || state === 'pending',
    JSON.stringify([observation, review?.intent.idempotencyKey, intent?.idempotencyKey, state]),
    () => {
      clearReview();
      setIntent(null);
      intentRef.current = null;
    },
    retire,
  );

  async function begin(action: 'publish' | 'withdraw', event: ReactMouseEvent<HTMLButtonElement>) {
    if (blocked || unresolved || reading || needsRead || admission !== 'available') return;
    if (
      action === 'withdraw' ? head.publicationId === null : previewAdmission !== 'available' || previewRequest.current
    )
      return;
    const request = requestPresentation(event, 'review');
    opener.current = request ? { element: request.owner, source: request.source } : null;
    setState('idle');
    if (typeof readResult !== 'string') setReadState('idle');
    resetPreview();
    if (action === 'withdraw') {
      setReview({
        kind: 'withdraw',
        source: presentationSource.current,
        intent: reviewKnowledgePublication(head, binding, action).intent,
      });
      return;
    }

    setReview(null);
    const source = previewSource.current;
    const preview = operations.preview;
    if (!preview) {
      setPreviewState({ source, state: 'unavailable' });
      return;
    }
    const attempt = { source };
    previewRequest.current = attempt;
    setPreviewState({ source, state: 'loading' });
    let result: KnowledgePublicationPreviewResult;
    try {
      result = await preview(
        {
          notebookId: head.notebookId,
          documentId: head.documentId,
          revisionId: head.revisionId,
          expectedHeadRevisionId: head.revisionId,
          expectedPublicationId: head.publicationId,
        },
        { viewer: binding.viewer, csrfToken: binding.csrfToken },
      );
    } catch {
      result = { state: 'unavailable' };
    }
    if (!active.current || previewRequest.current !== attempt || previewSource.current !== source) return;
    previewRequest.current = null;
    if (result.state === 'retired' || result.state === 'signed-out') {
      cancelPresentation();
      setPreviewState(null);
      onRetire(result.state);
      return;
    }
    if (result.state !== 'ready') {
      setPreviewState({ source, state: result.state });
      if (result.state === 'conflict' || result.state === 'not-found') {
        setReceipt(null);
        setReadState('idle');
        setNeedsRead(true);
        if (result.state === 'conflict' && !result.deferObservation) void reread();
      }
      return;
    }
    const { document, previewSha256 } = result.preview;
    if (
      document.documentId !== head.documentId ||
      document.revisionId !== head.revisionId ||
      (head.sha256 !== undefined && document.sourceSha256 !== head.sha256) ||
      (head.placement !== undefined && document.subjectId !== head.placement.notebookSubjectId) ||
      !knowledgePublicationDigest.test(previewSha256)
    ) {
      setPreviewState({ source, state: 'unavailable' });
      return;
    }
    const { intent } = reviewKnowledgePublication(head, binding, action, previewSha256);
    setPreviewState(null);
    setReview({ kind: 'publish', source, document, intent });
  }

  async function reread(acknowledged?: KnowledgePublicationReceipt, event?: ReactMouseEvent<HTMLButtonElement>) {
    if (!active.current) return;
    if (event) requestPresentation(event, 'read');
    opener.current = null;
    resetPreview();
    const sequence = ++readSequence.current;
    setReading(true);
    setReadState('preparing');
    setReview(null);
    try {
      const result = await readWithin(
        () =>
          operations.read(
            { notebookId: head.notebookId, documentId: head.documentId },
            { viewer: binding.viewer, csrfToken: binding.csrfToken },
          ),
        undefined,
        20_000,
      );
      if (!active.current || sequence !== readSequence.current) return;
      if (
        result.state === 'ready' &&
        result.viewer === binding.viewer &&
        result.csrfToken === binding.csrfToken &&
        result.head.accountId === binding.viewer &&
        result.head.documentId === head.documentId &&
        result.head.notebookId === head.notebookId
      ) {
        // A replay can acknowledge an older selection even when the private observation did not change.
        setReceipt((previous) =>
          previous && previous.value.publicationId === result.head.publicationId
            ? { value: previous.value, before: null }
            : null,
        );
        onObservation(result.head, {
          viewer: result.viewer,
          csrfToken: result.csrfToken,
          credential: result.credential,
        });
        setNeedsRead(false);
        const { revisionId, publicationId } = result.head;
        if (acknowledged) {
          setReadState(publicationId === acknowledged.publicationId ? 'observed' : 'changed');
        } else {
          setReadState({
            revisionId,
            publicationId,
            state: revisionId === head.revisionId && publicationId === head.publicationId ? 'unchanged' : 'changed',
          });
        }
        // A read never settles an uncertain command or supplies its acknowledgement.
        if (!intentRef.current) setState('idle');
      } else {
        const failure = result.state === 'ready' ? 'retired' : result.state;
        setReadState(failure);
        setNeedsRead(true);
        if (failure === 'retired' || failure === 'signed-out' || failure === 'denied') {
          cancelPresentation();
          onRetire(failure);
        }
        if (failure === 'not-found') setReceipt(null);
      }
    } catch {
      if (active.current && sequence === readSequence.current) {
        setReadState('unavailable');
        setNeedsRead(true);
      }
    } finally {
      if (active.current && sequence === readSequence.current) setReading(false);
    }
  }

  async function submit(replay: boolean, event: ReactMouseEvent<HTMLButtonElement>) {
    if (!active.current || commandBusy.current || reading || admission !== 'available' || blocked) return;
    const selected = replay ? intentRef.current : currentReview?.intent;
    if (!selected || (!replay && needsRead)) return;
    requestPresentation(event, 'command');
    const before = replay ? null : latestObservation.current;
    intentRef.current = selected;
    setIntent(selected);
    commandBusy.current = true;
    setReadState('idle');
    setState('pending');
    setReview(null);
    opener.current = null;
    // Starting an update or withdrawal retires the previous current-publication links.
    setReceipt(null);
    try {
      const result = await operations.selectPublication(selected);
      if (!active.current) return;
      if (result.state === 'acknowledged') {
        setReceipt({ value: result.receipt, before });
        setState('acknowledged');
        setIntent(null);
        intentRef.current = null;
        setNeedsRead(true);
        void reread(result.receipt);
      } else {
        setState(result.state);
        if (result.state === 'conflict') {
          setIntent(null);
          intentRef.current = null;
          setNeedsRead(true);
          setReadState('idle');
        }
        if ((result.state === 'conflict' || result.state === 'uncertain') && !result.deferObservation) {
          void reread();
        }
        if (result.state === 'not-found') {
          setIntent(null);
          intentRef.current = null;
          setNeedsRead(true);
        }
        if (result.state === 'retired' || result.state === 'signed-out' || result.state === 'denied') {
          cancelPresentation();
          onRetire(result.state);
        }
      }
    } catch {
      if (active.current) {
        setState('uncertain');
        void reread();
      }
    } finally {
      commandBusy.current = false;
    }
  }

  const withdrawing = intent?.revisionId === null;
  const failureText = (failure: string, preview = false) => {
    switch (failure) {
      case 'conflict':
        return m.knowledge_publication_conflict({}, options);
      case 'uncertain':
        return withdrawing
          ? m.knowledge_publication_withdraw_uncertain({}, options)
          : m.knowledge_publication_uncertain({}, options);
      case 'not-found':
        return m.knowledge_private_not_found({}, options);
      case 'denied':
        return preview
          ? m.knowledge_publication_preview_denied({}, options)
          : m.knowledge_publication_denied({}, options);
      case 'unknown':
      case 'preparing':
        return m.knowledge_private_preparing({}, options);
      default:
        return withdrawing
          ? m.knowledge_publication_withdraw_unavailable({}, options)
          : m.knowledge_publication_unavailable({}, options);
    }
  };
  const canReview = admission === 'available' && !blocked && !unresolved && !reading && !needsRead;
  const reviewDocument = currentReview?.kind === 'publish' ? currentReview.document : null;
  const compare =
    canReview &&
    currentReview?.kind === 'publish' &&
    head.accountId === viewer &&
    head.publicationId &&
    publishedId === head.publicationId &&
    publishedRevisionId &&
    operations.preview
      ? { review: currentReview, revision: publishedRevisionId, preview: operations.preview }
      : null;
  const comparing = compare && comparison === compare.review;
  useLayoutEffect(() => {
    const destination = returnReference.current;
    returnReference.current = null;
    if (!destination || destination.review !== currentReview || comparing) return;
    const rows = previewBody.current?.querySelectorAll<HTMLElement>('[data-reference-id]');
    const row = rows && Array.from(rows).find((item) => item.dataset.referenceId === destination.id);
    const target = row ?? comparisonButton.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'center' });
  }, [comparing, currentReview]);
  const reviewSubjects = reviewDocument ? [...new Set([reviewDocument.subjectId, ...reviewDocument.subjectIds])] : [];
  const failure = !['idle', 'pending', 'acknowledged'].includes(state);
  const commandMessage =
    state === 'pending'
      ? withdrawing
        ? m.knowledge_publication_withdraw_pending({}, options)
        : m.knowledge_publication_pending({}, options)
      : failure
        ? failureText(state)
        : currentReceipt
          ? currentReceipt.publicationId === null
            ? m.knowledge_publication_withdrawn({}, options)
            : m.knowledge_publication_acknowledged({}, options)
          : null;
  const readMessage =
    intent && (readState === 'changed' || readState === 'unchanged')
      ? head.publicationId
        ? m.knowledge_workspace_publication_selected({}, options)
        : m.knowledge_publication_no_selection({}, options)
      : readState === 'preview-denied'
        ? m.knowledge_publication_preview_denied({}, options)
        : readState === 'preparing'
          ? m.knowledge_private_readback({}, options)
          : readState === 'observed' && currentReceipt?.publicationId
            ? m.knowledge_publication_observed({}, options)
            : readState === 'changed'
              ? m.knowledge_publication_changed({}, options)
              : readState === 'unchanged'
                ? m.knowledge_publication_unchanged({}, options)
                : readState === 'unavailable'
                  ? m.knowledge_publication_check_failed({}, options)
                  : ['not-found', 'denied'].includes(readState)
                    ? failureText(readState)
                    : null;
  const readFailed = ['preview-denied', 'unavailable', 'not-found', 'denied'].includes(readState);
  const showCheck = needsRead || !!currentReview || currentPreview === 'loading' || (!!intent && readState === 'idle');
  const check = !reading && state !== 'pending' && (
    <Button
      type="button"
      variant="outline"
      className={control}
      disabled={blocked}
      onClick={(event) => void reread(undefined, event)}
    >
      {m.knowledge_publication_reread({}, options)}
    </Button>
  );
  return (
    <section
      id="knowledge-publication"
      className="min-w-0 scroll-mt-6 space-y-5 border-t border-border pt-6"
      aria-labelledby={headingId}
    >
      <h2
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="text-lg font-semibold leading-snug focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {m.knowledge_publication_heading({}, options)}
      </h2>
      {admission === 'available' ? (
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {m.knowledge_publication_intro({}, options)}
        </p>
      ) : (
        <p role="status">{failureText(admission)}</p>
      )}
      <p
        ref={savedSourceRef}
        tabIndex={-1}
        className="text-xl font-semibold leading-snug focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {head.title}
      </p>
      {commandMessage || readMessage ? (
        <div
          ref={feedbackRef}
          tabIndex={-1}
          className="space-y-2 text-sm leading-relaxed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {commandMessage && <p role={failure ? 'alert' : 'status'}>{commandMessage}</p>}
          {readMessage && <p role={readFailed ? 'alert' : 'status'}>{readMessage}</p>}
        </div>
      ) : null}
      {publishedId !== null && publishedRevisionId === null ? (
        <p className="text-sm font-medium">{m.knowledge_workspace_publication_selected({}, options)}</p>
      ) : null}
      {publishedId !== null && publishedRevisionId !== null ? (
        <div className="min-w-0 space-y-3">
          <KnowledgeDetails label={m.knowledge_publication_details({}, options)}>
            <dl className="grid gap-3 sm:grid-cols-2">
              <KnowledgeIdentity
                locale={locale}
                label={m.knowledge_publication_identity({}, options)}
                value={publishedId}
              />
              <KnowledgeIdentity
                locale={locale}
                label={m.knowledge_publication_revision({}, options)}
                value={publishedRevisionId}
              />
            </dl>
          </KnowledgeDetails>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {m.knowledge_publication_public_admission({}, options)}
          </p>
          <nav
            className="flex min-w-0 flex-wrap gap-x-6 gap-y-2"
            aria-label={m.knowledge_publication_links({}, options)}
          >
            <KnowledgePublicationReaderLink
              address={{ notebookId: head.notebookId, documentId }}
              locale={locale}
              revisionId={publishedRevisionId}
            >
              {m.knowledge_publication_exact({}, options)}
            </KnowledgePublicationReaderLink>
            <KnowledgePublicationReaderLink address={{ notebookId: head.notebookId, documentId }} locale={locale}>
              {m.knowledge_publication_live({}, options)}
            </KnowledgePublicationReaderLink>
            <a
              href={startSeriesHref(locale, documentId, publishedRevisionId, publishedId)}
              target="_blank"
              rel="noreferrer"
              className={link}
            >
              {m.knowledge_series_start({}, options)}
            </a>
          </nav>
          {head.revisionId !== publishedRevisionId ? (
            <p role="status">{m.knowledge_publication_new_draft({}, options)}</p>
          ) : null}
        </div>
      ) : null}
      {intent ? (
        <div className="min-w-0 space-y-3">
          <Button
            type="button"
            className={control}
            disabled={state === 'pending' || reading || blocked || admission !== 'available'}
            onClick={(event) => void submit(true, event)}
          >
            {withdrawing
              ? m.knowledge_publication_withdraw_replay({}, options)
              : m.knowledge_publication_replay({}, options)}
          </Button>
          <KnowledgeDetails label={m.knowledge_workspace_details({}, options)}>
            <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
              <KnowledgeIdentity
                locale={locale}
                label={m.knowledge_private_document_id({}, options)}
                value={intent.documentId}
              />
              <KnowledgeIdentity
                locale={locale}
                label={m.knowledge_workspace_saved({}, options)}
                value={intent.expectedHeadRevisionId}
              />
              <KnowledgeIdentity
                locale={locale}
                label={m.knowledge_publication_identity({}, options)}
                value={intent.expectedPublicationId}
              />
              <KnowledgeIdentity
                locale={locale}
                label={m.knowledge_private_revision({}, options)}
                value={intent.revisionId}
              />
            </dl>
          </KnowledgeDetails>
        </div>
      ) : null}
      <KnowledgeDetails label={m.knowledge_workspace_saved({}, options)}>
        <dl className="grid gap-4 sm:grid-cols-2">
          <KnowledgeIdentity
            locale={locale}
            label={m.knowledge_private_revision({}, options)}
            value={head.revisionId}
          />
          <KnowledgeIdentity
            locale={locale}
            label={m.knowledge_publication_identity({}, options)}
            value={head.publicationId}
          />
        </dl>
        {!showCheck && check}
      </KnowledgeDetails>
      <div className="flex min-w-0 flex-wrap gap-3">
        <Button
          type="button"
          variant={currentReview || unresolved ? 'outline' : 'default'}
          className={control}
          disabled={!canReview || previewAdmission !== 'available' || currentPreview === 'loading'}
          onClick={(event) => void begin('publish', event)}
        >
          {m.knowledge_publication_review({}, options)}
        </Button>
        {head.publicationId !== null ? (
          <Button
            type="button"
            variant="outline"
            className={control}
            disabled={!canReview}
            onClick={(event) => void begin('withdraw', event)}
          >
            {m.knowledge_publication_withdraw_review({}, options)}
          </Button>
        ) : null}
        {showCheck && check}
      </div>
      {admission === 'available' && previewAdmission !== 'available' ? (
        <p role="status">
          {previewAdmission === 'unavailable'
            ? m.knowledge_publication_preview_unavailable({}, options)
            : failureText(previewAdmission, true)}
        </p>
      ) : null}
      {currentPreview === 'loading' ? (
        <p role="status">{m.knowledge_publication_preview_loading({}, options)}</p>
      ) : currentPreview ? (
        <p role="alert">
          {currentPreview === 'unavailable'
            ? m.knowledge_publication_preview_unavailable({}, options)
            : failureText(currentPreview, true)}
        </p>
      ) : null}
      {review && !currentReview ? <p role="status">{m.knowledge_publication_changed({}, options)}</p> : null}
      {currentReview ? (
        <section className="min-w-0 space-y-4 border-t border-border pt-5" aria-labelledby={reviewId}>
          <h3
            id={reviewId}
            ref={reviewHeadingRef}
            tabIndex={-1}
            className="text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {currentReview.kind === 'withdraw'
              ? m.knowledge_publication_withdraw_review({}, options)
              : m.knowledge_publication_review({}, options)}
          </h3>
          {reviewDocument ? (
            <>
              <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
                {m.knowledge_publication_private_review({}, options)}
              </p>
              {compare && (
                <Button
                  ref={comparisonButton}
                  type="button"
                  variant="outline"
                  className={control}
                  aria-expanded={!!comparing}
                  onClick={() => {
                    setComparison(comparing ? null : compare.review);
                    comparisonButton.current?.scrollIntoView({ block: 'start' });
                  }}
                >
                  {comparing ? m.guide_close_compare({}, options) : m.knowledge_public_compare({}, options)}
                </Button>
              )}
              {!comparing && <p className="text-xl font-semibold leading-snug">{reviewDocument.title}</p>}
            </>
          ) : null}
          {comparing ? (
            <PublicationComparison
              key={compare.review.intent.idempotencyKey}
              review={compare.review}
              revision={compare.revision}
              notebookId={head.notebookId}
              locale={locale}
              readPublic={operations.readPublic}
              preview={compare.preview}
              onClose={(id) => {
                setComparison(null);
                if (id !== undefined) {
                  returnReference.current = { review: currentReview, id };
                  return;
                }
                comparisonButton.current?.focus();
                comparisonButton.current?.scrollIntoView({ block: 'center' });
              }}
              onFailure={(reason) => {
                clearReview();
                setReceipt(null);
                setObservedSelection(null);
                if (reason === 'retired' || reason === 'signed-out') {
                  onRetire(reason);
                  return;
                }
                if (comparisonButton.current) presentWhileFocused(comparisonButton.current, 'read', null);
                setNeedsRead(true);
                setReadState(reason === 'denied' ? 'preview-denied' : reason);
                if (reason === 'changed') void reread();
              }}
            />
          ) : (
            <>
              {currentReview.kind === 'withdraw' ? (
                <div className="max-w-prose space-y-2">
                  <p>{m.knowledge_publication_withdraw_scope({}, options)}</p>
                  <p>{m.knowledge_publication_withdraw_citations({}, options)}</p>
                  <p>{m.knowledge_series_withdraw({}, options)}</p>
                </div>
              ) : (
                <div ref={previewBody} className="min-w-0 max-w-prose border-t border-border pt-4">
                  <KnowledgeReferenceBody
                    openInNewTab
                    document={currentReview.document.body}
                    references={currentReview.document.references}
                    locale={locale}
                    mediaSelection={knowledgeAuthoringImageSelection({
                      documentId: currentReview.document.documentId,
                      revisionId: currentReview.document.revisionId,
                      sha256: currentReview.document.sourceSha256,
                    })}
                    inspectable="facts"
                  />
                  {currentReview.document.provenance ? (
                    <KnowledgeReuseProvenance
                      openInNewTab
                      provenance={currentReview.document.provenance}
                      locale={locale}
                    />
                  ) : null}
                </div>
              )}
              {reviewDocument && (
                <div className="min-w-0 space-y-3">
                  <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
                    <KnowledgeValue
                      label={m.knowledge_private_language({}, options)}
                      value={reviewDocument.language ?? '—'}
                    />
                    <KnowledgeValue label={m.knowledge_private_licence({}, options)} value={reviewDocument.licence} />
                  </dl>
                  <PublicationSubjects key={currentReview.intent.idempotencyKey} ids={reviewSubjects} locale={locale} />
                </div>
              )}
              <KnowledgeDetails label={m.knowledge_workspace_details({}, options)}>
                <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
                  <KnowledgeIdentity
                    locale={locale}
                    label={m.knowledge_private_document_id({}, options)}
                    value={currentReview.intent.documentId}
                  />
                  <KnowledgeIdentity
                    locale={locale}
                    label={m.knowledge_workspace_saved({}, options)}
                    value={currentReview.intent.expectedHeadRevisionId}
                  />
                  <KnowledgeIdentity
                    locale={locale}
                    label={m.knowledge_publication_identity({}, options)}
                    value={currentReview.intent.expectedPublicationId}
                  />
                  {reviewDocument ? (
                    <KnowledgeIdentity
                      locale={locale}
                      label={m.knowledge_private_revision({}, options)}
                      value={reviewDocument.revisionId}
                    />
                  ) : (
                    <KnowledgeIdentity
                      locale={locale}
                      label={m.knowledge_publication_revision({}, options)}
                      value={publishedRevisionId}
                      fallback={m.knowledge_publication_revision_unverified({}, options)}
                    />
                  )}
                </dl>
              </KnowledgeDetails>
              <div className="flex min-w-0 flex-wrap gap-3">
                <Button
                  type="button"
                  variant={currentReview.kind === 'withdraw' ? 'destructive' : 'default'}
                  className={control}
                  disabled={!canReview}
                  onClick={(event) => void submit(false, event)}
                >
                  {currentReview.kind === 'withdraw'
                    ? m.knowledge_publication_confirm_withdraw({}, options)
                    : m.knowledge_publication_confirm({}, options)}
                </Button>
                <Button type="button" variant="outline" className={control} onClick={(event) => clearReview(event)}>
                  {m.editor_cancel({}, options)}
                </Button>
              </div>
            </>
          )}
        </section>
      ) : null}
    </section>
  );
}

function isVisibleFocusTarget(target: HTMLElement | null): target is HTMLElement {
  if (!target || !target.isConnected) return false;
  if (target.getClientRects().length === 0 || target.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  if ('disabled' in target && Boolean((target as HTMLButtonElement).disabled)) return false;
  const visibility = target.ownerDocument.defaultView?.getComputedStyle(target).visibility;
  return visibility !== 'hidden' && visibility !== 'collapse';
}
