import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useContext, useLayoutEffect, useRef, useState, type ReactNode, type RefCallback } from 'react';
import { createPortal } from 'react-dom';
import { LibraryRailGroup, LibraryRailItem } from '@rezics/ui/library-rail';
import { dismissMenuForNavigation } from '@rezics/ui/menu';
import { Cover } from '@rezics/ui/cover';
import {
  BookOpenIcon,
  BookOpenTextIcon,
  FolderIcon,
  FolderGit2Icon,
  HeartIcon,
  LayersIcon,
  LibraryBigIcon,
  ListFilterIcon,
  PinIcon,
  PlusIcon,
} from 'lucide-react';
import { LibraryApplicationContext, useOperation, useSession } from '../application';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject } from '../../media/summary';
import { m } from '../../paraglide/messages.js';
import type { ContinueEntry } from '../continue/continue-source';
import type { LibraryNavigationEntry } from './library-nav';
import { useLibraryPanes } from './panes';
import { useRailReturn } from './rail-return';
import { MemberInspection } from './member-inspection';
import { RailMembers, useRailMembers, type RailMembersModel, type RailSelection } from './rail-members';

type RailReturn = ReturnType<typeof useRailReturn>;

function ContinueItems({
  locale,
  entries,
  railReturn,
}: {
  locale: string;
  entries: readonly ContinueEntry[];
  railReturn: RailReturn;
}) {
  return (
    <div className="mt-3 space-y-0.5 border-t pt-2">
      <h3 className="px-2 py-1 text-xs font-semibold text-muted-foreground">{m.library_continue()}</h3>
      {entries.map((entry) => {
        const href = entry.progress
          ? `/${locale}/library/progress/${encodeURIComponent(entry.progress.sessionId)}`
          : `/${locale}/library/progress?subjectId=${encodeURIComponent(entry.subjectId)}`;
        const cover = coverOf(entry.summary);
        return (
          <LibraryRailItem
            key={entry.subjectId}
            thumbnail={
              <Cover
                inline
                decorative
                size="fill"
                subject={coverSubject(entry.subjectId, entry.label, entry.summary)}
                cover={cover?.withheld ? null : cover}
                src={coverSrc}
              />
            }
            label={<bdi lang={entry.language}>{entry.label || m.subject_value_unlabelled()}</bdi>}
            render={(content) => (
              <a href={href} {...railReturn?.link(`progress:${entry.subjectId}`)}>
                {content}
              </a>
            )}
          />
        );
      })}
    </div>
  );
}

type RailProps = {
  locale: string;
  pages: readonly LibraryNavigationEntry[];
  pins: readonly LibraryNavigationEntry[];
  collections: readonly LibraryNavigationEntry[];
  count?: ReactNode;
  resume?: readonly ContinueEntry[] | undefined;
  currentDirectory?: string | undefined;
  privateLinks: boolean;
  host: (content: ReactNode, attach?: RefCallback<HTMLElement>) => ReactNode;
};

/** The rail owns expansion across shell and sheet replacement. A pin never supplies member authority. */
export function CollectionRail(props: RailProps) {
  const app = useContext(LibraryApplicationContext);
  const [expanded, expand] = useState<{ id: string; viewer: string } | null>(null);
  const targets = [...props.pins, ...props.collections];
  const group = expanded ? targets.find((entry) => entry.href && entry.id === expanded.id) : undefined;
  useLayoutEffect(() => {
    if (expanded && !group) expand(null);
  }, [expanded, group]);
  return app ? <LiveRail {...props} expand={expand} expanded={expanded} group={group} /> : <RailView {...props} />;
}

type Expansion = { id: string; viewer: string } | null;

function LiveRail({
  expanded,
  expand,
  group,
  ...props
}: RailProps & {
  expanded: Expansion;
  expand: (value: Expansion) => void;
  group: LibraryNavigationEntry | undefined;
}) {
  const session = useSession();
  const viewer = session.state === 'signed-in' ? session.subject : undefined;
  const railReturn = useRailReturn(props.privateLinks ? viewer : undefined);
  const canCreate = useOperation('collection.create');
  const canRead = useOperation('collection.get');
  const canList = useOperation('collection_member.list');
  const progress = useOperation('progress_session.list');
  const entries = useOperation('library_entry.list');
  const allowed = !!viewer && canRead && canList;
  const current = allowed && expanded?.viewer === viewer ? group : undefined;
  const members = useRailMembers(current?.id, viewer);
  useLayoutEffect(() => {
    if (expanded && !current) expand(null);
  }, [expanded, current, expand]);
  return (
    <RailView
      {...props}
      pages={props.pages.filter((entry) => entry.id !== 'visual-novels' || (viewer && entries && progress))}
      group={current}
      railReturn={railReturn}
      canCreate={canCreate}
      progress={progress}
      members={members}
      expand={allowed ? (id) => expand(id ? { id, viewer } : null) : undefined}
    />
  );
}

