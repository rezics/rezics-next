import { readSparseWindows } from '../../search/read-sparse-windows';
import type { CursorHistory } from '../../search/visited-pages';
import { IdentifierDetail } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import { ArrowLeft, Link2 } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { CandidateValue } from '../pages/scalar-value';
import { ViewHeading } from '../pages/view-heading';
import { PlainLink, type PageLink, type Snak } from '../pages/shared';
import { candidateContext } from '../../subject/candidates';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { m } from '../../paraglide/messages.js';
import { matchesValueRevision, type ValuePage, type ValueRead, type ValueTransport } from './value-explanation';
import { subjectRevisionHref } from './subject-changes-navigation';
import { WikiCitation } from './wiki-citation';
import { ChangeExplanation } from './subject-changes-explanation';
import { useValueEvidence } from './value-evidence';
import { useEvidenceFocus } from './source-field-index';
import { contextHref } from '../pages/context-navigation';

type ValueActionKind = 'more' | 'retry' | 'reload';
type ValueAction = { kind: ValueActionKind; source: HTMLButtonElement; keyboard: boolean; token?: number };
type ValueActionResult = { token: number; reading: unknown; result: ValueRead };
type PendingValueAction = ValueAction & { token: number; document: Document; retired: boolean; cancel: () => void };

const useFocusLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

function Part({ snak, page, locale, citation }: { snak: Snak; page: ValuePage; locale: string; citation?: boolean }) {
  const value = <ExplanationValue snak={snak} page={page} locale={locale} />;
  const label = page.labels[snak.property.id];
  return (
    <div className="min-w-0 max-w-full space-y-1 whitespace-normal [overflow-wrap:anywhere]">
      <p lang={label?.lang} className="text-sm text-muted-foreground">
        {label?.text || m.subject_value_unlabelled({}, { locale: locale as never })}
      </p>
      {citation ? (
        <WikiCitation snak={snak} locale={locale}>
          {value}
        </WikiCitation>
      ) : (
        value
      )}
    </div>
  );
}

/** An item ID in a disclosed assertion is not disclosure of the target's destination. */
function ExplanationValue({ snak, page, locale }: { snak: Snak & { id?: string }; page: ValuePage; locale: string }) {
  if (snak.property.data_type === 'wikibase-item' && snak.value.type === 'value') {
    const target = snak.value.content;
    const summary =
      typeof target === 'string' && Object.hasOwn(page.related, target) ? page.related[target] : undefined;
    if (!summary || !('labels' in summary))
      return <span>{m.candidate_value_unavailable({}, { locale: locale as never })}</span>;
  }
  return (
    <CandidateValue snak={snak} related={page.related} subject={page.id} documents={page.documents} locale={locale} />
  );
}

function CopyPublicFactLink({
  href,
  locale,
  isCurrent,
  busy,
}: {
  href: string;
  locale: string;
  isCurrent: () => boolean;
  busy: boolean;
}) {
  const [outcome, setOutcome] = useState<'pending' | 'copied' | 'failed'>();
  const pending = useRef(false);
  const o = { locale: locale as never };
  async function copy({ currentTarget: button }: MouseEvent<HTMLButtonElement>) {
    const view = button.ownerDocument.defaultView;
    if (pending.current || busy || !view || !button.isConnected || !isCurrent()) return;
    pending.current = true;
    setOutcome('pending');
    let result: 'copied' | 'failed';
    try {
      await view.navigator.clipboard.writeText(new URL(href, view.location.origin).href);
      result = 'copied';
    } catch {
      result = 'failed';
    }
    pending.current = false;
    if (button.isConnected && isCurrent()) setOutcome(result);
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        className="ui-control"
        type="button"
        variant="outline"
        disabled={busy}
        aria-disabled={outcome === 'pending'}
        onClick={copy}
      >
        {m.value_copy_public_link({}, o)}
      </Button>
      <p role="status" className="text-sm text-muted-foreground">
        {outcome === 'copied'
          ? m.value_public_link_copied({}, o)
          : outcome === 'failed'
            ? m.value_public_link_copy_failed({}, o)
            : null}
      </p>
    </div>
  );
}

