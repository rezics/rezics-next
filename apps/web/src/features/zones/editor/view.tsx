import { ChoiceField } from '@rezics/ui/choice-field';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../../resource-identifier';
import * as Dialog from '@rezics/ui/shadcn/alert-dialog';
import * as SharedSelect from '@rezics/ui/shadcn/select';
import {
  DEFAULT_ZONE_HEADER_MODE,
  MAX_ZONE_PAGES,
  ZONE_ROUTE_MAX_LENGTH,
  isZoneRoute,
  zonePageIndex,
  type ZonePage,
  type ZoneLanguage,
  UI_LOCALES,
  isZoneHeaderMode,
  pickText,
  pickZoneName,
  type CompositionDocument,
  type ZoneConfiguration,
  type ZoneImagePurpose,
} from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Input } from '@rezics/ui/shadcn/input';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel, FieldDescription } from '@rezics/ui/shadcn/field';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useBlocker, useRouter } from '@tanstack/react-router';
import { Alert, AlertTitle, AlertDescription } from '@rezics/ui/shadcn/alert';
import { m } from '../../../paraglide/messages.js';
import { ArrowRight, ArrowUp, ExternalLink } from 'lucide-react';
import { pathManagerHref } from '../../../paths/address';
import { zoneHeadline, zonePageTitle } from '../../../zones/zone-title';
import { ShareLinkField } from '../../../media/share-link-field';
import { PageHeading } from '../../../shell/page-heading';
import { ZoneLifecycleControls } from '../../catalogue/lifecycle-zone.tsx';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { SearchProgress } from '../../../search/search-window/progress';
import {
  maxPreviewChecks,
  previewDeadline,
  previewProgress,
  narrowsVisibility,
  savedReaderHref,
  type Visibility,
  type ZoneEditorSession,
} from './model';

import { useRestoreClock } from '../manage/restore-clock';
import { SiteAvatar } from '../manage/site-avatar';
import { GuideReferences } from './guide-review';
import { canCheckGuide, guestDestination, guestWording, reviewGuide, retargetLink } from './guide-links';
import { GuideAccess } from './guide-access';
import { guideConflict } from './guide-conflict';
import { DraftText, GuideConflictReview } from './guide-conflict-review';
import { guideTarget, isSimpleSite, simplePageFields } from './simple-page';
import { SimplePageFields } from './simple-page-fields';
import { PageTimeline } from './event-fields';
import { ZoneNameFields } from './name-fields';
import { PagePathFields } from './page-path-fields';
import { PagePanels } from './page-panels';
import { byRoute } from './page-paths';
import { ZoneImageField } from './image-field';
import { ZoneIntroductionFields } from './introduction-fields';
import {
  EditorFailure,
  FieldGuidanceList,
  TechnicalDetails,
  fieldGuidance,
  type CorrectionTarget,
  type FailureContext,
} from './error-guidance';
export { EditorFailure } from './error-guidance';

const CompositionEditor = lazy(() => import('./composition'));
const TextPreview = lazy(() => import('./text-preview'));
const SavedPreview = lazy(() => import('./preview'));
const actionButtonClass = 'ui-control text-start';
const noHydrationSubscription = () => () => {};

function visibilityLabel(visibility: Visibility) {
  if (visibility === 'private') return m.zones_owner_private();
  if (visibility === 'unlisted') return m.zones_owner_unlisted();
  return m.zones_owner_public();
}

function audience(visibility: Visibility) {
  if (visibility === 'private') return m.zone_editor_visibility_private();
  if (visibility === 'unlisted') return m.zone_editor_visibility_unlisted();
  return m.zone_editor_visibility_public();
}

function pageChangeSummary({ saved, draft }: { saved: ZoneConfiguration; draft: ZoneConfiguration }) {
  const previous = new Map(saved.pages.map((page) => [page.id, page]));
  const current = new Set(draft.pages.map(({ id }) => id));
  const changes = [
    [m.zone_editor_page_removed(), saved.pages.filter(({ id }) => !current.has(id))],
    [m.zone_editor_page_added(), draft.pages.filter(({ id }) => !previous.has(id))],
    [
      m.zone_editor_page_edited(),
      draft.pages.filter(
        (page) => previous.has(page.id) && JSON.stringify(previous.get(page.id)) !== JSON.stringify(page),
      ),
    ],
  ] as const;
  return changes.map(([label, pages]) =>
    pages.length ? (
      <div key={label} className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-sm wrap-anywhere">
        <strong>{label}</strong>
        {pages.map(({ id, route }) => {
          const old = previous.get(id);
          return (
            <span key={id} className="min-w-0">
              {old && old.route !== route && (
                <>
                  <bdi>/{old.route}</bdi> →{' '}
                </>
              )}
              <bdi>{route ? '/' + route : m.zone_home()}</bdi>
            </span>
          );
        })}
      </div>
    ) : null,
  );
}

function NameChanges({ saved, draft, locale }: { saved: ZoneConfiguration; draft: ZoneConfiguration; locale: string }) {
  const before = saved.primaryLanguage;
  const after = draft.primaryLanguage;
  const languages = UI_LOCALES.filter((language) => saved.labels[language] !== draft.labels[language]);
  if (before === after && !languages.length) return null;
  const display = new Intl.DisplayNames([locale], { type: 'language' });
  return (
    <div className="space-y-2 text-sm">
      <strong>{m.zones_create_names()}</strong>
      {before !== after && (
        <p>
          {m.zone_name_language()} · {display.of(after)}
        </p>
      )}
      {languages.map((language) => (
        <p key={language} className="flex flex-wrap items-center gap-2 wrap-anywhere">
          <span className="text-muted-foreground">
            {draft.labels[language]
              ? display.of(language)
              : m.zone_name_remove({ language: display.of(language) ?? language })}
          </span>
          {saved.labels[language] && (
            <del>
              <bdi lang={language}>{saved.labels[language]}</bdi>
            </del>
          )}
          {saved.labels[language] && draft.labels[language] && (
            <ArrowRight aria-hidden className="size-4 rtl:rotate-180" />
          )}
          {draft.labels[language] && (
            <bdi className="font-medium" lang={language}>
              {draft.labels[language]}
            </bdi>
          )}
        </p>
      ))}
    </div>
  );
}

export function EditorLoading() {
  return (
    <p role="status" aria-busy="true">
      {m.zone_editor_loading()}
    </p>
  );
}

function ZoneNavigationGuard({
  session,
  generation,
  dirty,
  busy,
}: {
  session: ZoneEditorSession;
  generation: number;
  dirty: boolean;
  busy: boolean;
}) {
  const router = useRouter({ warn: false });
  return router ? <RouterDepartureGuard session={session} generation={generation} dirty={dirty} busy={busy} /> : null;
}

function RouterDepartureGuard({
  session,
  generation,
  dirty,
  busy,
}: {
  session: ZoneEditorSession;
  generation: number;
  dirty: boolean;
  busy: boolean;
}) {
  const resolved = useRef(false);
  const current = () => session.isCurrent() && session.snapshot().generation === generation;
  const blocker = useBlocker({
    shouldBlockFn: () => {
      if (!current() || !session.dirty()) return false;
      resolved.current = false;
      return true;
    },
    disabled: !dirty || !current(),
    enableBeforeUnload: false,
    withResolver: true,
  });
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  useEffect(() => {
    if ((!dirty || !current()) && blocker.status === 'blocked' && !resolved.current) {
      resolved.current = true;
      blocker.reset();
    }
  }, [blocker, dirty, generation, session]);
  useEffect(
    () => () => {
      const pending = blockerRef.current;
      if (pending.status === 'blocked' && !resolved.current) {
        resolved.current = true;
        pending.reset();
      }
    },
    [],
  );

  const stay = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (blocker.status !== 'blocked' || !stay.current) return;
    const origin = stay.current.ownerDocument.activeElement;
    stay.current.focus();
    return () => {
      if (origin instanceof HTMLElement && origin.isConnected && session.isCurrent()) origin.focus();
    };
  }, [blocker.status, session]);

  function resolve(leave: boolean) {
    if (blocker.status !== 'blocked' || resolved.current) return;
    resolved.current = true;
    const latest = session.snapshot();
    if (leave && current() && !latest.busy && session.dirty()) blocker.proceed();
    else blocker.reset();
  }

  return blocker.status === 'blocked' ? (
    <section role="alert" className="mb-6 space-y-3 border-t border-border pt-4">
      <p>{m.zone_editor_leave()}</p>
      <div className="flex flex-wrap gap-2">
        <Button ref={stay} className="ui-control" onClick={() => resolve(false)}>
          {m.zone_editor_stay()}
        </Button>
        <Button className="ui-control" variant="outline" disabled={busy} onClick={() => resolve(true)}>
          {m.zone_editor_discard()}
        </Button>
      </div>
    </section>
  ) : null;
}

