import { IdentifierDetail } from '../resource-identifier';
import { ResourceDetails } from '../resource-details';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, FileText, MoreHorizontal, Plus } from 'lucide-react';
import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@rezics/ui/shadcn/collapsible';
import { SidebarMenu, SidebarMenuItem } from '@rezics/ui/shadcn/sidebar';
import { ShellPathLink } from '../shell/path-link';
import {
  manuscriptPlacementLink,
  bookTocIndex,
  moveBookOccurrence,
  type BookTocIndex,
  type BookTocRow,
} from './book-toc';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { sameExact } from './contract';
import type { BookOrganizationRequest } from './book-organization-canvas';
import { HostedHistoryDisclosure } from './hosted-history-view';
import type { HostedHistoryBinding } from './hosted-history';
import type { StudioController, StudioState } from './controller';
import { TranslationHandoff } from './translation-handoff';
import './studio-navigation.css';

export function BookOrganizer({
  controller,
  state,
  onOpen,
  manuscriptHref,
  onOrganize,
  history,
}: {
  history?: HostedHistoryBinding;
  controller: StudioController;
  state: StudioState;
  manuscriptHref?: string | undefined;
  onOpen: (postId: string, title: string) => void;
  onOrganize: (request: BookOrganizationRequest) => void;
}) {
  const structure = state.structure;
  const adapter = useMemo(() => {
    if (!structure) return { outline: null, error: null };
    try {
      return { outline: bookTocIndex(structure), error: null };
    } catch {
      return { outline: null, error: true };
    }
  }, [structure]);
  const locale = getLocale();
  const contents = useRef<HTMLElement>(null);
  const selectedPost = state.selected?.source.revision.exact.postId;
  useLayoutEffect(() => {
    // A reused Post has no unique location. Do not guess which occurrence the author meant.
    const rows = contents.current?.querySelectorAll<HTMLElement>('[aria-current="true"]');
    if (rows?.length !== 1 || !selectedPost) return;
    const row = rows[0]!;
    const frame = window.requestAnimationFrame?.(() => {
      if (!row.isConnected || !row.getClientRects().length) return;
      // Scroll the rail or sheet only, leaving the editor and keyboard focus in place.
      for (let host = row.parentElement; host && host !== document.body; host = host.parentElement) {
        if (host.scrollHeight <= host.clientHeight || !/auto|scroll/.test(getComputedStyle(host).overflowY)) continue;
        const bounds = host.getBoundingClientRect();
        const active = row.getBoundingClientRect();
        if (active.top < bounds.top || active.bottom > bounds.bottom - active.height)
          host.scrollTop += active.top - bounds.top - host.clientHeight / 3;
        break;
      }
    });
    return () => window.cancelAnimationFrame?.(frame);
  }, [selectedPost, structure]);
  if (!structure) return null;
  if (adapter.error) return <p role="alert">{m.studio_book_outline_unavailable({}, { locale })}</p>;
  const outline = adapter.outline!;
  const editable = controller.canOrganize() && !state.busy && !controller.hasUnresolvedCommand();
  return (
    <section ref={contents} aria-label={m.studio_book_outline_label({}, { locale })} className="studio-toc studio-navigation">
      <div className="studio-section-heading">
        <h2>{m.studio_book_outline_heading({}, { locale })}</h2>
      </div>
      {!controller.canOrganize() ? (
        <p className="studio-help">{m.studio_book_organization_unavailable({}, { locale })}</p>
      ) : null}
      {outline.rows.length ? (
        <TocBranch
          parent={null}
          outline={outline}
          state={state}
          controller={controller}
          editable={editable}
          onOpen={onOpen}
          manuscriptHref={manuscriptHref}
          onOrganize={onOrganize}
        />
      ) : (
        <p>{m.studio_book_outline_empty({}, { locale })}</p>
      )}
      {controller.canOrganize() ? (
        <Button
          type="button"
          variant="ghost"
          size="lg"
          className="ui-control-lg studio-navigation-row studio-navigation-add"
          disabled={!editable}
          onClick={() => onOrganize({ kind: 'add' })}
        >
          <Plus aria-hidden="true" />
          {m.studio_book_add_heading({}, { locale })}
        </Button>
      ) : null}
      {history ? <HostedHistoryDisclosure key={structure.catalogueId} binding={history} /> : null}
      {history && controller.current() && controller.canBindChapterLanguage() && state.issue?.kind !== 'stale' ? (
        <TranslationHandoff
          key={`${controller.input.visitKey}:${history.accountId}:${structure.catalogueId}:${structure.revision}:${locale}`}
          accountId={history.accountId}
          catalogueId={structure.catalogueId}
          draftRevisionId={structure.revision}
          isCurrent={() => {
            const live = controller.snapshot();
            return (
              controller.current() &&
              history.isCurrent() &&
              controller.canBindChapterLanguage() &&
              live.structure?.catalogueId === structure.catalogueId &&
              live.structure.revision === structure.revision &&
              live.issue?.kind !== 'stale'
            );
          }}
          locale={locale}
        />
      ) : null}
      <ResourceDetails
        label={m.studio_book_structure_version({}, { locale })}
        locale={locale}
        className="studio-technical"
      >
        <p className="studio-help">
          {m.studio_book_outline_capacity(
            { count: outline.rows.length, limit: structure.limits.maxPlacements },
            { locale },
          )}
        </p>
        <dl>
          <IdentifierDetail label={m.studio_book_catalogue({}, { locale })} value={structure.catalogueId} />
          <IdentifierDetail label={m.exact_revision_id({}, { locale })} value={structure.revision} />
        </dl>
      </ResourceDetails>
    </section>
  );
}