/** Read-only explanation of one native selected statement, using the ordinary value renderer. */
export function ValueExplanationPage({
  result,
  locale,
  busy = false,
  following = false,
  onMore,
  onReload,
  onRetry,
  reloadFromFirstPage = false,
  actionResult,
  reading,
  isCurrent = () => true,
  copyIsCurrent = isCurrent,
  embedded,
  link: Link = PlainLink,
}: {
  embedded?: boolean | undefined;
  link?: PageLink | undefined;
  result?: ValueRead | undefined;
  locale: string;
  busy?: boolean;
  following?: boolean;
  onMore?: (cursor: string, action: ValueAction) => void;
  onReload?: (action: ValueAction) => void;
  onRetry?: ((action: ValueAction) => void) | undefined;
  reloadFromFirstPage?: boolean;
  actionResult?: ValueActionResult | undefined;
  reading?: unknown;
  isCurrent?: () => boolean;
  copyIsCurrent?: () => boolean;
}) {
  const headingId = useId();
  const explanationHeading = useRef<HTMLHeadingElement>(null);
  const pendingAction = useRef<PendingValueAction | null>(null);
  function clearPendingAction() {
    pendingAction.current?.cancel();
  }
  function actionIsMeaningful(action: PendingValueAction) {
    const source = action.source;
    return (
      !action.retired &&
      source.isConnected &&
      source.dataset.valueAction === action.kind &&
      !source.matches(':disabled') &&
      !source.closest('[hidden], [inert], [aria-hidden="true"]')
    );
  }
  function beginAction(action: ValueAction, token: number | undefined) {
    clearPendingAction();
    if (!action.keyboard || token === undefined) return;
    const document = action.source.ownerDocument;
    const request: PendingValueAction = {
      ...action,
      token,
      document,
      retired: false,
      cancel() {
        document.removeEventListener('focusin', moved, true);
        document.removeEventListener('pointerdown', cancel, true);
        document.removeEventListener('keydown', tabbed, true);
        document.defaultView?.removeEventListener('blur', cancel);
        if (pendingAction.current === request) pendingAction.current = null;
      },
    };
    function moved(event: FocusEvent) {
      const target = event.target;
      if (target === action.source) return;
      if (
        (target === document.body || target === document.documentElement) &&
        (!action.source.isConnected || action.source.matches(':disabled'))
      )
        return;
      request.cancel();
    }
    function cancel() {
      request.cancel();
    }
    function tabbed(event: KeyboardEvent) {
      if (event.key === 'Tab') request.cancel();
    }
    document.addEventListener('focusin', moved, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('keydown', tabbed, true);
    document.defaultView?.addEventListener('blur', cancel);
    pendingAction.current = request;
  }
  useEffect(() => () => clearPendingAction(), []);
  useFocusLayoutEffect(() => {
    const action = pendingAction.current;
    if (action && (!action.source.isConnected || action.source.dataset.valueAction !== action.kind)) {
      action.retired = true;
    }
  }, [busy, result, onMore, onReload, onRetry]);
  const o = { locale: locale as never };
  const page = result?.kind === 'ready' ? result.page : undefined;
  const contextLabel = page?.realmTitle
    ? m.subject_context_selected({ title: page.realmTitle }, o)
    : page?.context === candidateContext
      ? m.context_global({}, o)
      : m.context_unnamed({}, o);
  const statement = page?.statement;
  const competition = page?.competition;
  const change = page?.change;
  const detail =
    page && statement && change?.kind === 'ready' && matchesValueRevision(page, statement, change.detail)
      ? change.detail
      : undefined;
  const revisionHref =
    page && detail && detail.summary.kind !== 'limited' && !busy && isCurrent() && copyIsCurrent()
      ? subjectRevisionHref(page, locale, detail)
      : undefined;
  function guardRevision(event: MouseEvent<HTMLAnchorElement>) {
    if (!event.currentTarget.isConnected || !isCurrent() || !copyIsCurrent()) event.preventDefault();
  }
  const evidence = useValueEvidence(embedded ? undefined : page, locale);
  const citationsId = `${headingId}-citations`;
  useEvidenceFocus(evidence.returning && statement && !actionResult ? citationsId : undefined);
  useFocusLayoutEffect(() => {
    const action = pendingAction.current;
    if (
      !action ||
      busy ||
      !actionResult ||
      actionResult?.token !== action.token ||
      actionResult.result !== result ||
      actionResult.reading !== reading
    )
      return;
    if (!isCurrent()) {
      action.cancel();
      return;
    }
    const active = action.document.activeElement;
    if (active !== action.source && active !== action.document.body && active !== action.document.documentElement) {
      action.cancel();
      return;
    }
    if (actionIsMeaningful(action)) {
      if (active !== action.source) action.source.focus();
    } else {
      explanationHeading.current?.focus();
    }
    action.cancel();
  }, [actionResult, busy, isCurrent, reading, result]);

  function activate(event: MouseEvent<HTMLButtonElement>, kind: ValueActionKind, run: (action: ValueAction) => void) {
    const source = event.currentTarget;
    const action: ValueAction = {
      kind,
      source,
      keyboard: event.detail === 0 && source.ownerDocument.activeElement === source,
    };
    run(action);
    beginAction(action, action.token);
  }
  return (
    <article
      className={`mx-auto flex w-full min-w-0 flex-col gap-5 whitespace-normal ${embedded ? 'max-w-3xl' : 'max-w-5xl'} [overflow-wrap:anywhere] [&_a]:inline-flex [&_a]:min-h-11 [&_a]:max-w-full [&_a]:items-center [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring [&_pre]:max-w-full [&_pre]:whitespace-pre-wrap`}
      aria-busy={busy}
      data-slot="value-explanation"
    >
      {page && !embedded && (
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          <a
            href={contextHref(page.href, page.realm)}
            lang={page.title.lang}
            className="inline-flex max-w-full items-center gap-2 text-base font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
            {page.title.text || m.subject_value_unlabelled({}, o)}
          </a>
          {page.typeLabel.text && (
            <p lang={page.typeLabel.lang} className="text-sm text-muted-foreground">
              {page.typeLabel.text}
            </p>
          )}
          {page.edition && <p className="w-full text-sm font-medium wrap-anywhere">{page.edition}</p>}
        </div>
      )}
      {embedded ? (
        <h3
          ref={explanationHeading}
          tabIndex={-1}
          className="text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.value_why({}, o)}
        </h3>
      ) : (
        <ViewHeading
          label={m.value_why({}, o)}
          headingRef={explanationHeading}
          headingTabIndex={actionResult ? -1 : undefined}
          headingClassName="font-sans focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        />
      )}
      {!result ? (
        <p role="status">{m.candidate_loading({}, o)}</p>
      ) : result.kind !== 'ready' ? (
        <p role="alert">
          {result.kind === 'denied'
            ? m.value_denied({}, o)
            : result.kind === 'missing'
              ? m.value_missing({}, o)
              : result.kind === 'invalid'
                ? m.value_invalid({}, o)
                : m.value_error({}, o)}
        </p>
      ) : null}
      {page && (
        <>
          {statement ? (
            <div
              className={
                embedded
                  ? 'grid min-w-0 gap-6'
                  : 'grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-10'
              }
            >
              <div className="min-w-0 space-y-6">
                <section className="min-w-0" aria-labelledby={`${headingId}-selected`}>
                  <ContentItemFrame as="div" className="min-w-0 space-y-3 border-t border-border pt-5">
                    <ContentItemHeading
                      id={`${headingId}-selected`}
                      lang={page.propertyLabel.lang}
                      className="text-xl leading-snug font-semibold"
                    >
                      {page.propertyLabel.text || m.subject_value_unlabelled({}, o)}
                    </ContentItemHeading>
                    <div data-content-item-slot="preview" className="min-w-0 text-xl leading-relaxed sm:text-2xl">
                      <ExplanationValue snak={statement} page={page} locale={locale} />
                    </div>
                    {page.context === candidateContext && page.publicFactHref && (
                      <CopyPublicFactLink
                        key={JSON.stringify([page.publicFactHref, statement.rezics.release, statement.rezics.revision])}
                        href={page.publicFactHref}
                        locale={locale}
                        isCurrent={copyIsCurrent}
                        busy={busy}
                      />
                    )}
                    {!!statement.qualifiers.length && (
                      <dl className="space-y-3">
                        <dt className="font-medium">{m.value_qualifiers({}, o)}</dt>
                        <dd className="space-y-3">
                          {statement.qualifiers.map((part, index) => (
                            <Part key={index} snak={part} page={page} locale={locale} />
                          ))}
                        </dd>
                      </dl>
                    )}
                  </ContentItemFrame>
                </section>
                <section className="min-w-0 space-y-4" aria-labelledby={citationsId}>
                  <ContentItemHeading
                    id={citationsId}
                    tabIndex={-1}
                    className="scroll-mt-32 text-xl leading-snug font-semibold focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    {m.sources_citations({}, o)}
                  </ContentItemHeading>
                  {statement.references.length ? (
                    <ol className="min-w-0 list-decimal space-y-4 ps-5 text-sm [&_a]:underline [&_a]:underline-offset-4">
                      {statement.references.map((reference, index) => (
                        <li key={index} className="min-w-0 ps-1">
                          <ContentItemFrame as="div" className="min-w-0 space-y-3 border-s-2 border-border ps-4">
                            {reference.parts.length
                              ? reference.parts.map((part, partIndex) => (
                                  <Part key={partIndex} citation snak={part} page={page} locale={locale} />
                                ))
                              : m.value_reference_unavailable({}, o)}
                          </ContentItemFrame>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p>{m.sources_no_citations({}, o)}</p>
                  )}
                  {evidence.href && (
                    <Link
                      className="text-sm font-medium text-primary underline underline-offset-4"
                      href={evidence.href}
                    >
                      {m.rwfieldwhy_open({}, o)}
                    </Link>
                  )}
                </section>
              </div>
              <div className="min-w-0 space-y-6">
                <section className="min-w-0" aria-labelledby={`${headingId}-decision`}>
                  <ContentItemFrame as="div" className="min-w-0 space-y-3 border-t border-border pt-5">
                    <ContentItemHeading id={`${headingId}-decision`} className="text-xl leading-snug font-semibold">
                      {m.value_decision({}, o)}
                    </ContentItemHeading>
                    <p role={following ? 'status' : undefined}>
                      {following
                        ? m.value_metadata_checking({}, o)
                        : competition?.kind === 'returned'
                          ? competition.decision === 'accepted'
                            ? m.value_accepted({}, o)
                            : competition.decision === 'rejected'
                              ? m.candidate_rejected_state({}, o)
                              : m.candidate_unresolved({}, o)
                          : competition?.kind === 'denied'
                            ? m.value_metadata_denied({}, o)
                            : competition?.kind === 'not-returned'
                              ? m.value_not_returned({}, o)
                              : m.value_metadata_unavailable({}, o)}
                    </p>
                    <dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-muted-foreground">{m.context_title({}, o)}</dt>
                        <dd>{contextLabel}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">{m.candidate_rank({}, o)}</dt>
                        <dd>
                          {statement.rank === 'preferred'
                            ? m.candidate_rank_preferred({}, o)
                            : m.candidate_rank_normal({}, o)}
                        </dd>
                      </div>
                    </dl>
                    {competition?.kind === 'returned' && (
                      <p>
                        {competition.adoption === 'inherit'
                          ? m.context_inherited({}, o)
                          : competition.adoption === 'replace'
                            ? m.context_replaced({}, o)
                            : competition.adoption === 'suppress'
                              ? m.context_suppressed({}, o)
                              : m.value_adoption_unavailable({}, o)}
                      </p>
                    )}
                    {!following && competition?.kind === 'not-returned' && competition.next !== null && onMore && (
                      <Button
                        variant="outline"
                        className="ui-control"
                        disabled={busy}
                        data-value-action="more"
                        onClick={(event) => activate(event, 'more', (action) => onMore(competition.next!, action))}
                      >
                        {m.value_more({}, o)}
                      </Button>
                    )}
                  </ContentItemFrame>
                </section>
                <section
                  className="min-w-0 space-y-3 border-t border-border pt-5"
                  aria-labelledby={`${headingId}-change`}
                >
                  <ContentItemHeading id={`${headingId}-change`} className="text-xl leading-snug font-semibold">
                    {m.value_change({}, o)}
                  </ContentItemHeading>
                  {detail ? (
                    <ChangeExplanation detail={detail} revision={detail.revision} locale={locale} />
                  ) : (
                    <p>{change?.kind === 'denied' ? m.changes_denied({}, o) : m.value_change_unavailable({}, o)}</p>
                  )}
                  {detail && revisionHref && (
                    <a
                      key={revisionHref}
                      href={revisionHref}
                      referrerPolicy="no-referrer"
                      className="gap-2 text-sm font-medium wrap-anywhere text-primary underline underline-offset-4"
                      onClick={guardRevision}
                      onAuxClick={guardRevision}
                      onContextMenu={guardRevision}
                    >
                      <Link2 aria-hidden="true" className="size-4 shrink-0" />
                      {m.rwhistref_link({ revision: String(detail.revision) }, o)}
                    </a>
                  )}
                </section>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {page.propertyLabel.text && (
                <ContentItemHeading lang={page.propertyLabel.lang} className="text-xl font-semibold">
                  {page.propertyLabel.text}
                </ContentItemHeading>
              )}
              <p role="status">
                {page.absence === 'unresolved'
                  ? m.context_unresolved({}, o)
                  : page.absence === 'suppressed'
                    ? m.context_suppressed({}, o)
                    : page.absence === 'withheld'
                      ? m.value_withheld({}, o)
                      : m.value_not_selected({}, o)}
              </p>
              <p className="text-sm">
                {m.context_title({}, o)}: {contextLabel}
              </p>
            </div>
          )}
          <nav
            aria-label={m.value_why({}, o)}
            className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 border-t border-border pt-3 text-sm [&_a]:min-h-11 text-primary [&_a]:inline-flex [&_a]:max-w-full [&_a]:items-center [&_a]:underline [&_a]:underline-offset-4 [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-ring"
          >
            <Link href={contextHref(page.href, page.realm)}>{m.changes_current({}, o)}</Link>
            {!evidence.href && (
              <Link href={contextHref(`${page.href}/sources`, page.realm ?? evidence.realm)}>
                {m.subject_sources({}, o)}
              </Link>
            )}
            {!page.realm && <Link href={`${page.href}/changes`}>{m.changes_title({}, o)}</Link>}
            {page.reviewHref && <Link href={page.reviewHref}>{m.sources_compare({}, o)}</Link>}
          </nav>
          <ResourceDetails label={m.catalogue_technical_details({}, o)} locale={locale}>
            <dl className="mt-4 space-y-3 [&_dd]:break-all [&_dd]:font-mono [&_dd]:text-xs">
              <IdentifierDetail label={m.creator_editions_subject({}, o)} value={page.id} locale={locale} />
              <IdentifierDetail label={m.context_title({}, o)} value={page.context} locale={locale} />
              {statement && (
                <>
                  <IdentifierDetail label={m.catalogue_statement_id({}, o)} value={statement.id} locale={locale} />
                  <IdentifierDetail
                    label={
                      page.propertyLabel.text && page.propertyLabel.text !== statement.property.id
                        ? page.propertyLabel.text
                        : m.identifiers_inspect_property({}, o)
                    }
                    value={statement.property.id}
                    locale={locale}
                  />
                  <div>
                    <dt>{m.value_proposal_revision({}, o)}</dt>
                    <dd>{m.changes_revision({ revision: String(statement.rezics.revision) }, o)}</dd>
                  </div>
                  <IdentifierDetail
                    label={m.value_proposal_release({}, o)}
                    value={statement.rezics.release}
                    locale={locale}
                  />
                </>
              )}
              {competition?.kind === 'returned' && (
                <>
                  <div>
                    <dt>{m.value_decision({}, o)}</dt>
                    <dd>{m.value_candidate_revision({ revision: String(competition.revision) }, o)}</dd>
                  </div>
                  {competition.release !== statement?.rezics.release && (
                    <IdentifierDetail
                      label={m.value_decision({}, o) + ' · ' + m.value_proposal_release({}, o)}
                      value={competition.release}
                      locale={locale}
                    />
                  )}
                </>
              )}
            </dl>
          </ResourceDetails>
        </>
      )}
      {(onReload || onRetry) && (
        <div className="flex flex-wrap gap-3">
          {onRetry && (
            <Button
              variant="outline"
              className="ui-control"
              disabled={busy}
              data-value-action="retry"
              onClick={(event) => activate(event, 'retry', onRetry)}
            >
              {m.value_retry({}, o)}
            </Button>
          )}
          {onReload && (
            <Button
              variant="outline"
              className="ui-control"
              disabled={busy}
              data-value-action="reload"
              onClick={(event) => activate(event, 'reload', onReload)}
            >
              {reloadFromFirstPage ? m.value_restart({}, o) : m.candidate_reload({}, o)}
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

type ReadingInputs = {
  embedded?: boolean | undefined;
  link?: PageLink | undefined;
  transport: ValueTransport;
  locale: string;
  initial?: ValueRead;
  /** A loader refresh starts a new read even when the native address has not changed. */
  episode?: unknown;
};
type PageRequest = { cursor: string | undefined; session: string | undefined };

function nextReview(result: ValueRead | undefined) {
  if (result?.kind !== 'ready' || !result.page.statement || result.page.realm) return null;
  const competition = result.page.competition;
  return competition?.kind === 'not-returned' ? competition.next : null;
}

function unavailable(result: ValueRead | undefined) {
  return (
    result?.kind === 'unavailable' || (result?.kind === 'ready' && result.page.competition?.kind === 'unavailable')
  );
}

/** Replaced readings and viewer/session epochs discard every held page and recovery request. */
export function ValueExplanation({ transport, locale, initial, episode = initial, embedded, link }: ReadingInputs) {
  const [reading, setReading] = useState({ transport, locale, initial, episode, seed: initial, version: 0 });
  if (
    reading.transport !== transport ||
    reading.locale !== locale ||
    reading.initial !== initial ||
    reading.episode !== episode
  ) {
    setReading({
      transport,
      locale,
      initial,
      episode,
      // An unchanged initial result belongs to the retired reading, not the replacement read.
      seed: initial !== reading.initial ? initial : undefined,
      version: reading.version + 1,
    });
  }
  const work = useCatalogueLifetime(JSON.stringify(['value-explanation', locale, reading.version]));
  return <ValueEpisode key={work.generation} {...{ transport, locale, initial: reading.seed, work, embedded, link }} />;
}

/** Reads hide the old explanation; only an unavailable read retains its exact recovery request. */
function ValueEpisode({
  transport,
  locale,
  initial,
  work,
  embedded,
  link,
}: {
  embedded?: boolean | undefined;
  link?: PageLink | undefined;
  transport: ValueTransport;
  locale: string;
  initial?: ValueRead | undefined;
  work: ReturnType<typeof useCatalogueLifetime>;
}) {
  const [result, setResult] = useState<ValueRead | undefined>(initial);
  const [busy, setBusy] = useState(false);
  const session = useRef<string | undefined>(initial?.kind === 'ready' ? initial.session : undefined);
  const [cursor, setCursor] = useState<string | undefined>();
  const [actionResult, setActionResult] = useState<ValueActionResult | undefined>();
  const [retry, setRetry] = useState<PageRequest | undefined>(() =>
    unavailable(initial) ? { cursor: undefined, session: session.current } : undefined,
  );
  const running = useRef(false);
  const generation = useRef(0);
  const history = useRef<CursorHistory | undefined>(undefined);
  const pending = useRef<AbortController | null>(null);
  function load(
    request: PageRequest = { cursor: undefined, session: session.current },
    action?: ValueAction,
    seed?: ValueRead,
  ): void {
    if (!work.active() || running.current) return;
    running.current = true;
    const version = ++generation.current;
    const controller = new AbortController();
    pending.current = controller;
    const current = () => work.active() && version === generation.current;
    if (action) action.token = version;
    setBusy(true);
    setResult(seed);
    setRetry(undefined);
    setCursor(request.cursor);
    setActionResult(undefined);
    void (async () => {
      let attempted = request;
      let continuity = request.session;
      try {
        const turn = await readSparseWindows<ValueRead>({
          cursor: request.cursor ?? null,
          signal: controller.signal,
          current,
          history: request.cursor ? history.current : undefined,
          read: async (address) => {
            attempted = { cursor: address ?? undefined, session: continuity };
            const value =
              seed && address === null
                ? seed
                : await transport(attempted.cursor, attempted.session).catch((): ValueRead => ({
                    kind: 'unavailable',
                  }));
            if (current() && value.kind === 'ready') {
              continuity = value.session ?? continuity;
              // The selected value and its sources are already useful while the review catches up.
              if (nextReview(value)) setResult(value);
            }
            return value;
          },
          next: nextReview,
        });
        if (!current()) return;
        history.current = turn.history;
        const next =
          turn.reason === 'cycle' && turn.value.kind === 'ready'
            ? { ...turn.value, page: { ...turn.value.page, competition: { kind: 'unavailable' as const } } }
            : turn.value;
        session.current = next.kind === 'ready' ? continuity : undefined;
        setCursor(attempted.cursor);
        setRetry(unavailable(next) ? { ...attempted, session: continuity } : undefined);
        setResult(next);
        if (action?.keyboard) setActionResult({ token: version, reading: work.generation, result: next });
      } catch {
        if (!current()) return;
        const failure: ValueRead = { kind: 'unavailable' };
        setCursor(attempted.cursor);
        setRetry(attempted);
        setResult(failure);
        if (action?.keyboard) setActionResult({ token: version, reading: work.generation, result: failure });
      } finally {
        if (current()) {
          setBusy(false);
          running.current = false;
        }
      }
    })();
  }
  useEffect(() => {
    if (!initial || nextReview(initial)) load(undefined, undefined, initial);
    return () => {
      generation.current++;
      pending.current?.abort();
      running.current = false;
      session.current = undefined;
    };
  }, [work]);
  // A saved control belongs to the result that offered it, including across manual reloads.
  const offered = generation.current;
  return (
    <ValueExplanationPage
      embedded={embedded}
      link={link}
      result={work.active() ? result : undefined}
      locale={locale}
      busy={busy}
      following={busy && !!nextReview(result)}
      actionResult={actionResult}
      reading={work.generation}
      isCurrent={work.active}
      copyIsCurrent={() => work.active() && offered === generation.current && !running.current}
      onMore={(cursor, action) => {
        if (offered === generation.current) load({ cursor, session: session.current }, action);
      }}
      onReload={(action) => {
        if (offered === generation.current) load(undefined, action);
      }}
      onRetry={
        retry
          ? (action) => {
              if (offered === generation.current) load(retry, action);
            }
          : undefined
      }
      reloadFromFirstPage={cursor !== undefined && (busy || !!retry || !!nextReview(result))}
    />
  );
}
