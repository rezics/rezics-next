import type { ArticleDraft } from '@rezics/blog';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, History as HistoryIcon, Settings2 } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { firstCursorPage } from '../../search/visited-pages';
import { WritingTitle } from '../../studio/writing-title';
import { PageHeading } from '../../shell/page-heading';
import { AuthoringDepartureProvider, useAuthoringDeparture } from '../../threads/authoring-departure';
import { getBlogLinks } from '../bridge';
import { Body, type SnapshotPhase } from './body';
import { DraftComparison } from './comparison';
import { Details } from './details';
import {
  exactTime,
  normalized,
  openDraft,
  suggestedSlug,
  validateDraft,
  type EditorProps,
  type SavedDraft,
} from './draft';
import { History } from './history';
import { useImages } from './images';
import { Preview } from './preview';
import { Publication } from './publication';
import { denied, loadSource, useVisit, writable, type Source } from './visit';

export function BlogEditor(props: EditorProps) {
  const { locale, pageId, articleId, kind, subject } = props;
  return (
    <AuthoringDepartureProvider
      key={JSON.stringify([locale, pageId, articleId, kind, subject])}
      navigationContext={({ pathname, search }) => JSON.stringify([pathname, search])}
      navigationMessages={{
        title: m.blog_editor_leave(),
        unsaved: m.benchmark_leave_unsaved(),
        pending: m.thread_authoring_leave_pending(),
      }}
    >
      <OpenVisit {...props} />
    </AuthoringDepartureProvider>
  );
}

function OpenVisit(props: EditorProps) {
  const [attempt, retry] = useState(0);
  const [visit, setVisit] = useState<{ source: Source; signal: AbortSignal } | 'denied' | 'failed'>();
  const { api, subject, pageId, locale } = props;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setVisit(undefined);
    void loadSource(props, signal).then(
      (source) => {
        if (!signal.aborted) setVisit(writable(source, subject) ? { source, signal } : 'denied');
      },
      (error) => {
        if (!signal.aborted) setVisit(denied(error) ? 'denied' : 'failed');
      },
    );
    return () => controller.abort();
  }, [api, attempt]);
  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl space-y-5 px-1 py-3 sm:px-6 sm:py-5">
      {visit && typeof visit === 'object' ? (
        <Writing props={props} {...visit} />
      ) : (
        <>
          <a className="ui-touch-target text-sm underline" href={getBlogLinks(locale).manage(pageId) + '#articles'}>
            {m.studio_workspace_articles()}
          </a>
          {!visit ? (
            <p role="status">{m.studio_workspace_opening()}</p>
          ) : (
            <>
              <p role="alert">
                {visit === 'denied' ? m.own_drafts_selection_unavailable() : m.own_drafts_unavailable()}
              </p>
              <Button type="button" className="ui-control" onClick={() => retry(attempt + 1)}>
                {m.own_drafts_retry()}
              </Button>
            </>
          )}
        </>
      )}
    </div>
  );
}

type Panel = 'details' | 'publication' | 'history';
type Inspection =
  | { kind: 'working' }
  | { kind: 'revision'; selection: SavedDraft }
  | { kind: 'conflict'; source: Source };