export function ZoneConfigurationEditor({
  session,
  locale,
  enabled = true,
  writeEnabled = enabled,
}: {
  session: ZoneEditorSession;
  locale: string;
  enabled?: boolean;
  writeEnabled?: boolean;
}) {
  const state = useSyncExternalStore(session.subscribe, session.snapshot, session.snapshot);
  const hydrated = useSyncExternalStore(
    noHydrationSubscription,
    () => true,
    () => false,
  );
  const editor = useRef<HTMLElement>(null);
  const [operation, setOperation] = useState<FailureContext>('write');
  const [focusRequest, setFocusRequest] = useState<{
    target: CorrectionTarget;
    draft: typeof state.draft;
    generation: number;
  } | null>(null);
  const [selected, setSelected] = useState(0);
  const [writingLanguage, setWritingLanguage] = useState<ZoneLanguage>();
  const [newRoute, setNewRoute] = useState('');
  const [composing, setComposing] = useState(false);
  const [block, setBlock] = useState<{ id: string; document: CompositionDocument } | null>(null);
  const reloadingPage = useRef<{ id: string | undefined; preview: boolean } | undefined>(undefined);
  const previewOrigin = useRef<HTMLElement | null>(null);
  const previewRequest = useRef<HTMLElement | null>(null);
  const lastField = useRef<HTMLElement | null>(null);
  const copyRequest = useRef(0);
  const copyTrigger = useRef<HTMLButtonElement>(null);
  const manualLink = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState<'copied' | 'failed' | null>(null);
  const [uploads, setUploads] = useState<ReadonlySet<ZoneImagePurpose>>(() => new Set());
  const { saved, draft, loaded, pendingVisibility } = state;
  useEffect(() => {
    if (!current()) return;
    const target = reloadingPage.current;
    reloadingPage.current = undefined;
    const index =
      target === undefined ? -1 : (draft?.configuration.pages.findIndex((item) => item.id === target.id) ?? -1);
    setSelected(Math.max(0, index));
    setWritingLanguage(undefined);
    if (target !== undefined) {
      editor.current
        ?.querySelector<HTMLElement>(index < 0 || !target.preview ? '#zone-pages-heading' : '#zone-preview-heading')
        ?.focus();
    }
    lastField.current = null;
    setComposing(false);
    setCopied(null);
    setFocusRequest(null);
    setUploads(new Set());
  }, [state.generation]);
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (session.dirty()) event.preventDefault();
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [session]);
  const simple = loaded.options.scopes.kind === 'deferred';
  const now = useRestoreClock(saved?.zone.deletedAt ? [saved.zone] : []);
  const dirty = session.dirty();
  const pageChanges =
    dirty && saved && draft ? pageChangeSummary({ saved: saved.configuration, draft: draft.configuration }) : null;
  const loading = !hydrated || state.busy;
  const disabled = !enabled || loading || !!state.conflict;
  const readWaiting = useRetryWait(state.readRetryAt);
  const pendingPreview = previewProgress(state.preview) ? state.preview : undefined;
  const previewAt = useMemo(() => {
    const pending = previewProgress(pendingPreview);
    return pending ? previewDeadline(pending.retryAfter) : undefined;
  }, [pendingPreview]);
  useEffect(
    () => () => {
      session.stopGuideCheck();
      session.stopPreview();
    },
    [session],
  );
  const editDisabled = disabled || !loaded.permissions.configure;
  const page = draft?.configuration.pages[selected] ?? draft?.configuration.pages[0];
  const route = page?.route ?? '';
  const pages = draft?.configuration.pages ?? [];
  const openReferences = useRef<(scope: 'fix' | 'guest') => void>(null);
  const review = useMemo(
    () => (saved && draft ? reviewGuide(saved, draft.configuration.pages, locale) : undefined),
    [saved, draft, locale],
  );
  const incoming = review?.links.filter((link) => link.target === page && link.source !== page) ?? [];
  const targetPage = guideTarget(pages);
  const fields = page && simplePageFields(page.document);
  const localized =
    fields &&
    !fields.plain &&
    (writingLanguage || fields.next || targetPage || fields.heading || fields.body || fields.timeline);
  const preferred = draft?.configuration.primaryLanguage;
  const language = localized
    ? (writingLanguage ??
      (preferred && fields.languages.includes(preferred) ? preferred : (fields.languages[0] ?? preferred)))
    : undefined;
  const previewDocument =
    page && fields?.next ? { ...page.document, content: page.document.content.slice(0, -1) } : page?.document;
  const savedPage = saved?.configuration.pages.find((item) => item.id === page?.id);
  const duplicate = (path: string) =>
    pages.filter((item) => item.route === path).length > 1 || pages.some((item) => item.aliases?.includes(path));
  const newRouteTaken = !!newRoute && zonePageIndex(pages, newRoute) >= 0;
  const newRouteInvalid = !!newRoute && !isZoneRoute(newRoute);
  const pageLabel = (path: string, index: number) =>
    index === 0 ? m.zone_home() : duplicate(path) ? [m.zone_recovery_route({ page: index + 1 }), path].join(' ') : path;
  const ambiguous = selected > 0 && duplicate(route);
  const href = saved && savedPage?.route === route && !ambiguous ? savedReaderHref(saved, route, locale) : undefined;
  useEffect(() => {
    previewOrigin.current = null;
    previewRequest.current = null;
    setBlock(null);
  }, [state.generation, route, locale]);
  useEffect(() => {
    copyRequest.current++;
    setCopied(null);
  }, [state.generation, route, locale, saved?.zone.revision, state.preview, state.checkingGuide]);
  function current() {
    return session.isCurrent() && session.snapshot().generation === state.generation;
  }
  function currentDraft() {
    return current() && session.snapshot().draft === draft;
  }
  function canEdit() {
    const latest = session.snapshot();
    return (
      hydrated && currentDraft() && enabled && !latest.busy && !latest.conflict && latest.loaded.permissions.configure
    );
  }
  function changeImage(field: 'avatarMediaId' | 'headerArtworkMediaId', id: string | undefined) {
    const latest = session.snapshot();
    if (
      !current() ||
      !enabled ||
      !writeEnabled ||
      latest.busy ||
      latest.conflict ||
      !latest.loaded.permissions.configure ||
      !latest.draft
    )
      return false;
    const configuration = { ...latest.draft.configuration };
    if (id) configuration[field] = id;
    else delete configuration[field];
    session.edit({ ...latest.draft, configuration });
    return true;
  }
  function correct(target: CorrectionTarget) {
    if (!currentDraft() || !draft || !enabled || session.snapshot().busy) return;
    if (target.pageIndex !== undefined) {
      const targetPage = draft.configuration.pages[target.pageIndex];
      if (!targetPage) return;
      setSelected(target.pageIndex);
      setComposing(false);
    }
    setFocusRequest({ target, draft, generation: state.generation });
  }
  useEffect(() => {
    if (!focusRequest || !session.isCurrent()) return;
    const latest = session.snapshot();
    if (
      latest.generation !== focusRequest.generation ||
      latest.draft !== focusRequest.draft ||
      latest.busy ||
      !enabled
    ) {
      setFocusRequest(null);
      return;
    }
    const { target } = focusRequest;
    if (target.pageIndex !== undefined && draft?.configuration.pages[target.pageIndex] !== page) return;
    const element =
      editor.current?.querySelector<HTMLElement>(`[id="${target.id}"]`) ??
      (simple ? editor.current?.querySelector<HTMLElement>('#zone-page-title') : null);
    if (!element) return;
    // Reveal existing translations without synthesizing or changing a name.
    const details = element.closest('details');
    if (details) details.open = true;
    // A disabled field stays disabled; focus its existing section for readable guidance.
    const focusable = element.matches(':disabled, [aria-disabled="true"]')
      ? element.parentElement?.closest<HTMLElement>('[data-correction-section]')
      : element;
    focusable?.focus();
    setFocusRequest(null);
  }, [focusRequest, page, draft, enabled, session, simple]);
  useEffect(() => {
    if (!session.isCurrent() || session.snapshot().generation !== state.generation) return;
    if (saved?.zone.deletedAt) {
      editor.current?.querySelector<HTMLElement>('#zone-trashed')?.focus();
      return;
    }
    if (state.notice === 'restored') {
      editor.current?.querySelector<HTMLElement>('#zone-pages-heading')?.focus();
      return;
    }
    const id = state.conflict
      ? 'zone-conflict'
      : state.violations.length
        ? 'zone-validation'
        : state.failure
          ? 'zone-mutation-failure'
          : state.notice === 'published' || state.notice === 'saved' || state.notice === 'reviewed'
            ? 'zone-live-note'
            : undefined;
    if (id) editor.current?.querySelector<HTMLElement>(`#${id}`)?.focus();
  }, [state.violations, state.failure, state.conflict, state.notice, state.generation, session, saved?.zone.deletedAt]);
  const issues = [
    ...state.violations.map((issue, index) => ({ issue, id: `zone-local-error-${index}` })),
    ...(state.failure?.errors ?? []).map((issue, index) => ({ issue, id: `zone-api-error-${index}` })),
  ];
  const descriptions: Record<string, string> = {};
  for (const { issue, id } of issues) {
    const target = fieldGuidance(issue, draft, locale).target;
    if (!target || (target.pageIndex !== undefined && draft?.configuration.pages[target.pageIndex] !== page)) continue;
    descriptions[target.id] = [descriptions[target.id], id].filter(Boolean).join(' ');
  }
  const invalid = (id: string) => !!descriptions[id];
  async function readCurrent() {
    if (!current()) return;
    const previous = session.snapshot().failure;
    await session.refresh();
    if (current() && session.snapshot().failure !== previous) setOperation('read');
  }
  async function readMore() {
    if (!current()) return;
    const previous = session.snapshot().failure;
    await session.moreCollections();
    if (current() && session.snapshot().failure !== previous) setOperation('read');
  }
  function changeDocument(document: CompositionDocument) {
    if (!canEdit()) return;
    const current = session.snapshot().draft;
    if (!current) return;
    session.edit({
      ...current,
      configuration: {
        ...current.configuration,
        pages: current.configuration.pages.map((item, index) => (index === selected ? { ...item, document } : item)),
      },
    });
  }
  function changePaths(updated: ZonePage) {
    if (!canEdit() || !draft || !page || page.id !== updated.id) return;
    const pages = draft.configuration.pages.map((item) => (item.id === updated.id ? updated : item)).sort(byRoute);
    session.edit({ ...draft, configuration: { ...draft.configuration, pages } });
    setSelected(pages.indexOf(updated));
    setComposing(false);
  }
  function toggle(id: string, checked: boolean, scope: boolean) {
    if (!canEdit() || !draft) return;
    if (scope)
      session.edit({
        ...draft,
        configuration: {
          ...draft.configuration,
          scope: checked ? [...draft.configuration.scope, id] : draft.configuration.scope.filter((item) => item !== id),
        },
      });
    else
      session.edit({ ...draft, mounts: checked ? [...draft.mounts, id] : draft.mounts.filter((item) => item !== id) });
  }
  const savedTitle = simple && savedPage ? zoneHeadline(savedPage.document, locale)?.text : undefined;
  const guest = savedPage && href ? state.guestChecks.get(savedPage.id) : undefined;
  const unavailable = state.preview?.kind === 'failure' && [401, 403, 404].includes(state.preview.status);
  const canLink = !!href && !unavailable && !state.conflict && state.preview?.kind !== 'changed';
  const canCopy = canLink && (saved?.zone.visibility === 'private' || guest === 'open');
  useEffect(() => {
    if (copied === 'failed' && document.activeElement === copyTrigger.current) {
      manualLink.current?.focus({ preventScroll: true });
      manualLink.current?.scrollIntoView({ block: 'center' });
    }
  }, [copied]);
  async function copy() {
    if (!href || !canCopy || disabled || !currentDraft() || session.snapshot() !== state) return;
    const request = ++copyRequest.current;
    try {
      await navigator.clipboard.writeText(new URL(href, window.location.origin).href);
      if (currentDraft() && request === copyRequest.current) setCopied('copied');
    } catch {
      if (currentDraft() && request === copyRequest.current) setCopied('failed');
    }
  }
  function previewShortcut() {
    return (
      <Button
        variant="link"
        className={cn(actionButtonClass, 'px-0')}
        disabled={disabled}
        aria-controls="zone-preview"
        onClick={(event) => {
          if (!currentDraft()) return;
          const section = event.currentTarget.closest('section, [data-zone-naming]');
          previewOrigin.current =
            lastField.current &&
            (section?.contains(lastField.current) ||
              event.currentTarget.closest('[aria-labelledby=zone-head-actions-heading]'))
              ? lastField.current
              : event.currentTarget;
          const target = editor.current?.querySelector<HTMLElement>('#zone-preview-heading');
          target?.focus({ preventScroll: true });
          target?.scrollIntoView({ block: 'start' });
        }}
      >
        {m.rwzonehandoff_review()}
      </Button>
    );
  }
  if (!session.isCurrent()) return <EditorLoading />;
  const head = state.conflict
    ? state.conflict.resource.kind === 'ready'
      ? state.conflict.resource.value.zone
      : undefined
    : saved?.zone;
  const name = saved && pickZoneName(head ?? saved.zone, locale);
  const homeHref =
    saved && (route !== '' || !unavailable) && !state.conflict && state.preview?.kind !== 'changed'
      ? savedReaderHref(saved, '', locale)
      : undefined;
  const savedVisibility = saved?.zone.visibility;
  const visibilityName = head ? visibilityLabel(head.visibility) : '';
  const narrowing = !!savedVisibility && narrowsVisibility(savedVisibility, pendingVisibility);
  const publishFailure = operation === 'publish' ? state.failure : undefined;
  const checkedFailure =
    publishFailure &&
    head &&
    (publishFailure.status === 412 || publishFailure.status >= 500) &&
    !publishFailure.errors?.length
      ? publishFailure
      : undefined;
  const comparison = guideConflict(state);
  const pagesReview = comparison === 'manual' ? undefined : comparison;
  const readOnlyReview =
    comparison === 'manual' && (!state.conflict?.permissions.configure || !state.conflict.permissions.available);
  const conflictHeading = readOnlyReview
    ? state.conflict?.permissions.available
      ? m.zone_editor_denied()
      : m.zone_editor_actions_unavailable()
    : pagesReview
      ? m.zone_editor_review_title()
      : m.zone_editor_conflict();
  const reviewFailure =
    comparison && state.failure?.status === 412 && !state.failure.errors?.length ? state.failure : undefined;
  const conflictDetails = checkedFailure ?? reviewFailure;
  const mutationFailure = state.failure && (
    <EditorFailure
      id="zone-mutation-failure"
      failure={state.failure}
      locale={locale}
      context={operation}
      draft={draft}
      onCorrect={enabled ? correct : undefined}
      issuePrefix="zone-api-error"
      versionUnchanged={!!checkedFailure && !state.conflict}
    />
  );
  function linkAudience() {
    if (savedVisibility === 'private') return m.zone_editor_visibility_private();
    if (guest === 'open') return m.zone_editor_guest_open();
    if (guest === 'missing') return m.zone_editor_guest_missing();
    if (guest === 'unconfirmed') return m.zone_editor_guest_unconfirmed();
    return dirty ? undefined : m.zone_editor_guest_check();
  }
  const audienceHint = linkAudience();
  const multiGuide = saved && canCheckGuide(saved);
  const pass = state.guideChecks;
  const linkSummary = review?.links.length
    ? pass
      ? m.zone_anchors_summary({
          count: review.links.length,
          opened: review.links.filter((link) => guestDestination(link, pass) === 'open' && guestWording(link, pass))
            .length,
        })
      : m.zone_anchors_review()
    : undefined;
  function checkGuide(resume = false) {
    if (!currentDraft()) return;
    if (state.checkingGuide) session.stopGuideCheck();
    else {
      void session.checkGuide(resume);
      requestAnimationFrame(() => {
        if (!currentDraft()) return;
        const heading = editor.current?.querySelector<HTMLElement>('#zone-preview-heading');
        heading?.focus({ preventScroll: true });
        heading?.scrollIntoView({ block: 'start' });
      });
    }
  }
  const returnToEditor = (
    <Button
      variant="link"
      className={cn(actionButtonClass, 'px-0')}
      disabled={disabled}
      onClick={() => {
        if (!currentDraft()) return;
        const origin = previewOrigin.current;
        if (origin?.isConnected && editor.current?.contains(origin)) {
          origin.focus();
          if (origin.ownerDocument.activeElement === origin) return;
        }
        correct({ id: composing ? 'zone-composition' : simple ? 'zone-page-title' : 'zone-page' });
      }}
    >
      {m.rwzonehandoff_return()}
    </Button>
  );
  const addPage = draft && (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <Field className="min-w-0 flex-1">
          <FieldLabel htmlFor="zone-new-route">{m.zone_editor_new_route()}</FieldLabel>
          <Input
            id="zone-new-route"
            spellCheck={false}
            autoCapitalize="none"
            aria-invalid={newRouteTaken || newRouteInvalid}
            aria-describedby={[newRouteTaken && 'zone-new-route-unique', 'zone-route-help'].filter(Boolean).join(' ')}
            value={newRoute}
            onChange={(event) => {
              if (current()) setNewRoute(event.target.value);
            }}
            disabled={editDisabled || pages.length >= MAX_ZONE_PAGES}
            maxLength={ZONE_ROUTE_MAX_LENGTH}
          />
        </Field>
        <Button
          className={actionButtonClass}
          variant="outline"
          disabled={editDisabled || pages.length >= MAX_ZONE_PAGES || !newRoute || newRouteTaken || newRouteInvalid}
          onClick={(event) => {
            if (!canEdit()) return;
            if (simple) event.currentTarget.closest('details')?.removeAttribute('open');
            const pages = [
              ...draft.configuration.pages,
              {
                id: crypto.randomUUID(),
                route: newRoute,
                document: { root: { props: {} }, content: [] },
              },
            ].sort(byRoute);
            session.edit({ ...draft, configuration: { ...draft.configuration, pages } });
            setSelected(pages.findIndex((item) => item.route === newRoute));
            setNewRoute('');
            requestAnimationFrame(() => editor.current?.querySelector<HTMLElement>('#zone-page-title')?.focus());
            setComposing(false);
          }}
        >
          {m.zone_editor_add()}
        </Button>
      </div>
      {newRouteTaken && (
        <FieldDescription id="zone-new-route-unique" className="text-destructive">
          {m.zone_editor_route_unique()}
        </FieldDescription>
      )}
      <FieldDescription>{m.zone_editor_navigation_note()}</FieldDescription>
      <FieldDescription id="zone-route-help">{m.zone_editor_route_help()}</FieldDescription>
    </>
  );
  const lifecycle = saved ? (
    <ZoneLifecycleControls
      locale={locale}
      deleted={saved.zone.deletedAt !== null}
      withheld={false}
      busy={loading || !writeEnabled || (saved.zone.deletedAt === null && dirty)}
      onDelete={() => {
        if (!current() || dirty || !writeEnabled) return;
        void session.changeLifecycle('delete');
      }}
      onRestore={() => {
        if (!current() || !writeEnabled) return;
        void session.changeLifecycle('restore');
      }}
    />
  ) : null;
  if (saved?.zone.deletedAt) {
    const deadline = saved.zone.restoreUntil;
    const ends = deadline ? Date.parse(deadline) : NaN;
    const expired = ends <= now;
    return (
      <article ref={editor} className="max-w-prose space-y-4 wrap-anywhere" aria-busy={loading}>
        <PageHeading>
          <bdi lang={name?.lang}>{name?.text || m.zones_owner_unnamed()}</bdi>
        </PageHeading>
        <section id="zone-trashed" tabIndex={-1} role="status" className="space-y-2">
          <h2 className="font-semibold">{m.zone_guide_trash()}</h2>
          <p>{m.zone_editor_saved_head({ revision: saved.zone.revision })}</p>
          <p>{m.zone_guide_restore_as({ visibility: visibilityLabel(saved.zone.visibility) })}</p>
          {deadline && Number.isFinite(ends) && (
            <p>
              {m.zones_owner_deadline()}{' '}
              <time dateTime={deadline}>
                {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'long', timeZone: 'UTC' }).format(
                  new Date(deadline),
                )}
              </time>
            </p>
          )}
        </section>
        {mutationFailure}
        {state.conflict ? (
          <Button
            className={actionButtonClass}
            disabled={loading}
            onClick={async () => {
              await readCurrent();
              if (current() && session.snapshot().conflict?.resource.kind === 'ready') session.resolve('reload');
            }}
          >
            {m.zones_owner_refresh()}
          </Button>
        ) : !Number.isFinite(ends) || expired ? (
          <p>{expired ? m.zones_owner_expired() : m.zone_editor_option_unavailable()}</p>
        ) : (
          lifecycle
        )}
      </article>
    );
  }
  const wholeGuideOptions = draft && state.conflict && (
    <>
      {dirty && !readOnlyReview && state.conflict.resource.kind === 'ready' && (
        <div className="space-y-1 text-sm">
          {comparison && <strong>{m.zone_editor_reapply()}</strong>}
          {pageChangeSummary({
            saved: state.conflict.resource.value.configuration,
            draft: draft.configuration,
          })}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          className={actionButtonClass}
          variant="outline"
          disabled={state.busy || state.conflict.resource.kind !== 'ready'}
          onClick={() => {
            if (current()) {
              reloadingPage.current = { id: page?.id, preview: false };
              session.resolve('reload');
            }
          }}
        >
          {m.zone_editor_reload()}
        </Button>
        <Button
          className={actionButtonClass}
          variant="outline"
          disabled={
            !dirty ||
            readOnlyReview ||
            state.busy ||
            state.conflict.resource.kind !== 'ready' ||
            !!state.conflict.resource.value.zone.deletedAt ||
            !state.conflict.permissions.configure
          }
          onClick={() => {
            if (current()) {
              session.resolve('reapply');
              editor.current?.querySelector<HTMLElement>('#zone-head-actions-heading')?.focus();
            }
          }}
        >
          {m.zone_editor_reapply()}
        </Button>
      </div>
    </>
  );
  const scopeOptions = loaded.options.scopes;
  const mountOptions = loaded.options.collections;
  // Keep each checkbox in its group until a new saved version arrives. Toggling must preserve focus.
  const available = scopeOptions.kind === 'ready' ? scopeOptions.value.ids : [];
  const filterIds = [...(saved?.configuration.scope ?? [])];
  if (fields?.timeline?.props.source === 'scope' && available.includes('event/all') && !filterIds.includes('event/all'))
    filterIds.push('event/all');
  const otherFilters = available.filter((id) => !filterIds.includes(id));
  function filterLabel(id: string) {
    return scopeOptions.kind === 'ready'
      ? pickText(scopeOptions.value.metadata.filters?.[id]?.labels ?? {}, locale)
      : null;
  }
  const filters = [...filterIds, ...otherFilters];
  const repeatedFilters = identityPeers(
    filters,
    (id) => id,
    (id) => [filterLabel(id)?.text],
  );
  const mounts = mountOptions.kind === 'ready' ? mountOptions.value.items : [];
  const mountIds = [...new Set([...(draft?.mounts ?? []), ...mounts.map((item) => item.id)])];
  const repeatedTitles = identityPeers(
    mounts,
    (item) => item.id,
    (item) => [item.title],
  );
  function filterChoice(id: string) {
    if (!draft) return null;
    const checked = draft.configuration.scope.includes(id);
    const label = filterLabel(id);
    const code = shortenIdentifier(id, filters);
    const identify = label?.text ? repeatedFilters.has(id) : code !== id;
    return (
      <Field orientation="horizontal" key={id}>
        <Checkbox
          id={`scope-${id}`}
          checked={checked}
          disabled={editDisabled || (!checked && draft.configuration.scope.length >= 16)}
          onCheckedChange={(next) => toggle(id, next === true, true)}
        />
        <FieldLabel className="min-w-0 flex-wrap gap-x-2 gap-y-0.5 wrap-anywhere" htmlFor={`scope-${id}`}>
          {label?.text ? (
            <span lang={label.lang ?? undefined}>{label.text}</span>
          ) : !identify ? (
            <bdi>{id}</bdi>
          ) : available.includes(id) ? (
            m.zone_editor_scopes()
          ) : null}
          {identify && <span className="sr-only">{code}</span>}
          {!available.includes(id) && <span>{m.zone_editor_option_unavailable()}</span>}
        </FieldLabel>
        {identify && <ResourceIdentifier value={id} peers={filters} locale={locale} />}
      </Field>
    );
  }

  return (
    <article
      ref={editor}
      onFocusCapture={(event) => {
        const field = event.target;
        if (field.closest('[aria-controls="zone-preview"], #zone-preview')) return;
        if (
          field.closest(
            '#zone-names, #zone-introductions, [aria-labelledby="zone-pages-heading"], [aria-labelledby="zone-sources-heading"]',
          )
        ) {
          lastField.current = field;
          previewOrigin.current = field;
        }
      }}
      onClickCapture={(event) => {
        if (!current()) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      className="flex min-w-0 flex-col gap-6 text-foreground"
      aria-busy={loading}
    >
      <ZoneNavigationGuard session={session} generation={state.generation} dirty={dirty} busy={state.busy} />
      <header className="space-y-3">
        {saved ? (
          <div className="@container flex min-w-0 items-start gap-3">
            <SiteAvatar zone={head ?? saved.zone} />
            <div className="min-w-0 space-y-1">
              <PageHeading className="text-2xl sm:text-3xl">
                <span className="sr-only">{m.zone_editor_heading()} </span>
                <a
                  className="hover:underline underline-offset-4"
                  href={homeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={homeHref ? m.guide_new_tab() : undefined}
                >
                  <bdi lang={name?.lang ?? undefined}>{name?.text || m.zones_owner_unnamed()}</bdi>
                  {homeHref && (
                    <ExternalLink className="ms-2 inline size-4 align-middle text-muted-foreground" aria-hidden />
                  )}
                </a>
              </PageHeading>
              <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
                {visibilityName && <span>{visibilityName}</span>}
                <span>
                  {m.rw_curation_visible_pages({
                    count: new Intl.NumberFormat(locale).format((head ?? saved.zone).navigation.length),
                  })}
                </span>
              </p>
            </div>
          </div>
        ) : (
          <PageHeading>{m.zone_editor_heading()}</PageHeading>
        )}
        {draft && saved && !simple && (
          <nav aria-label={m.rwzonespot_on_this_page()} className="flex flex-wrap gap-x-3 border-b">
            {(
              [
                ['zone-pages-heading', m.zone_editor_pages()],
                ['zone-names', m.zones_create_names()],
                ['zone-preview-heading', m.rwzonehandoff_review()],
                ['zone-sources-heading', m.zone_editor_sources()],
                ['zone-head-actions-heading', m.zone_editor_changes()],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                variant="link"
                className="ui-control px-0 text-start"
                aria-controls={id}
                onClick={(event) => {
                  if (!currentDraft()) return;
                  if (id === 'zone-preview-heading')
                    previewOrigin.current = lastField.current?.isConnected ? lastField.current : event.currentTarget;
                  const target = editor.current?.querySelector<HTMLElement>(`#${id}`);
                  target?.focus({ preventScroll: true });
                  target?.scrollIntoView({ block: 'start' });
                }}
              >
                {label}
              </Button>
            ))}
          </nav>
        )}
      </header>
      {!draft || !saved ? (
        <>
          {loaded.resource.kind === 'failure' ? <EditorFailure failure={loaded.resource} locale={locale} /> : null}
          {mutationFailure}
          <Button className={actionButtonClass} disabled={!enabled || state.busy} onClick={readCurrent}>
            {m.zone_editor_retry()}
          </Button>
        </>
      ) : (
        <div
          className={
            simple ? 'grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(22rem,1fr)] xl:items-start' : 'contents'
          }
        >
          <div className={simple ? 'col-span-full space-y-3 empty:hidden' : 'contents'}>
            {state.notice === 'restored' && <p role="status">{m.zones_owner_restored()}</p>}
            {loading || dirty ? <p role="status">{loading ? m.zone_editor_loading() : m.zone_editor_dirty()}</p> : null}
            {!loaded.permissions.available ? (
              <div className="space-y-2">
                <p role="alert">{m.zone_editor_actions_unavailable()}</p>
                {loaded.permissions.failure ? (
                  <EditorFailure failure={loaded.permissions.failure} locale={locale} />
                ) : null}
              </div>
            ) : !loaded.permissions.configure ? (
              <p role="note">{m.zone_editor_denied()}</p>
            ) : null}
            {!publishFailure && !reviewFailure && mutationFailure}
            {state.violations.length ? (
              <Alert id="zone-validation" tabIndex={-1} aria-describedby="zone-validation-guidance">
                <AlertTitle>{m.zone_editor_validation()}</AlertTitle>
                <AlertDescription id="zone-validation-guidance" className="flex flex-col gap-3">
                  <FieldGuidanceList
                    issues={state.violations}
                    draft={draft}
                    locale={locale}
                    onCorrect={enabled ? correct : undefined}
                    issuePrefix="zone-local-error"
                  />
                </AlertDescription>
                <TechnicalDetails issues={state.violations} locale={locale} />
              </Alert>
            ) : null}
          </div>
          <div
            className={cn(
              'grid min-w-0 gap-6 xl:items-start',
              simple && 'xl:row-span-2',
              !simple && !composing && 'xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)]',
            )}
          >
            <section
              tabIndex={-1}
              data-correction-section=""
              className="min-w-0 space-y-4 xl:col-start-1 xl:row-start-1"
              aria-labelledby="zone-pages-heading"
              aria-describedby={descriptions['zone-pages-heading']}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  tabIndex={-1}
                  data-correction-section=""
                  aria-describedby={descriptions['zone-pages-heading']}
                  id="zone-pages-heading"
                  className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-xl font-semibold"
                >
                  {simple ? m.zone_guide_guide() : m.zone_editor_pages()}
                </h2>
                {simple ? (
                  <Button
                    className={actionButtonClass}
                    variant="outline"
                    disabled={disabled}
                    onClick={async () => {
                      if (!currentDraft()) return;
                      await session.refresh(true);
                      if (current() && !session.snapshot().conflict) correct({ id: 'zone-pages-heading' });
                    }}
                  >
                    {m.zone_guide_settings()}
                  </Button>
                ) : (
                  <Button
                    className={actionButtonClass}
                    variant={composing ? 'default' : 'outline'}
                    disabled={editDisabled}
                    onClick={() => {
                      if (!canEdit()) return;
                      setBlock(null);
                      setComposing(!composing);
                    }}
                    id="zone-compose"
                    aria-invalid={invalid('zone-compose')}
                    aria-describedby={descriptions['zone-compose']}
                    aria-expanded={composing}
                  >
                    {composing ? m.zone_editor_finish_blocks() : m.zone_editor_compose()}
                  </Button>
                )}
              </div>
              {!simple && !ambiguous && pageChanges}
              {(!simple || pages.length > 1) && (
                <div className="flex flex-wrap items-end gap-3">
                  <Field className="min-w-32 flex-1">
                    <FieldLabel htmlFor="zone-page">{m.zone_editor_page()}</FieldLabel>
                    <SharedSelect.Select
                      disabled={disabled}
                      value={String(draft.configuration.pages.indexOf(page!))}
                      items={draft.configuration.pages.map((item, index) => ({
                        value: String(index),
                        label: pageLabel(item.route, index),
                      }))}
                      onValueChange={(value) => {
                        if (value === null) return;
                        if (!currentDraft()) return;
                        setSelected(Number(value));
                        setComposing(false);
                        session.clearPreview();
                      }}
                    >
                      <SharedSelect.SelectTrigger id="zone-page" className="w-full">
                        <SharedSelect.SelectValue />
                      </SharedSelect.SelectTrigger>
                      <SharedSelect.SelectContent>
                        <SharedSelect.SelectGroup>
                          {draft.configuration.pages.map((item, index) => (
                            <SharedSelect.SelectItem key={item.id} value={String(index)}>
                              {pageLabel(item.route, index)}
                            </SharedSelect.SelectItem>
                          ))}
                        </SharedSelect.SelectGroup>
                      </SharedSelect.SelectContent>
                    </SharedSelect.Select>
                  </Field>
                  {page && selected > 0 && (
                    <Dialog.AlertDialog>
                      <Dialog.AlertDialogTrigger
                        render={
                          <Button
                            className={actionButtonClass}
                            variant="outline"
                            disabled={editDisabled || ambiguous}
                          />
                        }
                      >
                        {m.zone_editor_remove()}
                      </Dialog.AlertDialogTrigger>
                      <Dialog.AlertDialogContent className="min-w-0">
                        <Dialog.AlertDialogHeader className="min-w-0">
                          <Dialog.AlertDialogTitle className="min-w-0 wrap-anywhere">
                            {m.zone_editor_remove_title({ path: route })}
                          </Dialog.AlertDialogTitle>
                          <Dialog.AlertDialogDescription>
                            {m.zone_editor_remove_note()}
                            {!!incoming.length && (
                              <span className="mt-2 block font-medium text-foreground wrap-anywhere">
                                {m.zone_links_remove({ count: incoming.length })}{' '}
                                {incoming
                                  .slice(0, 3)
                                  .map((link) =>
                                    [link.source.route ? '/' + link.source.route : m.zone_home(), link.label.text].join(
                                      ' · ',
                                    ),
                                  )
                                  .join(', ')}
                                {incoming.length > 3 && '…'}
                              </span>
                            )}
                          </Dialog.AlertDialogDescription>
                        </Dialog.AlertDialogHeader>
                        <Dialog.AlertDialogFooter className="sm:flex-wrap">
                          <Dialog.AlertDialogCancel className={actionButtonClass}>
                            {m.zones_owner_cancel()}
                          </Dialog.AlertDialogCancel>
                          <Dialog.AlertDialogAction
                            className={actionButtonClass}
                            variant="destructive"
                            disabled={editDisabled}
                            onClick={() => {
                              if (!canEdit()) return;
                              session.edit({
                                ...draft,
                                configuration: {
                                  ...draft.configuration,
                                  pages: draft.configuration.pages.filter((item) => item !== page),
                                },
                              });
                              setSelected(0);
                              requestAnimationFrame(() =>
                                editor.current?.querySelector<HTMLElement>('#zone-page')?.focus(),
                              );
                              setComposing(false);
                            }}
                          >
                            {m.zone_editor_remove()}
                          </Dialog.AlertDialogAction>
                        </Dialog.AlertDialogFooter>
                      </Dialog.AlertDialogContent>
                    </Dialog.AlertDialog>
                  )}
                </div>
              )}
              {page && (!simple || selected > 0) && (
                <PagePathFields
                  key={`${state.generation}:${page.id}`}
                  page={page}
                  savedPage={savedPage}
                  managerHref={
                    savedPage && canLink && loaded.permissions.configure
                      ? pathManagerHref(locale, {
                          family: 'zone-page',
                          zoneId: saved.zone.id,
                          targetId: savedPage.id,
                        })
                      : undefined
                  }
                  pages={pages}
                  disabled={editDisabled}
                  ambiguous={ambiguous}
                  descriptions={descriptions}
                  onChange={changePaths}
                />
              )}
              {page && !composing && (
                <PagePanels key={page.id} document={page.document} disabled={editDisabled} onChange={changeDocument} />
              )}
              {page && review && review.links.length > 0 && (
                <GuideReferences
                  ref={openReferences}
                  key={state.generation + ':references:' + page.id}
                  review={review}
                  saved={saved}
                  locale={locale}
                  guideChecks={!dirty ? state.guideChecks : undefined}
                  onCheck={
                    multiGuide && !dirty && !readWaiting && state.preview?.kind !== 'changed'
                      ? () => checkGuide()
                      : undefined
                  }
                  selected={page}
                  disabled={disabled}
                  editable={loaded.permissions.configure}
                  checks={
                    !dirty && !state.conflict && state.preview?.kind !== 'changed' && savedVisibility !== 'private'
                      ? state.guestChecks
                      : undefined
                  }
                  onPreview={(target) => {
                    if (!currentDraft() || !savedReaderHref(saved, target.route, locale)) return;
                    session.clearPreview();
                    correct({ pageIndex: pages.indexOf(target), id: 'zone-selected-page' });
                  }}
                  draft={dirty}
                  onRepair={(link, route, suffix, text) => {
                    if (!canEdit() || session.snapshot().draft !== draft) return;
                    const updated = retargetLink(saved.zone.id, link, route, suffix, text);
                    if (!updated) return;
                    session.edit({
                      ...draft,
                      configuration: {
                        ...draft.configuration,
                        pages: pages.map((item) => (item === link.source ? updated : item)),
                      },
                    });
                    setComposing(false);
                  }}
                />
              )}
              {!composing && page && (
                <SimplePageFields
                  document={page.document}
                  locale={locale}
                  language={language}
                  onLanguage={setWritingLanguage}
                  disabled={editDisabled}
                  onChange={changeDocument}
                />
              )}
              {!simple && !composing && page && fields && (
                <PageTimeline
                  key={'timeline:' + page.id}
                  locale={locale}
                  document={page.document}
                  timeline={fields.timeline}
                  metadata={scopeOptions.kind === 'ready' ? scopeOptions.value.metadata : undefined}
                  disabled={editDisabled}
                  draft={draft}
                  onChange={changeDocument}
                />
              )}
              {!composing && page && fields?.next && targetPage && (
                <p className="text-sm text-muted-foreground wrap-anywhere">
                  {m.zones_guide_link({ path: '/' + targetPage.route })}
                </p>
              )}
              {!composing &&
                !state.conflict &&
                (!simple || dirty) &&
                previewDocument &&
                previewDocument.content.length > 0 &&
                (!language || fields?.languages.includes(language)) &&
                previewDocument.content.every(({ type }) => type === 'Heading' || type === 'Text') && (
                  <div className="min-w-0 space-y-2">
                    <p className="text-sm font-medium text-muted-foreground">
                      {simple && dirty ? m.zone_guide_draft() : m.zone_editor_text_preview()}
                    </p>
                    <div className="max-h-[50vh] overflow-auto rounded-lg border border-border px-4 wrap-anywhere">
                      <Suspense fallback={<EditorLoading />}>
                        <TextPreview
                          zone={saved.zone}
                          document={previewDocument}
                          locale={language ?? locale}
                          route={route}
                        />
                      </Suspense>
                    </div>
                  </div>
                )}
              {composing && page && enabled && loaded.permissions.configure && !state.conflict ? (
                <div
                  id="zone-composition"
                  role="group"
                  aria-label={m.zone_editor_compose()}
                  tabIndex={-1}
                  inert={editDisabled}
                  className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] bg-background focus-visible:outline-2 focus-visible:outline-ring [&_.Puck>div:first-child]:max-h-[max(26rem,calc(100dvh-15rem))]"
                >
                  <p className="mb-3 text-sm text-muted-foreground">{m.zone_editor_composition_note()}</p>
                  <Suspense fallback={<EditorLoading />}>
                    <CompositionEditor
                      key={`${state.generation}:${selected}:${route}:${locale}`}
                      document={page.document}
                      title={zonePageTitle(saved.zone, route, locale)}
                      metadata={scopeOptions.kind === 'ready' ? scopeOptions.value.metadata : undefined}
                      locale={locale}
                      block={block?.document === page.document ? block : null}
                      onChange={changeDocument}
                    />
                  </Suspense>
                </div>
              ) : null}
              {simple ? (
                loaded.permissions.configure && (
                  <NativeDisclosure label={m.zone_editor_add()} className="border-y [&>div]:space-y-3">
                    {addPage}
                  </NativeDisclosure>
                )
              ) : (
                <>
                  {addPage}
                  <NativeDisclosure label={m.zone_editor_appearance()} className="border-y [&>div]:space-y-4">
                    {saved && (
                      <fieldset key={`${saved.zone.id}:${state.generation}`} className="min-w-0 space-y-4">
                        <legend className="text-sm font-medium">{m.zone_editor_images()}</legend>
                        {(
                          [
                            { field: 'avatarMediaId', purpose: 'zone-avatar', image: saved.zone.avatar },
                            {
                              field: 'headerArtworkMediaId',
                              purpose: 'zone-header-artwork',
                              image: saved.zone.headerArtwork,
                            },
                          ] as const
                        ).map(({ field, purpose, image }) => (
                          <ZoneImageField
                            key={field}
                            zone={saved.zone.id}
                            purpose={purpose}
                            value={draft.configuration[field]}
                            saved={image}
                            disabled={editDisabled || !writeEnabled}
                            onChange={(id) => changeImage(field, id)}
                            onUploading={(uploading) => {
                              if (!current()) return;
                              setUploads((pending) => {
                                const next = new Set(pending);
                                if (uploading) next.add(purpose);
                                else next.delete(purpose);
                                return next;
                              });
                            }}
                          />
                        ))}
                      </fieldset>
                    )}
                    <Field data-invalid={invalid('zone-sidebar')}>
                      <Field orientation="horizontal">
                        <Checkbox
                          id="zone-sidebar"
                          disabled={editDisabled}
                          checked={draft.configuration.sidebar ?? false}
                          aria-invalid={invalid('zone-sidebar')}
                          aria-describedby={['zone-sidebar-hint', descriptions['zone-sidebar']]
                            .filter(Boolean)
                            .join(' ')}
                          onCheckedChange={(value) => {
                            if (!canEdit()) return;
                            const configuration = { ...draft.configuration };
                            if (value === true) configuration.sidebar = true;
                            else delete configuration.sidebar;
                            session.edit({ ...draft, configuration });
                          }}
                        />
                        <FieldLabel htmlFor="zone-sidebar">{m.zone_editor_sidebar()}</FieldLabel>
                      </Field>
                      <FieldDescription id="zone-sidebar-hint">{m.zone_editor_sidebar_hint()}</FieldDescription>
                    </Field>
                    <Field data-invalid={invalid('zone-header-mode')}>
                      <FieldLabel htmlFor="zone-header-mode">{m.zone_editor_header_mode()}</FieldLabel>
                      <ChoiceField
                        id="zone-header-mode"
                        value={draft.configuration.headerMode ?? DEFAULT_ZONE_HEADER_MODE}
                        disabled={editDisabled}
                        aria-invalid={invalid('zone-header-mode')}
                        aria-describedby={['zone-header-mode-hint', descriptions['zone-header-mode']]
                          .filter(Boolean)
                          .join(' ')}
                        onValueChange={(headerMode) => {
                          if (!canEdit() || !isZoneHeaderMode(headerMode)) return;
                          session.edit({ ...draft, configuration: { ...draft.configuration, headerMode } });
                        }}
                        items={[
                          { value: 'replace', label: m.zone_editor_header_replace() },
                          { value: 'auto-hide', label: m.zone_editor_header_auto_hide() },
                        ]}
                      />
                      <FieldDescription id="zone-header-mode-hint">{m.zone_editor_header_mode_hint()}</FieldDescription>
                    </Field>
                  </NativeDisclosure>
                  {previewShortcut()}
                </>
              )}
            </section>
            {!simple && (
              <div className={cn('min-w-0 space-y-6', !composing && 'xl:border-s xl:border-border xl:ps-6')}>
                <div data-zone-naming className="flex min-w-0 flex-col gap-4">
                  <ZoneNameFields
                    locale={locale}
                    labels={draft.configuration.labels}
                    primaryLanguage={draft.configuration.primaryLanguage}
                    disabled={editDisabled}
                    descriptions={descriptions}
                    errors={issues.flatMap(({ issue }) => {
                      const target = fieldGuidance(issue, draft, locale).target;
                      return target?.language ? [`/configuration/labels/${target.language}`] : [];
                    })}
                    onChange={(names) => {
                      if (canEdit()) session.edit({ ...draft, configuration: { ...draft.configuration, ...names } });
                    }}
                  />
                  <div className="flex flex-wrap gap-x-4">
                    {dirty && (
                      <Button
                        variant="link"
                        className="ui-control px-0"
                        disabled={disabled}
                        onClick={() => {
                          const target = editor.current?.querySelector<HTMLElement>('#zone-head-actions-heading');
                          target?.focus({ preventScroll: true });
                          target?.scrollIntoView({ block: 'start' });
                        }}
                      >
                        {m.zone_editor_changes()}
                      </Button>
                    )}
                    {previewShortcut()}
                  </div>
                  <ZoneIntroductionFields
                    locale={UI_LOCALES.find((language) => language === locale) ?? 'en'}
                    primaryLanguage={draft.configuration.primaryLanguage}
                    introductions={draft.configuration.introductions}
                    disabled={editDisabled}
                    descriptions={descriptions}
                    onChange={(language, value) => {
                      if (canEdit()) session.editIntroduction(language, value);
                    }}
                  />
                </div>
                <section
                  tabIndex={-1}
                  data-correction-section=""
                  className="min-w-0 space-y-4 border-t pt-5"
                  aria-labelledby="zone-sources-heading"
                  aria-describedby={
                    [descriptions['zone-scopes'], descriptions['zone-mounts']].filter(Boolean).join(' ') || undefined
                  }
                >
                  <h2
                    id="zone-sources-heading"
                    tabIndex={-1}
                    className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-xl font-semibold"
                  >
                    {m.zone_editor_sources()}
                  </h2>
                  {fields?.timeline && !composing && (
                    <a
                      href="#zone-timeline"
                      className="ui-touch-target inline-flex items-center gap-1 text-sm font-medium underline underline-offset-4"
                    >
                      <ArrowUp className="size-4" aria-hidden />
                      {m.zone_event_title()}
                    </a>
                  )}
                  <fieldset
                    id="zone-scopes"
                    tabIndex={-1}
                    data-correction-section=""
                    aria-invalid={invalid('zone-scopes')}
                    aria-describedby={descriptions['zone-scopes']}
                    disabled={editDisabled}
                    className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-3"
                  >
                    <legend className="font-semibold">{m.zone_editor_scopes()}</legend>
                    {scopeOptions.kind === 'failure' ? <EditorFailure failure={scopeOptions} locale={locale} /> : null}
                    {scopeOptions.kind === 'ready' &&
                    !scopeOptions.value.ids.length &&
                    !draft.configuration.scope.length ? (
                      <p>{m.zone_editor_no_options()}</p>
                    ) : null}
                    {filterIds.map(filterChoice)}
                    {otherFilters.length > 0 && (
                      <NativeDisclosure label={m.tpl_gallery_filters()} className="[&>div]:space-y-3">
                        {otherFilters.map(filterChoice)}
                      </NativeDisclosure>
                    )}
                  </fieldset>
                  <fieldset
                    id="zone-mounts"
                    tabIndex={-1}
                    data-correction-section=""
                    aria-invalid={invalid('zone-mounts')}
                    aria-describedby={descriptions['zone-mounts']}
                    disabled={editDisabled}
                    className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-3"
                  >
                    <legend className="font-semibold">{m.zone_editor_mounts()}</legend>
                    {mountOptions.kind === 'failure' ? <EditorFailure failure={mountOptions} locale={locale} /> : null}
                    {mountOptions.kind === 'ready' &&
                    !mountOptions.value.items.length &&
                    !mountOptions.value.next &&
                    !draft.mounts.length ? (
                      <p>{m.zone_editor_no_options()}</p>
                    ) : null}
                    {mountIds.map((id) => {
                      const item = mounts.find((entry) => entry.id === id);
                      const identify = !item?.title || repeatedTitles.has(id);
                      return (
                        <Field orientation="horizontal" key={id}>
                          <Checkbox
                            id={`mount-${id}`}
                            checked={draft.mounts.includes(id)}
                            disabled={editDisabled || (!draft.mounts.includes(id) && draft.mounts.length >= 16)}
                            onCheckedChange={(checked) => toggle(id, checked === true, false)}
                          />
                          <FieldLabel className="break-words" htmlFor={`mount-${id}`}>
                            {item?.title || m.zone_editor_option_unavailable()}
                            {identify && <span className="sr-only">{shortenIdentifier(id, mountIds)}</span>}
                          </FieldLabel>
                          {identify && <ResourceIdentifier value={id} peers={mountIds} locale={locale} />}
                        </Field>
                      );
                    })}
                  </fieldset>
                  {mountOptions.kind === 'ready' && mountOptions.value.next ? (
                    <Button
                      className={actionButtonClass}
                      variant="outline"
                      disabled={disabled}
                      onClick={() => void readMore()}
                    >
                      {m.zone_editor_more()}
                    </Button>
                  ) : null}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <Button className={actionButtonClass} variant="outline" disabled={disabled} onClick={readCurrent}>
                      {m.zone_editor_refresh()}
                    </Button>
                    {previewShortcut()}
                  </div>
                </section>
              </div>
            )}
          </div>
          <section
            className={cn(
              'min-w-0 space-y-5 border-t border-border pt-5',
              simple && 'xl:border-s xl:border-t-0 xl:ps-6 xl:pt-0',
            )}
            aria-labelledby="zone-head-actions-heading"
          >
            <div className="space-y-4">
              <h2
                id="zone-head-actions-heading"
                tabIndex={-1}
                className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-xl font-semibold"
              >
                {m.zone_editor_changes()}
              </h2>
              {head && (
                <p
                  id="zone-save-target"
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm wrap-anywhere"
                >
                  <bdi className="font-medium" lang={name?.lang ?? undefined}>
                    {name?.text || m.zones_owner_unnamed()}
                  </bdi>
                  <span className="text-muted-foreground">{m.zone_editor_saved_head({ revision: head.revision })}</span>
                </p>
              )}
              {!state.conflict && pageChanges}
              {!state.conflict && dirty && (
                <NameChanges saved={saved.configuration} draft={draft.configuration} locale={locale} />
              )}
              {publishFailure && !(checkedFailure && state.conflict) && mutationFailure}
              {state.conflict ? (
                <section
                  className={cn(
                    'scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-3 rounded-lg border p-4',
                    pagesReview ? 'border-border' : 'border-destructive/40 bg-destructive/5',
                  )}
                  id="zone-conflict"
                  tabIndex={-1}
                  aria-label={head ? conflictHeading : m.zone_recovery_read()}
                >
                  {state.conflict.resource.kind === 'failure' ? (
                    <EditorFailure failure={state.conflict.resource} locale={locale} />
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-2">
                        <p role="alert" className="font-semibold">
                          {conflictHeading}
                        </p>
                        {conflictDetails && <TechnicalDetails failure={conflictDetails} locale={locale} />}
                      </div>
                      <p>
                        <strong className="block">
                          {m.zone_editor_current_visibility({ visibility: visibilityName })}
                        </strong>
                        <span className="text-sm">{audience(state.conflict.resource.value.zone.visibility)}</span>
                      </p>
                      {comparison === 'manual' && (
                        <>
                          <p className="text-sm">
                            {readOnlyReview
                              ? m.zone_editor_append_copy()
                              : state.conflict.resource.value.configuration.pages.length >
                                    saved.configuration.pages.length &&
                                  (saved.zone.visibility !== 'private' ||
                                    state.conflict.resource.value.zone.visibility !== 'private')
                                ? m.zone_editor_append_private()
                                : m.zone_editor_review_manual()}
                          </p>
                          <div className="space-y-1 text-sm">
                            <strong>
                              {m.zone_editor_review_latest()} · {state.conflict.resource.value.zone.revision}
                            </strong>
                            {pageChangeSummary({
                              saved: saved.configuration,
                              draft: state.conflict.resource.value.configuration,
                            })}
                            <NameChanges
                              saved={saved.configuration}
                              draft={state.conflict.resource.value.configuration}
                              locale={locale}
                            />
                          </div>
                          {isSimpleSite(draft) && <DraftText pages={draft.configuration.pages} />}
                        </>
                      )}
                      {pagesReview && (
                        <GuideConflictReview
                          key={head?.revision}
                          review={pagesReview}
                          disabled={loading}
                          onApply={(choices) => {
                            if (current() && state.conflict) session.resolve({ head: state.conflict, choices });
                          }}
                        />
                      )}
                    </>
                  )}
                  {pagesReview ? (
                    <NativeDisclosure label={m.zone_editor_review_other()} className="[&>div]:space-y-3">
                      <p>{m.zone_editor_conflict()}</p>
                      {wholeGuideOptions}
                    </NativeDisclosure>
                  ) : (
                    wholeGuideOptions
                  )}
                  <Button className={actionButtonClass} variant="link" disabled={state.busy} onClick={readCurrent}>
                    {m.zone_editor_retry()}
                  </Button>
                </section>
              ) : (
                <div className={cn('grid min-w-0 gap-5', !simple && 'lg:grid-cols-2')}>
                  <div
                    role="group"
                    aria-label={m.zone_editor_save()}
                    className="flex min-w-0 flex-col items-start gap-3"
                  >
                    <div
                      id="zone-live-note"
                      role="status"
                      aria-atomic="true"
                      tabIndex={-1}
                      className="max-w-prose scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-1 text-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                    >
                      <strong>{m.zone_editor_current_visibility({ visibility: visibilityName })}</strong>
                      {state.notice && state.notice !== 'restored' && (
                        <p>
                          {state.notice === 'reviewed'
                            ? m.zone_editor_review_done()
                            : state.notice === 'refreshed'
                              ? m.zone_editor_refreshed()
                              : state.notice === 'saved'
                                ? m.zone_editor_saved()
                                : m.zone_editor_published()}
                        </p>
                      )}
                      {state.notice === 'published' && dirty && <p>{m.zone_editor_draft_kept()}</p>}
                      <p className="text-muted-foreground">
                        {dirty && saved.zone.visibility !== 'private'
                          ? saved.zone.visibility === 'public'
                            ? m.zone_editor_save_public()
                            : m.zone_editor_save_unlisted()
                          : audience(saved.zone.visibility)}
                      </p>
                      {!loaded.permissions.publish &&
                        loaded.permissions.configure &&
                        dirty &&
                        saved.zone.visibility !== 'private' && <p>{m.zone_editor_no_publish()}</p>}
                    </div>
                    {!!review?.issues.length && (
                      <Button
                        variant="link"
                        className="ui-control h-auto px-0 text-start whitespace-normal"
                        disabled={disabled}
                        onClick={() => openReferences.current?.('fix')}
                      >
                        {m.zone_links_issues({ count: review.issues.length })}
                      </Button>
                    )}
                    <Button
                      className={actionButtonClass}
                      aria-describedby="zone-save-target zone-live-note"
                      disabled={editDisabled || !writeEnabled || !dirty || uploads.size > 0 || narrowing}
                      onClick={() => {
                        if (currentDraft() && session.snapshot().saved === saved) {
                          setOperation('save');
                          void session.save();
                        }
                      }}
                    >
                      {!simple
                        ? m.zone_editor_save()
                        : savedVisibility === 'private'
                          ? m.zone_guide_private_save()
                          : m.zone_guide_live()}
                    </Button>
                    {!simple && state.notice === 'saved' && !dirty && previewShortcut()}
                  </div>
                  <div
                    role="group"
                    aria-label={m.zone_editor_visibility()}
                    className="flex min-w-0 flex-col items-start gap-3"
                  >
                    {loaded.permissions.publish && (
                      <Field
                        className="w-full min-w-0 sm:w-auto"
                        data-invalid={invalid('zone-visibility')}
                        tabIndex={-1}
                        data-correction-section=""
                      >
                        <FieldLabel htmlFor="zone-visibility">{m.zone_editor_visibility()}</FieldLabel>
                        <ChoiceField<Visibility>
                          id="zone-visibility"
                          value={pendingVisibility ?? saved.zone.visibility}
                          disabled={disabled || !writeEnabled}
                          aria-invalid={invalid('zone-visibility')}
                          aria-describedby={['zone-live-note', 'zone-audience', descriptions['zone-visibility']]
                            .filter(Boolean)
                            .join(' ')}
                          items={(['private', 'unlisted', 'public'] as const).map((value) => ({
                            value,
                            label: visibilityLabel(value),
                          }))}
                          onValueChange={(value) => {
                            if (current() && writeEnabled) session.selectVisibility(value);
                          }}
                        />
                      </Field>
                    )}
                    <div id="zone-audience" role="status" className="max-w-prose space-y-1 text-sm empty:hidden">
                      {loaded.permissions.publish && saved.configuration.pages.length > 1 && (
                        <p className="text-muted-foreground wrap-anywhere">
                          {m.zone_guide_whole()}{' '}
                          {saved.configuration.pages
                            .map(({ route }) => (route ? '/' + route : m.zone_home()))
                            .join(' · ')}
                        </p>
                      )}
                      {pendingVisibility && (
                        <p>
                          <strong>
                            {m.zone_editor_pending_visibility({ visibility: visibilityLabel(pendingVisibility) })}
                          </strong>{' '}
                          {loaded.permissions.publish &&
                            dirty &&
                            (narrowing ? m.zone_editor_narrow_first() : m.zone_editor_widen_later())}
                        </p>
                      )}
                      {pendingVisibility &&
                        loaded.permissions.publish &&
                        (!dirty || pendingVisibility === 'unlisted') && (
                          <p className="text-muted-foreground">
                            {m.zone_editor_after_apply()} · {audience(pendingVisibility)}
                          </p>
                        )}
                    </div>
                    {loaded.permissions.publish ? (
                      <Button
                        className={actionButtonClass}
                        variant={narrowing && dirty ? 'default' : 'outline'}
                        aria-describedby="zone-save-target zone-live-note zone-audience"
                        disabled={disabled || !writeEnabled || !pendingVisibility || (dirty && !narrowing)}
                        onClick={() => {
                          if (
                            current() &&
                            session.snapshot().saved === saved &&
                            session.snapshot().pendingVisibility === pendingVisibility
                          ) {
                            setOperation('publish');
                            void session.publish();
                          }
                        }}
                      >
                        {simple && pendingVisibility === 'private' ? m.zone_guide_withdraw() : m.zone_editor_publish()}
                      </Button>
                    ) : pendingVisibility && loaded.permissions.configure ? (
                      <Button
                        className={actionButtonClass}
                        variant="outline"
                        disabled={disabled}
                        onClick={() => session.selectVisibility(saved.zone.visibility)}
                      >
                        {m.zone_editor_keep_visibility({ visibility: visibilityName })}
                      </Button>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          </section>
          <section
            id="zone-preview"
            className={cn('min-w-0 space-y-4 border-t border-border pt-5', simple && 'xl:border-s xl:ps-6')}
            aria-labelledby="zone-preview-heading"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="zone-preview-heading"
                tabIndex={-1}
                className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-xl font-semibold focus-visible:outline-2 focus-visible:outline-ring"
              >
                {m.rwzonehandoff_review()}
              </h2>
              {returnToEditor}
            </div>
            {state.conflict ? null : state.preview?.kind === 'changed' ? (
              <div role="alert" className="max-w-prose">
                <p>{m.rwzonehandoff_changed()}</p>
                <Button
                  variant="link"
                  className={cn(actionButtonClass, 'px-0')}
                  disabled={disabled}
                  onClick={async () => {
                    await readCurrent();
                    if (!currentDraft()) return;
                    const latest = session.snapshot();
                    if (latest.conflict?.resource.kind === 'ready' && !session.dirty() && !uploads.size) {
                      reloadingPage.current = { id: page?.id, preview: true };
                      session.resolve('reload');
                    } else {
                      editor.current?.querySelector<HTMLElement>('#zone-head-actions-heading')?.focus();
                    }
                  }}
                >
                  {m.zone_editor_refresh()}
                </Button>
              </div>
            ) : (
              <>
                {multiGuide && !dirty && (
                  <GuideAccess
                    saved={saved}
                    selected={selected}
                    locale={locale}
                    checks={state.guestChecks}
                    checking={state.checkingGuide}
                    readWaiting={readWaiting}
                    disabled={disabled}
                    guideChecks={state.guideChecks}
                    linkSummary={linkSummary}
                    onReview={() => openReferences.current?.('guest')}
                    onCheck={checkGuide}
                    onSelect={(index) => {
                      if (!currentDraft()) return;
                      setSelected(index);
                      session.clearPreview();
                      correct({ id: 'zone-selected-page' });
                    }}
                  />
                )}
                {canLink ? (
                  <div className="min-w-0 max-w-prose space-y-1">
                    <h3 id="zone-selected-page" tabIndex={-1} className="scroll-my-24">
                      <a
                        className="ui-touch-target inline-flex min-h-11 max-w-full items-center text-lg font-semibold wrap-anywhere underline underline-offset-4"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={m.zone_editor_open()}
                        aria-describedby="zone-reader-note zone-reader-new-tab"
                      >
                        <bdi lang={route ? undefined : name?.lang}>
                          {zonePageTitle(saved.zone, route, locale, savedTitle)}
                        </bdi>
                        <ExternalLink aria-hidden className="ms-2 size-4 shrink-0" />
                      </a>
                    </h3>
                    <p dir="ltr" className="text-sm text-muted-foreground wrap-anywhere select-text">
                      {href}
                    </p>
                    <p id="zone-reader-note" role="status" className="text-sm">
                      <strong className="font-medium">{visibilityName}</strong>
                      {audienceHint && (
                        <span className={guest === 'missing' ? 'font-medium' : 'text-muted-foreground'}>
                          {' '}
                          · {audienceHint}
                        </span>
                      )}
                    </p>
                    <span id="zone-reader-new-tab" className="sr-only">
                      {m.guide_new_tab()}
                    </span>
                    {dirty && <p className="text-sm text-muted-foreground">{m.zone_editor_preview_note()}</p>}
                  </div>
                ) : (
                  <p
                    id="zone-selected-page"
                    tabIndex={-1}
                    role="status"
                    className="scroll-my-24 text-sm text-muted-foreground"
                  >
                    {unavailable
                      ? zonePageTitle(saved.zone, route, locale)
                      : !ambiguous && savedPage?.route === route
                        ? m.zone_recovery_preview()
                        : m.rwzonehandoff_unsaved()}
                  </p>
                )}
                {state.preview?.kind === 'failure' && (
                  <EditorFailure failure={state.preview} locale={locale} context="preview" />
                )}
                {readWaiting && state.preview?.kind !== 'failure' && (
                  <p role="status">
                    {m.zone_editor_retry_after({
                      seconds: String(Math.max(1, Math.ceil(((state.readRetryAt ?? Date.now()) - Date.now()) / 1000))),
                    })}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {pendingPreview ? (
                    <SearchProgress
                      key={JSON.stringify([state.generation, route, locale, saved?.zone.revision])}
                      receipt={pendingPreview}
                      locale={locale}
                      retryAt={previewAt}
                      progress={<span role="status">{m.zone_preparing_message()}</span>}
                      limit={maxPreviewChecks}
                      suspended={disabled || dirty || !href}
                      canRead={() =>
                        currentDraft() && session.snapshot().preview === pendingPreview && !session.snapshot().busy
                      }
                      read={() => void session.preview(route, pendingPreview)}
                      onStop={() => session.stopPreview()}
                    />
                  ) : (
                    <Button
                      className={actionButtonClass}
                      variant={state.preview?.kind === 'ready' || guest === 'open' ? 'outline' : 'default'}
                      disabled={disabled || dirty || !href || readWaiting}
                      onClick={(event) => {
                        if (!current()) return;
                        previewRequest.current = event.currentTarget;
                        editor.current
                          ?.querySelector<HTMLElement>('#zone-preview-heading')
                          ?.scrollIntoView({ block: 'start' });
                        void session.preview(route);
                      }}
                    >
                      {state.preview?.kind === 'preparing' || state.preview?.kind === 'failure'
                        ? m.zone_editor_retry()
                        : simple && !multiGuide && savedVisibility !== 'private'
                          ? m.zone_guide_check()
                          : m.zone_editor_preview()}
                    </Button>
                  )}
                  {canCopy && (
                    <Button
                      className={actionButtonClass}
                      ref={copyTrigger}
                      variant={guest === 'open' ? 'default' : 'outline'}
                      aria-describedby="zone-reader-note"
                      disabled={disabled}
                      onClick={() => void copy()}
                    >
                      {savedVisibility === 'private'
                        ? m.zone_guide_copy_private()
                        : savedVisibility === 'unlisted'
                          ? m.zone_guide_copy_unlisted()
                          : m.zone_guide_copy_public()}
                    </Button>
                  )}
                  {canCopy && copied && (
                    <p role="status" className="text-sm" id="zone-copy-status">
                      {copied === 'copied' ? m.zone_editor_copied() : m.report_copy_recovery_description()}
                    </p>
                  )}
                </div>
                {canCopy && copied === 'failed' && href && (
                  <ShareLinkField
                    ref={manualLink}
                    aria-label={m.report_copy_recovery_link_label()}
                    aria-describedby="zone-copy-status"
                    value={new URL(href, window.location.origin).href}
                    onDismiss={() => {
                      setCopied(null);
                      copyTrigger.current?.focus();
                    }}
                  />
                )}
              </>
            )}
            {state.preview?.kind === 'ready' && state.preview.value.template.key === route ? (
              <Suspense fallback={<EditorLoading />}>
                <SavedPreview
                  page={state.preview.value}
                  request={previewRequest}
                  route={route}
                  locale={locale}
                  scope={saved.configuration.scope.map((id) => ({ id, label: filterLabel(id)?.text }))}
                  collections={mountOptions.kind === 'ready' ? mountOptions.value.items : []}
                  onEdit={
                    editDisabled
                      ? undefined
                      : (id) => {
                          if (!canEdit() || !page || session.snapshot().preview !== state.preview) return;
                          setComposing(true);
                          setBlock({ id, document: page.document });
                          correct({ id: 'zone-composition' });
                        }
                  }
                />
                {returnToEditor}
              </Suspense>
            ) : null}
          </section>
        </div>
      )}
      {saved && (
        <footer className="min-w-0 border-t pt-4">
          <NativeDisclosure label={m.zones_owner_trash_action()}>
            <p className="mb-3 max-w-prose text-muted-foreground">{m.zones_owner_confirm_description()}</p>
            {lifecycle}
          </NativeDisclosure>
        </footer>
      )}
    </article>
  );
}