function TocBranch({
  parent,
  outline,
  ...props
}: {
  parent: string | null;
  outline: BookTocIndex;
  state: StudioState;
  controller: StudioController;
  editable: boolean;
  manuscriptHref?: string | undefined;
  onOpen: (postId: string, title: string) => void;
  onOrganize: (request: BookOrganizationRequest) => void;
}) {
  const siblings = outline.children.get(parent) ?? [];
  return (
    <SidebarMenu className="studio-navigation-branch">
      {siblings.map((row) => (
        <TocEntry key={row.placement.occurrenceId} row={row} outline={outline} {...props} />
      ))}
    </SidebarMenu>
  );
}
function TocEntry({
  row,
  outline,
  state,
  controller,
  editable,
  onOpen,
  manuscriptHref,
  onOrganize,
}: {
  row: BookTocRow;
  outline: BookTocIndex;
  state: StudioState;
  controller: StudioController;
  editable: boolean;
  manuscriptHref?: string | undefined;
  onOpen: (postId: string, title: string) => void;
  onOrganize: (request: BookOrganizationRequest) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const { placement } = row;
  const locale = getLocale();
  const target = placement.target;
  const current = state.selected;
  const post = target.kind === 'chapter' && 'postId' in target.document ? target.document : null;
  const active = Boolean(post && current?.source.revision.exact.postId === post.postId);
  const pin =
    post &&
    current?.source.revision.exact.postId === post.postId &&
    !current.dirty &&
    !current.snapshotPending &&
    !current.uploading &&
    !current.invalid &&
    !sameExact(current.source.revision.exact, post)
      ? current.source.revision.exact
      : null;
  const actions: MenuEntry[] = [
    {
      type: 'item',
      label: m.studio_book_move_to({}, { locale }),
      disabled: !editable,
      onSelect: () => onOrganize({ kind: 'move', occurrenceId: placement.occurrenceId }),
    },
    ...(
      [
        {
          direction: 'up',
          label: m.studio_book_move_up_title({ title: placement.title }, { locale }),
        },
        {
          direction: 'down',
          label: m.studio_book_move_down_title({ title: placement.title }, { locale }),
        },
        {
          direction: 'in',
          label: m.studio_book_nest_title({ title: placement.title }, { locale }),
        },
        {
          direction: 'out',
          label: m.studio_book_unnest_title({ title: placement.title }, { locale }),
        },
      ] as const
    ).map(({ direction, label }): MenuEntry => ({
      type: 'item',
      label,
      disabled: !editable || !moveBookOccurrence(row, direction, outline),
      onSelect: () => {
        const structure = controller.snapshot().structure;
        if (!structure) return;
        const latest = bookTocIndex(structure);
        const source = latest.byId.get(placement.occurrenceId);
        const current = source ? moveBookOccurrence(source, direction, latest) : null;
        if (current) void controller.organize(current);
      },
    })),
  ];
  if (target.kind === 'chapter' && controller.canBindChapterLanguage())
    actions.push({
      type: 'item',
      label: m.studio_book_language_heading({}, { locale }),
      disabled: !editable,
      onSelect: () => onOrganize({ kind: 'language', occurrenceId: placement.occurrenceId }),
    });
  if (pin)
    actions.push({
      type: 'item',
      label: m.studio_book_use_saved_version({}, { locale }),
      disabled: !editable,
      onSelect: () => void controller.organize({ kind: 'pin', occurrenceId: placement.occurrenceId, document: pin }),
    });
  actions.push(
    { type: 'separator' },
    {
      type: 'item',
      label: m.studio_book_rename({}, { locale }),
      disabled: !editable,
      onSelect: () => onOrganize({ kind: 'rename', occurrenceId: placement.occurrenceId }),
    },
    {
      type: 'destructive',
      label: m.studio_book_remove({}, { locale }),
      disabled: !editable,
      onSelect: () => onOrganize({ kind: 'remove', occurrenceId: placement.occurrenceId }),
    },
  );
  const entry = (
    <>
      <div
        className="studio-navigation-entry"
        data-current={active || undefined}
        style={{ marginInlineStart: `${Math.min(row.depth, 8) * 0.75}rem` }}
      >
        {post ? (
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="ui-control-lg studio-navigation-row"
            aria-current={active ? 'true' : undefined}
            disabled={Boolean(state.busy) || controller.hasUnresolvedCommand()}
            onClick={() => onOpen(post.postId, placement.title)}
          >
            <FileText aria-hidden="true" />
            <span>{placement.title}</span>
          </Button>
        ) : target.kind === 'chapter' && manuscriptHref && state.structure && !state.busy && !controller.hasUnresolvedCommand() ? (
          <ShellPathLink
            className="ui-control-lg studio-navigation-row px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ring"
            {...manuscriptPlacementLink(manuscriptHref, placement.occurrenceId, state.structure.revision)}
            aria-label={m.studio_book_edit_chapter({ title: placement.title }, { locale })}
          >
            <FileText className="size-4" aria-hidden="true" />
            <span>{placement.title}</span>
          </ShellPathLink>
        ) : target.kind === 'chapter' ? (
          <span className="studio-navigation-row">
            <FileText aria-hidden="true" />
            <span>{placement.title}</span>
          </span>
        ) : (
          <CollapsibleTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="lg"
                className="ui-control-lg studio-navigation-row studio-navigation-part"
              />
            }
          >
            <ChevronRight className="studio-navigation-chevron" aria-hidden="true" />
            <span>{placement.title}</span>
          </CollapsibleTrigger>
        )}
        <Menu
          title={m.studio_book_organize_title({ title: placement.title }, { locale })}
          entries={actions}
          navigationScope={controller}
          trigger={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target studio-navigation-actions"
              aria-label={m.studio_book_organize_title({ title: placement.title }, { locale })}
            >
              <MoreHorizontal aria-hidden="true" />
            </Button>
          }
        />
      </div>
      {target.kind === 'part' ? (
        <CollapsibleContent keepMounted>
          <TocBranch
            parent={placement.occurrenceId}
            outline={outline}
            state={state}
            controller={controller}
            editable={editable}
            onOpen={onOpen}
            manuscriptHref={manuscriptHref}
            onOrganize={onOrganize}
          />
        </CollapsibleContent>
      ) : null}
    </>
  );
  return target.kind === 'part' ? (
    <Collapsible open={expanded} onOpenChange={setExpanded} render={<SidebarMenuItem />}>
      {entry}
    </Collapsible>
  ) : (
    <SidebarMenuItem>{entry}</SidebarMenuItem>
  );
}