const idle: RailMembersModel = { state: 'idle', selections: [], rows: [], current: () => false };

function RailView({
  locale,
  pages,
  pins,
  collections,
  count,
  resume,
  currentDirectory,
  privateLinks,
  host,
  group,
  members = idle,
  expand,
  canCreate,
  progress,
  railReturn,
}: RailProps & {
  railReturn?: RailReturn;
  group?: LibraryNavigationEntry | undefined;
  members?: RailMembersModel;
  expand?: ((id: string | null) => void) | undefined;
  canCreate?: boolean;
  progress?: boolean;
}) {
  const workspace = useLibraryPanes('member');
  const [selected, select] = useState<{ selection: RailSelection; openerKey: string } | null>(null);
  // Paging moves the source back under its group and remounts the list inside the same rail.
  const moving = useRef<Element | null>(null);
  useLayoutEffect(() => {
    moving.current = null;
  }, [group?.id, workspace?.rail]);
  const all = pages.find((entry) => entry.id === 'collections');
  const directory = currentDirectory ?? all?.href ?? `/${locale}/library/collections`;
  function withinLibrary(path: string) {
    if (!privateLinks) return path;
    const url = new URL(path, 'https://rezics.invalid');
    url.searchParams.set('returnTo', directory);
    return url.pathname + url.search + url.hash;
  }
  const collectionLink = (entry: LibraryNavigationEntry) =>
    entry.href && entry.collection ? withinLibrary(entry.href) : entry.href;
  const active =
    workspace?.active === 'member' && selected && members.selections.includes(selected.selection) ? selected : null;

  useLayoutEffect(() => {
    if (selected && !active) {
      select(null);
      if (workspace?.active === 'member') workspace.inspect(null);
    }
  }, [active, selected, workspace]);

  function close() {
    workspace?.inspect(null);
    select(null);
    const openerKey = active?.openerKey;
    const host = workspace?.pane;
    requestAnimationFrame(() => {
      if (!members.current() || document.activeElement !== document.body) return;
      const target = Array.from(
        workspace?.rail?.parentElement?.querySelectorAll<HTMLAnchorElement>('a[data-library-occurrence]') ?? [],
      ).find((item) => item.dataset.libraryOccurrence === openerKey);
      if (target) target.focus();
      else host?.parentElement?.querySelector<HTMLElement>('[data-library-navigation] button')?.focus();
    });
  }
  function link(selection: RailSelection, content: ReactNode) {
    return (
      <a
        href={withinLibrary(selection.href)}
        data-library-occurrence={selection.key}
        aria-current={selection.key === active?.selection.key ? 'page' : undefined}
        data-menu-navigation-selection=""
        onClick={(event) => {
          if (
            !workspace?.pane ||
            event.button !== 0 ||
            event.defaultPrevented ||
            event.metaKey ||
            event.ctrlKey ||
            event.altKey ||
            event.shiftKey
          )
            return;
          event.preventDefault();
          if (!members.current()) return;
          workspace.inspect('member');
          select({ selection, openerKey: selection.key });
          dismissMenuForNavigation(event.currentTarget);
        }}
      >
        {content}
      </a>
    );
  }

  const inspecting = !!active || workspace?.active === 'entry';
  const memberList = group ? (
    <RailMembers
      model={members}
      label={group.label}
      moving={moving}
      current={active?.selection.key}
      renderLink={workspace ? link : undefined}
    />
  ) : null;
  const rows = (entries: readonly LibraryNavigationEntry[]) =>
    entries.map((entry) => {
      const open = entry.id === group?.id && !inspecting;
      const Icon = entry.pin ? PinIcon : entry.collection?.dynamic ? ListFilterIcon : FolderIcon;
      if (!entry.href)
        return (
          <div
            data-library-destination={entry.id}
            data-library-pin={entry.pin?.collectionId}
            key={entry.id}
            aria-disabled="true"
            aria-current={entry.current ? 'page' : undefined}
            className="min-w-0 text-muted-foreground"
          >
            <LibraryRailItem
              icon={<PinIcon />}
              label={entry.label}
              detail={<code className="text-xs wrap-anywhere">{entry.id}</code>}
            />
          </div>
        );
      return (
        <div key={entry.id} data-library-destination={entry.id} data-library-pin={entry.pin?.collectionId}>
          <LibraryRailGroup
            membersInPopover
            current={entry.current}
            icon={<Icon />}
            label={entry.label}
            count={entry.collection?.count}
            render={(content) => (
              <a
                href={collectionLink(entry)}
                {...railReturn?.link(entry.id, entry.current)}
                aria-current={entry.current ? 'page' : undefined}
              >
                {content}
              </a>
            )}
            {...(expand
              ? {
                  expanded: open,
                  disclosureLabel: (open ? m.library_workspace_collapse : m.library_workspace_expand)({
                    title: entry.label,
                  }),
                  onExpandedChange: (next: boolean) => {
                    if (inspecting) {
                      select(null);
                      workspace?.inspect(null);
                    }
                    expand(next ? entry.id : null);
                  },
                }
              : {})}
          >
            {open ? memberList : null}
          </LibraryRailGroup>
        </div>
      );
    });

  function shortcuts(entries: readonly LibraryNavigationEntry[], moreLabel: string) {
    const rest = entries.slice(8);
    return (
      <>
        {rows(entries.slice(0, 8))}
        {rest.length ? (
          <details open={rest.some((entry) => entry.current || entry.id === group?.id) || undefined}>
            <NativeDisclosureSummary className="ui-control-sm rounded-md px-2 py-2 text-sm font-medium hover:bg-accent">
              {moreLabel}
            </NativeDisclosureSummary>
            {rows(rest)}
          </details>
        ) : null}
      </>
    );
  }
  return (
    <>
      {host(
        <div data-library-rail className="space-y-0.5">
          {pages
            .filter((entry) => entry.id !== 'collections')
            .map((entry) => {
              const Icon =
                entry.id === 'tracked'
                  ? LibraryBigIcon
                  : entry.id === 'continue'
                    ? BookOpenIcon
                    : entry.id === 'visual-novels'
                      ? BookOpenTextIcon
                      : entry.id === 'resources'
                        ? FolderGit2Icon
                        : entry.collection?.liked
                          ? HeartIcon
                          : LayersIcon;
              return (
                <div key={entry.id} data-library-destination={entry.id}>
                  <LibraryRailItem
                    icon={<Icon />}
                    label={entry.label}
                    current={entry.current}
                    count={entry.collection?.count}
                    render={(content) => (
                      <a
                        href={collectionLink(entry)}
                        {...railReturn?.link(entry.id, entry.current)}
                        aria-current={entry.current ? 'page' : undefined}
                      >
                        {content}
                      </a>
                    )}
                  />
                </div>
              );
            })}
          {all ? (
            <div className="mt-3 border-t pt-2" data-library-destination="collections">
              <LibraryRailItem
                icon={<LayersIcon />}
                label={all.label}
                count={count}
                current={all.current}
                render={(content) => (
                  <a
                    href={directory}
                    {...railReturn?.link(all.id, all.current)}
                    aria-current={all.current ? 'page' : undefined}
                  >
                    {content}
                  </a>
                )}
                actions={
                  canCreate && !all.current ? (
                    <a
                      href={`/${locale}/collections/new`}
                      className="ui-touch-target inline-flex size-8 shrink-0 items-center justify-center rounded-md hover:bg-accent"
                      aria-label={m.library_collection_new()}
                      title={m.library_collection_new()}
                    >
                      <PlusIcon className="size-4" aria-hidden />
                    </a>
                  ) : null
                }
              />
            </div>
          ) : null}
          {pins.length ? (
            <div data-library-pin-shortcuts>
              <h3 className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
                {m.library_pin_pinned_section()}
              </h3>
              {shortcuts(pins, m.library_workspace_more_pins())}
            </div>
          ) : null}
          {collections.length ? (
            <div data-library-collections>
              <h3 className="px-2 py-1.5 text-xs font-semibold text-muted-foreground">
                {m.library_collections_heading()}
              </h3>
              {shortcuts(collections, m.library_workspace_more_collections())}
            </div>
          ) : null}
          {active && group ? (
            <section className="mt-3 border-t pt-2" data-library-member-source>
              <h3 className="px-2 py-1.5 text-xs font-semibold wrap-anywhere text-muted-foreground">{group.label}</h3>
              {memberList}
            </section>
          ) : null}
          <div ref={workspace?.attachRail} className="empty:hidden" data-library-source-list />
          {!group && !inspecting && progress && resume?.length ? (
            <ContinueItems entries={resume} locale={locale} railReturn={railReturn} />
          ) : null}
        </div>,
        railReturn?.attach,
      )}
      {active && group && workspace?.pane
        ? createPortal(
            <MemberInspection
              model={members}
              visit={active}
              listHref={withinLibrary(active.selection.href)}
              source={group.label}
              choose={(selection) => select({ ...active, selection })}
              close={close}
            />,
            workspace.pane,
          )
        : null}
    </>
  );
}