function Writing({ props, source, signal }: { props: EditorProps; source: Source; signal: AbortSignal }) {
  const { api, pageId, locale, subject } = props;
  const links = getBlogLinks(locale);
  const host = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement>(null);
  const details = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [wide, setWide] = useState(false);
  const [{ page, saved }, setSource] = useState(source);
  const [work, setWork] = useState(() => openDraft(page, saved, props.kind ?? 'article'));
  const [fallback] = useState(() => 'post-' + crypto.randomUUID().slice(0, 8));
  const manualSlug = useRef(!!saved);
  const [phase, setPhase] = useState<SnapshotPhase>('ready');
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState('');
  const [invalid, setInvalid] = useState('');
  const [pages, setPages] = useState(() => firstCursorPage());
  const [panel, setPanel] = useState<Panel | null>(null);
  const [view, setView] = useState<Inspection | null>(null);
  const [generation, retire] = useState(0);
  const { draft } = work;
  const article = saved?.article;
  const canPublish = page.role === 'owner' || page.role === 'admin' || page.role === 'editor';

  useLayoutEffect(() => {
    if (!host.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWide(entry.contentRect.width >= 860);
    });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);

  function returnToTop() {
    requestAnimationFrame(() => {
      if (signal.aborted || !header.current) return;
      header.current.focus({ preventScroll: true });
      header.current.scrollIntoView({ block: 'start' });
    });
  }
  function inspect(next: Inspection | null) {
    setView(next);
    setPanel(null);
    returnToTop();
  }
  function adopt(next: Source, keep = false) {
    setSource(next);
    setPages(firstCursorPage());
    if (!keep) {
      setWork(openDraft(next.page, next.saved, work.kind));
      setPhase('ready');
      setDirty(false);
      retire((n) => n + 1);
    }
    inspect(null);
  }
  const visit = useVisit(props, signal, {
    close: () => {
      setNotice('');
      setInvalid('');
      setPanel(null);
      returnToTop();
    },
    leave: () => departure.release(),
    preview: (selection) => inspect({ kind: 'revision', selection }),
    refresh: (next, reason) => {
      if (reason === 'receipt') {
        adopt(next);
        setNotice(m.blog_editor_updated());
      } else if (
        (dirty || reason === 'unconfirmed') &&
        next.saved &&
        next.saved.article.versionId !== saved?.article.versionId
      ) {
        inspect({ kind: 'conflict', source: next });
      } else if (reason !== 'unconfirmed') {
        adopt(next, dirty);
        if (reason === 'conflict' && dirty) {
          // Creation can conflict on either the address or a newer category policy.
          const ruleChange = page.classification.revision !== next.page.classification.revision;
          setInvalid(!saved && !ruleChange ? m.blog_editor_slug_conflict() : m.blog_editor_check_fields());
          opener.current = details.current;
          setPanel('details');
        } else setNotice(m.blog_editor_reloaded());
      }
    },
  });
  const images = useImages(article?.articleId, subject, signal, (coverUrl) => change({ coverUrl }));
  const departure = useAuthoringDeparture(
    !visit.unavailable && (dirty || images.busy || phase !== 'ready' || visit.blocked),
    visit.blocked,
    pageId,
  );
  function edited() {
    visit.clear();
    setNotice('');
    setInvalid('');
    setDirty(true);
  }
  function change(values: Partial<ArticleDraft>) {
    if (!visit.current()) return;
    edited();
    setWork((current) => ({
      ...current,
      ...(values.title !== undefined && !manualSlug.current ? { slug: suggestedSlug(values.title, fallback) } : {}),
      draft: { ...current.draft, ...values },
    }));
  }
  function showPanel(next: Panel, button: HTMLElement | null) {
    opener.current = button;
    setPanel((current) => (current === next ? null : next));
  }
  function save() {
    if (!visit.current() || images.busy || phase !== 'ready' || !dirty || view) return;
    const candidate = normalized(work);
    // Validate the same option IDs against today's rules. A retired or restricted change still blocks saving.
    candidate.draft.filing = { ...candidate.draft.filing, policyRevision: page.classification.revision };
    const message = candidate.draft.title ? validateDraft(candidate, page, saved) : m.blog_editor_check_title();
    if (!candidate.draft.title) {
      setPanel(null);
      setInvalid(message);
      returnToTop();
      return;
    }
    if (message || (!saved && panel !== 'details')) {
      setInvalid(message);
      opener.current = details.current;
      setPanel('details');
      return;
    }
    void visit.send(
      article
        ? {
            op: 'saveArticle',
            pageId,
            articleId: article.articleId,
            expectedVersionId: article.versionId,
            draft: candidate.draft,
          }
        : { op: 'createArticle', pageId, ...candidate },
    );
  }

  const selected = view?.kind === 'revision' ? view.selection : view?.kind === 'conflict' ? view.source.saved : saved;
  const status =
    phase === 'pending'
      ? m.studio_workspace_snapshot_pending()
      : phase === 'failed'
        ? m.studio_workspace_snapshot_error()
        : dirty
          ? m.studio_workspace_unsaved()
          : saved
            ? m.own_drafts_saved_at() + ' · ' + exactTime(saved.revision.createdAt, locale)
            : m.studio_workspace_private_draft();
  const titles = {
    details: m.subject_details(),
    history: m.studio_workspace_versions(),
    publication: m.publication_review(),
  };
  const docked = panel === 'details' && wide;
  const busy = visit.blocked || images.busy || phase !== 'ready';

  if (visit.unavailable)
    return (
      <div className="space-y-3">
        <p role="alert">{m.own_drafts_selection_unavailable()}</p>
        <a href={links.desk()} className="ui-touch-target underline">
          {m.blog_admin_mine()}
        </a>
      </div>
    );

  return (
    <div ref={host} className="min-w-0 space-y-2 sm:space-y-4" data-private-writing>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 max-sm:w-full">
          <div className="flex items-center justify-between gap-2">
            <PageHeading ref={header} tabIndex={-1} className="text-lg leading-tight outline-none sm:text-xl">
              <a
                href={links.manage(pageId) + '#articles'}
                className="inline-flex min-h-9 max-w-full items-center gap-2 hover:underline"
              >
                <ArrowLeft className="size-4 shrink-0" aria-hidden />
                <bdi>{page.name}</bdi>
              </a>
              <span className="sr-only"> · {m.blog_editor_editor()}</span>
            </PageHeading>
            {saved && view?.kind !== 'conflict' && (
              <Button
                type="button"
                variant="ghost"
                aria-label={titles.history}
                title={titles.history}
                size="icon"
                className="ui-control"
                disabled={busy}
                onClick={(e) => showPanel('history', e.currentTarget)}
              >
                <HistoryIcon aria-hidden />
              </Button>
            )}
          </div>
          <p role="status" className="text-sm text-muted-foreground">
            {visit.busy ||
              (view?.kind === 'working'
                ? dirty
                  ? m.studio_workspace_preview_unsaved()
                  : m.studio_workspace_preview_saved()
                : view?.kind === 'conflict'
                  ? m.blog_editor_conflict()
                  : view
                    ? m.studio_workspace_preview_saved()
                    : notice || status)}
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {view ? (
            view.kind !== 'conflict' && (
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                disabled={visit.blocked}
                onClick={() => inspect(null)}
              >
                {m.studio_workspace_preview_close()}
              </Button>
            )
          ) : (
            <>
              <Button
                ref={details}
                type="button"
                variant={panel === 'details' ? 'secondary' : 'ghost'}
                className="ui-control max-sm:w-11 max-sm:px-0"
                aria-label={titles.details}
                title={titles.details}
                aria-expanded={panel === 'details'}
                onClick={(e) => showPanel('details', e.currentTarget)}
              >
                <Settings2 aria-hidden />
                <span className="max-sm:hidden">{titles.details}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={busy}
                onClick={() => inspect({ kind: 'working' })}
              >
                {m.studio_workspace_preview()}
              </Button>
              <Button type="button" className="ui-control" disabled={busy || !dirty} onClick={save}>
                {m.studio_workspace_save()}
              </Button>
            </>
          )}
          {saved && canPublish && view?.kind !== 'conflict' && (
            <Button
              type="button"
              className="ui-control"
              variant={dirty ? 'outline' : 'default'}
              disabled={dirty || busy}
              title={dirty ? m.blog_editor_save_to_publish() : titles.publication}
              onClick={(e) => showPanel('publication', e.currentTarget)}
            >
              {article?.current || article?.scheduled ? m.studio_release_region() : m.own_drafts_publish()}
            </Button>
          )}
        </div>
      </div>
      {!view && article && (article.current || article.scheduled) && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
          {article.current && (
            <a
              className="ui-touch-target text-foreground underline underline-offset-4"
              href={links.entry(pageId, article.slug, page.blogEnabled)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={m.blog_editor_open()}
            >
              {m.knowledge_published()} ·{' '}
              {article.current.visibility === 'public'
                ? m.library_visibility_public()
                : m.library_visibility_unlisted()}
            </a>
          )}
          {article.scheduled && (
            <span>
              {m.access_scheduled()} ·{' '}
              <time dateTime={article.scheduled.publishedAt}>{exactTime(article.scheduled.publishedAt, locale)}</time>
            </span>
          )}
        </div>
      )}
      {images.busy && (
        <p role="status" className="text-sm">
          {m.studio_workspace_upload_pending()}
        </p>
      )}
      {phase === 'failed' && (
        <p role="alert" className="text-destructive">
          {m.studio_workspace_snapshot_error()}
        </p>
      )}
      {invalid && panel !== 'details' && (
        <p role="alert" className="text-destructive">
          {invalid}
        </p>
      )}
      {visit.problem && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <p>{visit.problem}</p>
          {!saved && !visit.pending && !panel && (
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              disabled={busy}
              onClick={() => showPanel('details', details.current)}
            >
              {m.blog_editor_slug()}
            </Button>
          )}
          {visit.pending ? (
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              disabled={!!visit.busy}
              onClick={() => {
                if (visit.pending) void visit.send(visit.pending.command, visit.pending);
              }}
            >
              {m.studio_workspace_retry()}
            </Button>
          ) : (
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              disabled={busy}
              onClick={() => void visit.inspect()}
            >
              {saved ? m.studio_workspace_reload() : m.publication_refresh()}
            </Button>
          )}
        </div>
      )}
      {view && (
        <>
          {view.kind !== 'working' && selected && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-medium">
                {m.own_drafts_revision()} · {exactTime(selected.revision.createdAt, locale)}
              </span>
              <ResourceIdentifier label={m.own_drafts_revision()} value={selected.revision.revisionId} />
              {view.kind === 'conflict'
                ? !visit.blocked && (
                    <>
                      <Button type="button" className="ui-control" onClick={() => adopt(view.source, true)}>
                        {m.blog_editor_keep()}
                      </Button>
                      <Button type="button" className="ui-control" variant="outline" onClick={() => adopt(view.source)}>
                        {m.blog_editor_replace()}
                      </Button>
                    </>
                  )
                : selected.revision.revisionId !== article?.headRevisionId && (
                    <Button
                      type="button"
                      className="ui-control"
                      variant="outline"
                      disabled={busy || dirty}
                      onClick={() => {
                        setWork(openDraft(page, selected, work.kind));
                        retire((n) => n + 1);
                        edited();
                        setNotice(m.studio_workspace_restored());
                        inspect(null);
                      }}
                    >
                      {m.library_goodreads_use_draft()}
                    </Button>
                  )}
            </div>
          )}
          {view.kind === 'conflict' && selected ? (
            <DraftComparison
              key={selected.revision.revisionId}
              draft={work.draft}
              original={page}
              page={view.source.page}
              selected={selected}
              locale={locale}
              subject={subject}
            />
          ) : (
            <Preview
              locale={locale}
              subject={subject}
              page={page}
              work={view.kind === 'working' ? work : openDraft(page, selected, work.kind)}
              selected={view.kind === 'working' && dirty ? null : selected}
            />
          )}
        </>
      )}
      <div className={docked ? 'grid grid-cols-[minmax(0,1fr)_19rem] items-start gap-6' : 'min-w-0'}>
        <div hidden={!!view} className="mx-auto min-w-0 w-full max-w-4xl space-y-2">
          <div className="[&>textarea]:min-h-12 [&>textarea]:rounded-none [&>textarea]:border-0 [&>textarea]:border-b [&>textarea]:bg-transparent [&>textarea]:px-1 [&>textarea]:py-2 [&>textarea]:text-2xl [&>textarea]:font-semibold sm:[&>textarea]:text-3xl">
            <WritingTitle
              value={draft.title}
              maxLength={256}
              dir="auto"
              lang={work.language}
              disabled={visit.blocked}
              label={m.studio_workspace_title()}
              onTitle={(title) => change({ title })}
            />
          </div>
          {!article && panel !== 'details' && (
            <p className="text-sm text-muted-foreground">{m.blog_editor_upload_first()}</p>
          )}
          <Body
            key={generation}
            body={draft.body}
            images={images}
            language={work.language}
            phase={phase}
            signal={signal}
            disabled={visit.blocked || !!view}
            onPhase={(next) => {
              if (visit.current()) {
                edited();
                setPhase(next);
              }
            }}
            onChange={(body) => {
              change({ body });
              setPhase('ready');
            }}
            save={save}
          />
        </div>
        <ResponsiveDialog
          open={!!panel}
          id={id}
          title={titles[panel ?? 'details']}
          description={null}
          closeLabel={m.editor_workbench_close()}
          finalFocus={() => opener.current ?? false}
          onOpenChange={(open) => {
            if (!open) setPanel(null);
          }}
          inline={
            docked
              ? (mount) => (
                  <aside
                    className="min-w-0 space-y-3 border-s ps-5"
                    aria-label={titles.details}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && !e.defaultPrevented && !e.nativeEvent.isComposing) {
                        setPanel(null);
                        details.current?.focus();
                      }
                    }}
                  >
                    <h2 className="font-semibold">{titles.details}</h2>
                    <div ref={mount} />
                  </aside>
                )
              : undefined
          }
        >
          {panel === 'details' && (
            <div className="space-y-4">
              <Details
                work={work}
                images={images}
                page={page}
                saved={saved}
                disabled={visit.blocked}
                change={change}
                address={(values) => {
                  if (values.slug !== undefined) manualSlug.current = true;
                  edited();
                  setWork((current) => ({ ...current, ...values }));
                }}
              />
              {invalid && (
                <p role="alert" className="text-sm text-destructive">
                  {invalid}
                </p>
              )}
              {(!saved || !wide) && (
                <div className="sticky bottom-0 bg-background py-2">
                  <Button type="button" className="ui-control w-full" disabled={busy || !dirty} onClick={save}>
                    {saved ? m.studio_workspace_save() : m.studio_workspace_create()}
                  </Button>
                </div>
              )}
            </div>
          )}
          {panel === 'history' && article && (
            <History
              article={article}
              pages={pages}
              setPages={setPages}
              locale={locale}
              api={api}
              preview={(revisionId) => void visit.inspect(revisionId)}
            />
          )}
          {panel === 'publication' && saved && selected && !dirty && canPublish && (
            <Publication
              page={page}
              saved={saved}
              selected={selected}
              locale={locale}
              send={(command) => void visit.send(command)}
            />
          )}
        </ResponsiveDialog>
      </div>
    </div>
  );
}
