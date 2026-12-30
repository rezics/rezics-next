import type { DriveNode, DriveProject, DriveVersion } from '@rezics/operations/drive';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Link } from '@tanstack/react-router';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ActionBar, ListToolbar, ToolbarButton } from '@rezics/ui/toolbar';
import {
  ArrowLeft,
  ArrowUp,
  Box,
  File,
  FileArchive,
  FileAudio,
  FileImage,
  FileText,
  FileVideo,
  Folder,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  Info,
  Package,
  Search,
  Trash2,
} from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import type { Address } from './address';
import { useRegisterHeaderSearchPreset } from '../search/header-search/preset';
import { Links, Offer, VersionAccess } from './links';
import { bytes, category, date, Pages, Reference, useCommand, useDrive, useRead, Waiting } from './state';
import { DownloadButton, UploadButton } from './transfers';

type Navigation = { address: Address; go: (next: Address) => void };
const projects = ['game', 'model', 'package'] as const;

function iconFor(node: DriveNode) {
  if (node.kind === 'project') return node.category === 'game' ? Gamepad2 : node.category === 'model' ? Box : Package;
  if (node.kind === 'folder') return Folder;
  const extension = node.name.split('.').at(-1)?.toLowerCase() ?? '';
  if (['zip', 'rar', 'tar', 'gz', '7z', 'zst'].includes(extension)) return FileArchive;
  if (['webp', 'png', 'jpg', 'jpeg', 'avif', 'gif', 'heic'].includes(extension)) return FileImage;
  if (['webm', 'mp4', 'mov', 'mkv'].includes(extension)) return FileVideo;
  if (['flac', 'ogg', 'wav', 'mp3', 'aac'].includes(extension)) return FileAudio;
  if (['pdf', 'txt', 'md', 'epub', 'docx'].includes(extension)) return FileText;
  return File;
}

function title(node: DriveNode) {
  return node.kind === 'project'
    ? category(node.category)
    : node.kind === 'folder'
      ? m.library_resource_folder()
      : node.version
        ? bytes(node.version.bytes)
        : m.drive_offline();
}

function location(folder: string | null): Address {
  return folder ? { folder } : {};
}

function projectRoot(node: DriveNode | undefined) {
  return node?.kind === 'project' ? node.id : (node?.projectId ?? null);
}

export function Files({ address, go }: Navigation) {
  const parentId = address.folder ?? null;
  const trash = address.view === 'trash';
  const parent = useRead('get', parentId ? { id: parentId } : null);
  const current = parent.value;
  const project = projectRoot(current);
  const { can } = useDrive();
  const [query, search] = useState('');
  const [adding, create] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  function inspect(event: MouseEvent<HTMLButtonElement>, id: string) {
    opener.current = event.currentTarget;
    go({ ...address, item: id });
  }
  useLayoutEffect(() => {
    if (address.item || !opener.current) return;
    const button = opener.current;
    opener.current = null;
    const frame = requestAnimationFrame(() => {
      if (button.isConnected) button.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [address.item]);
  const preset = useMemo(
    () => ({
      list: {
        label: m.drive_workspace_search(),
        compactPlaceholder: m.search_placeholder(),
        scopeLabel: m.drive_title(),
        query,
        maxLength: 180,
        onSubmit: (next: string) => search(next.trim().normalize('NFC')),
        spellCheck: false,
      },
    }),
    [query],
  );
  const mounted = useRegisterHeaderSearchPreset(trash || address.item ? null : preset);
  if (parentId && !current) return <Waiting result={parent} />;
  if (current && (current.kind === 'file' || current.trashedAt))
    return (
      <ActionBar label={m.drive_files()} context={<p role="alert">{m.drive_offline()}</p>}>
        <ToolbarButton label={m.drive_files()} onClick={() => go({})} />
      </ActionBar>
    );
  const up = current && (trash ? location(parentId) : location(current.parentId));
  const canCreate = !trash && !query;
  return (
    <>
      {address.item && (
        <Details
          key={address.item}
          inside={parentId === address.item}
          id={address.item}
          go={go}
          back={() =>
            go({
              ...location(parentId),
              ...(trash ? { view: 'trash' } : {}),
            })
          }
        />
      )}
      <div hidden={!!address.item}>
        <div className="grid min-w-0 gap-3">
          {!mounted && !trash && !address.item && (
            <form
              role="search"
              className="flex gap-1"
              onSubmit={(event) => {
                event.preventDefault();
                search(String(new FormData(event.currentTarget).get('query')).trim());
              }}
            >
              <Input
                name="query"
                type="search"
                defaultValue={query}
                placeholder={m.drive_workspace_search()}
                aria-label={m.drive_workspace_search()}
                maxLength={180}
              />
              <ToolbarButton type="submit" label={m.nav_search()} icon={<Search />} compact />
            </form>
          )}
          {(current || query || canCreate) && (
            <ListToolbar
              label={m.library_column_actions()}
              scopeClassName={current ? 'max-sm:basis-full' : undefined}
              scope={
                <>
                  {up && (
                    <ToolbarButton
                      label={trash ? m.atlas_reader_back() : m.drive_up()}
                      icon={<ArrowUp />}
                      compact
                      onClick={() => go(up)}
                    />
                  )}
                  {current && <h2 className="min-w-0 text-base font-semibold">{current.name}</h2>}
                  {current && !trash && (
                    <ToolbarButton
                      label={m.orders_details()}
                      icon={<Info />}
                      compact
                      onClick={(event) => inspect(event, current.id)}
                    />
                  )}
                  {project && !trash && (
                    <ToolbarButton
                      label={m.drive_project_trash()}
                      icon={<Trash2 />}
                      onClick={() => go({ view: 'trash', folder: project })}
                    />
                  )}
                </>
              }
              actions={
                <>
                  {canCreate && can('write') && (
                    <ToolbarButton
                      label={!parentId && can('publish') ? m.drive_new() : m.drive_folder()}
                      icon={<FolderPlus />}
                      aria-expanded={adding}
                      onClick={() => create(!adding)}
                    />
                  )}
                  {canCreate && can('upload') && <UploadButton parentId={parentId} />}
                </>
              }
            />
          )}
          {adding && canCreate && can('write') && (
            <NewFolder parentId={parentId} close={() => create(false)} open={(node) => go({ folder: node.id })} />
          )}
          {trash && (
            <Link
              to="/settings"
              hash="account"
              preload={false}
              className="text-sm font-medium underline underline-offset-4"
            >
              {m.settings_account_heading()} · {m.trash_title()}
            </Link>
          )}
          <Pages
            operation="list"
            input={trash ? { trash: true, parentId } : query ? { search: query, parentId } : { parentId }}
            title={trash ? m.knowledge_memo_trash() : m.drive_files()}
            empty={canCreate ? m.drive_empty() : m.drive_none()}
          >
            {(page) => {
              const peers = identityPeers(
                page.items,
                (row) => row.id,
                (row) => [row.name],
              );
              return (
                <>
                  <div className="flex items-center gap-5 border-b px-2 py-2 text-xs font-medium text-muted-foreground">
                    <span className="grow">{m.changes_name()}</span>
                    <span className="hidden w-36 text-end sm:block">{m.library_entry_management_updated()}</span>
                    <span className="w-24 text-end">
                      {m.catalogue_create_type()} / {m.library_size()}
                    </span>
                    <span className="w-9" />
                  </div>
                  <ul className="divide-y">
                    {page.items.map((node) => {
                      const Icon = iconFor(node);
                      const details = (event: MouseEvent<HTMLButtonElement>) => inspect(event, node.id);
                      const folder = !trash && node.kind !== 'file';
                      return (
                        <li
                          key={node.id}
                          className="grid min-w-0 grid-cols-[minmax(0,1fr)_2.25rem] items-center gap-x-3 px-2 hover:bg-muted/50"
                        >
                          <button
                            type="button"
                            className="flex min-h-13 min-w-0 grow items-center gap-3 rounded-sm py-2 text-start text-sm focus-visible:outline-ring sm:gap-5"
                            onClick={folder ? () => go({ folder: node.id }) : details}
                          >
                            <Icon
                              className={
                                node.kind === 'file'
                                  ? 'size-5 shrink-0 text-muted-foreground'
                                  : 'size-5 shrink-0 text-primary'
                              }
                              aria-hidden
                            />
                            <span className="min-w-0 grow">
                              <bdi className="font-medium">{node.name}</bdi>
                              {peers.has(node.id) && (
                                <span className="ms-1 text-xs font-mono text-muted-foreground">
                                  {shortenIdentifier(node.id, peers.get(node.id))}
                                </span>
                              )}
                              <span className="block text-xs text-muted-foreground sm:hidden">
                                {date(node.trashedAt ?? node.modifiedAt)}
                              </span>
                            </span>
                            <span className="hidden w-36 shrink-0 text-end text-muted-foreground sm:block">
                              {date(node.trashedAt ?? node.modifiedAt)}
                            </span>
                            <span className="w-24 shrink-0 text-end text-muted-foreground tabular-nums">
                              {title(node)}
                            </span>
                          </button>
                          {folder ? (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={m.orders_details() + ' · ' + node.name}
                              onClick={details}
                            >
                              <Info aria-hidden />
                            </Button>
                          ) : (
                            !trash &&
                            node.version && (
                              <DownloadButton key={node.version.id} version={node.version} name={node.name} compact />
                            )
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              );
            }}
          </Pages>
        </div>
      </div>
    </>
  );
}

function NewFolder({
  parentId,
  close,
  open,
}: {
  parentId: string | null;
  close: () => void;
  open: (node: DriveNode) => void;
}) {
  const { can } = useDrive();
  const command = useCommand();
  const [kind, choose] = useState<'folder' | DriveProject>('folder');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim().normalize('NFC');
    void command.run('folder', { name, parentId, ...(kind === 'folder' ? {} : { project: kind }) }, open);
  }
  return (
    <form onSubmit={submit} className="grid gap-3 bg-muted/40 p-3">
      <label className="grid gap-1 text-sm">
        {m.changes_name()}
        <Input autoFocus required name="name" maxLength={180} />
      </label>
      {!parentId && can('publish') && (
        <ChoiceField<'folder' | DriveProject>
          label={m.catalogue_create_type()}
          items={[
            { value: 'folder', label: m.library_resource_folder() },
            ...projects.map((value) => ({ value, label: m.drive_project() + ' · ' + category(value) })),
          ]}
          value={kind}
          onValueChange={choose}
        />
      )}
      <ActionBar label={m.drive_folder()}>
        <ToolbarButton type="submit" variant="default" label={m.library_copy_save()} disabled={command.busy} />
        <ToolbarButton label={m.action_cancel()} disabled={command.busy} onClick={close} />
      </ActionBar>
      {command.feedback}
    </form>
  );
}

function Details({ id, go, back, inside }: { id: string; go: Navigation['go']; back: () => void; inside: boolean }) {
  const result = useRead('get', { id });
  const node = result.value;
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (node) heading.current?.focus({ preventScroll: true });
  }, [node?.id]);
  return (
    <>
      <div className="flex min-w-0 items-center gap-2">
        <Button type="button" size="icon" variant="ghost" aria-label={m.atlas_reader_back()} onClick={back}>
          <ArrowLeft aria-hidden />
        </Button>
        {node && (
          <h2 tabIndex={-1} className="min-w-0 text-xl font-semibold focus:outline-none" ref={heading}>
            <bdi>{node.name}</bdi>
          </h2>
        )}
      </div>
      {node ? (
        <Item
          key={node.id + '-' + node.revision}
          node={node}
          back={inside ? () => go(location(node.parentId)) : back}
          go={go}
        />
      ) : (
        <Waiting result={result} />
      )}
    </>
  );
}

function Item({ node, back, go }: { node: DriveNode; back: () => void; go: Navigation['go'] }) {
  const { can } = useDrive();
  const [shared, toggleShares] = useState(false);
  const [action, set] = useState<'rename' | 'move' | 'trash' | 'transfer'>();
  const command = useCommand();
  const target = { id: node.id, revision: node.revision };
  const canTransfer = node.kind === 'project' || (node.kind === 'file' && !node.projectId);
  const current = node.version;
  const close = () => set(undefined);
  return (
    <>
      <section className="grid min-w-0 gap-3">
        <ActionBar
          label={m.library_column_actions()}
          context={
            <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              {!current && title(node)}
              <Reference value={node.id} label={node.name} />
            </span>
          }
        >
          {node.trashedAt ? (
            can('write') && (
              <ToolbarButton
                label={m.knowledge_memo_restore()}
                disabled={command.busy}
                variant="default"
                onClick={() => void command.run('restore', target, back)}
              />
            )
          ) : (
            <>
              {node.kind !== 'file' && (
                <ToolbarButton
                  label={m.collection_lists_go()}
                  icon={<FolderOpen />}
                  onClick={() => go({ folder: node.id })}
                />
              )}
              {current && can('upload') && <UploadButton parentId={node.parentId} replace={node} />}
              {can('write') && <ToolbarButton label={m.library_label_rename()} onClick={() => set('rename')} />}
              {can('write') && node.kind !== 'project' && (
                <ToolbarButton label={m.library_books_move()} onClick={() => set('move')} />
              )}
              {can('transfer') && canTransfer && (
                <ToolbarButton label={m.drive_transfer()} onClick={() => set('transfer')} />
              )}
              {can('write') && <ToolbarButton label={m.knowledge_memo_move()} onClick={() => set('trash')} />}
            </>
          )}
        </ActionBar>
        {action === 'rename' && (
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const name = String(new FormData(event.currentTarget).get('name')).trim().normalize('NFC');
              void command.run('edit', { ...target, name, parentId: node.parentId }, close);
            }}
          >
            <label>
              {m.changes_name()}
              <Input autoFocus required name="name" defaultValue={node.name} maxLength={180} />
            </label>
            <ActionBar label={m.library_label_rename()}>
              <ToolbarButton type="submit" variant="default" label={m.library_copy_save()} disabled={command.busy} />
              <ToolbarButton label={m.action_cancel()} onClick={close} disabled={command.busy} />
            </ActionBar>
          </form>
        )}
        {action === 'move' && <Move node={node} close={close} moved={(destination) => go(location(destination))} />}
        {action === 'trash' && (
          <ActionBar label={m.knowledge_memo_move()} context={<p className="text-sm">{m.drive_trash_hint()}</p>}>
            <ToolbarButton label={m.action_cancel()} onClick={close} disabled={command.busy} />
            <ToolbarButton
              label={m.knowledge_memo_move()}
              variant="destructive"
              disabled={command.busy}
              onClick={() => void command.run('trash', target, back)}
            />
          </ActionBar>
        )}
        {action === 'transfer' && <Offer node={node} close={close} />}
        {command.feedback}
      </section>
      {!node.trashedAt && (current || canTransfer) && (
        <div>
          <ToolbarButton
            label={m.drive_sent()}
            disclosure
            aria-expanded={shared}
            onClick={() => toggleShares(!shared)}
          />
          {shared && <Links queue="sent" title={m.drive_sent()} fileId={node.id} />}
        </div>
      )}
      {!node.trashedAt && current && (
        <section className="grid gap-3">
          <h2 className="text-lg font-semibold">{m.studio_revision_heading()}</h2>
          <Pages operation="versions" input={{ fileId: node.id }} title={m.studio_revision_heading()}>
            {(page) => (
              <ul className="divide-y">
                {page.items.map((version) => (
                  <Version key={version.id} node={node} version={version} current={current.id === version.id} />
                ))}
              </ul>
            )}
          </Pages>
        </section>
      )}
    </>
  );
}

function Move({ node, close, moved }: { node: DriveNode; close: () => void; moved: (folder: string | null) => void }) {
  const [parentId, open] = useState(node.projectId);
  const command = useCommand();
  const folder = useRead('get', parentId ? { id: parentId } : null);
  return (
    <div className="grid gap-2 border-y py-3">
      <p className="text-sm text-muted-foreground">{m.drive_folder_hint()}</p>
      {parentId && !folder.value ? (
        <Waiting result={folder} />
      ) : (
        <>
          <ActionBar
            label={m.library_books_move()}
            context={
              <>
                {folder.value && parentId !== node.projectId && (
                  <ToolbarButton label={m.drive_up()} icon={<ArrowUp />} onClick={() => open(folder.value!.parentId)} />
                )}
                {folder.value?.name ?? m.drive_files()}
              </>
            }
          >
            <ToolbarButton
              variant="default"
              label={m.drive_move_here()}
              disabled={command.busy || parentId === node.parentId}
              onClick={() =>
                void command.run('edit', { id: node.id, revision: node.revision, name: node.name, parentId }, () =>
                  moved(parentId),
                )
              }
            />
            <ToolbarButton label={m.action_cancel()} onClick={close} />
          </ActionBar>
          <Pages operation="list" input={{ parentId }} title={m.library_books_move()}>
            {(page) => {
              const folders = page.items.filter((row) => row.kind === 'folder' && row.id !== node.id);
              return folders.length ? (
                <ul>
                  {folders.map((row) => (
                    <li key={row.id}>
                      <ToolbarButton icon={<Folder />} label={row.name} onClick={() => open(row.id)} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="py-2 text-sm text-muted-foreground">{m.drive_none()}</p>
              );
            }}
          </Pages>
        </>
      )}
      {command.feedback}
    </div>
  );
}

function Version({ node, version, current }: { node: DriveNode; version: DriveVersion; current: boolean }) {
  const [remove, show] = useState(false);
  const command = useCommand();
  const { can } = useDrive();
  return (
    <li className="grid gap-2 py-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {current && <strong>{m.review_sources_current()}</strong>}
        {date(version.createdAt, true)} · {bytes(version.bytes)}{' '}
        <Reference value={version.id} label={m.definition_publication_version()} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        SHA-256 <Reference value={version.sha256} />
      </div>
      <VersionAccess version={version} name={node.name} />
      {!current && can('write') && (
        <ActionBar
          label={m.drive_delete_version()}
          context={remove && <p className="text-sm">{m.drive_version_trash_hint()}</p>}
        >
          {remove ? (
            <>
              <ToolbarButton label={m.action_cancel()} disabled={command.busy} onClick={() => show(false)} />
              <ToolbarButton
                label={m.drive_delete_version()}
                variant="destructive"
                disabled={command.busy}
                onClick={() => void command.run('removeVersion', { versionId: version.id })}
              />
            </>
          ) : (
            <ToolbarButton label={m.drive_delete_version()} onClick={() => show(true)} />
          )}
        </ActionBar>
      )}
      {command.feedback}
    </li>
  );
}
