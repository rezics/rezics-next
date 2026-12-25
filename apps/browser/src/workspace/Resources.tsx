import { ListRow } from '@rezics/ui/list-row';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Globe2,
  MoreHorizontal,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { address, protocols } from '../remote/catalog';
import { Dialog, field } from './common';
import type { Editor } from './Editors';
import { ancestors, dissolveFolder, folderPath, moveLink, saveFolder, setCollapsed } from './folders';
import { isLocal, isServer, openItem, siteLabel, type Item, type Run, type Workspace } from './library';
import type { LinkFolder } from './store';

const icons = { site: Globe2, file: FileText, directory: Folder };
export const resourceIcon = (item: Item) => (isServer(item) ? protocols[item.kind].icon : icons[item.kind]);
export function detail(item: Item) {
  if (isLocal(item)) return item.kind === 'file' ? 'Local file' : 'Local folder';
  if (isServer(item)) return protocols[item.kind].title + ' · ' + address(item);
  return siteLabel(item.url);
}

type Change =
  | { action: 'create'; parent?: string }
  | { action: 'edit' | 'remove'; folder: LinkFolder }
  | { action: 'move'; item: Item };

function Organize({ space: initial, change, close }: { space: Workspace; change: Change; close: () => void }) {
  // A removed destination must not silently reset the form to the top level.
  const [space] = useState(initial);
  const folders = space.folders ?? [];
  if (change.action === 'remove') {
    const folder = change.folder;
    return (
      <Dialog
        title="Remove workspace folder?"
        close={close}
        danger
        label="Remove folder"
        save={() => dissolveFolder(space, folder)}
      >
        <p>
          Move all links and folders inside <bdi>{folder.name}</bdi> up one level. Files on disk stay where they are.
        </p>
      </Dialog>
    );
  }
  const original = change.action === 'edit' ? change.folder : undefined;
  const item = change.action === 'move' ? change.item : undefined;
  const parent = change.action === 'create' ? change.parent : (original?.parent ?? item?.folderId);
  const destinations = folders
    .filter((folder) => !original || !ancestors(folders, folder.id).some((entry) => entry.id === original.id))
    .map((folder) => ({ id: folder.id, path: folderPath(folders, folder.id) }))
    .sort((a, b) => a.path.localeCompare(b.path));
  return (
    <Dialog
      title={item ? 'Move link' : original ? 'Edit workspace folder' : 'New workspace folder'}
      close={close}
      label={item ? 'Move link' : original ? 'Save' : 'Create folder'}
      save={(data) => {
        const target = field(data, 'folder') || undefined;
        return item ? moveLink(space, item, target) : saveFolder(space, field(data, 'name'), target, original);
      }}
    >
      {item ? (
        <div>
          <bdi>{item.name}</bdi>
          <p>
            <bdi>{detail(item)}</bdi>
          </p>
        </div>
      ) : (
        <Label className="grid min-w-0 gap-2">
          Folder name
          <Input name="name" required maxLength={80} defaultValue={original?.name} />
        </Label>
      )}
      <Label className="grid min-w-0 gap-2">
        Inside
        <NativeSelect className="w-full min-w-0 [&_select]:min-h-11" name="folder" defaultValue={parent ?? ''}>
          <option value="">{space.name} · Top level</option>
          {destinations.map(({ id, path }) => (
            <option key={id} value={id}>
              {path}
            </option>
          ))}
        </NativeSelect>
      </Label>
      {!item && <p>Organize links in this workspace. Your files on disk stay where they are.</p>}
    </Dialog>
  );
}

function LinkRow({
  item,
  space,
  edit,
  run,
  change,
  drag,
}: {
  item: Item;
  space: Workspace;
  edit: (editor: Editor) => void;
  run: Run;
  change: (change: Change) => void;
  drag: (item?: Item) => void;
}) {
  const Icon = resourceIcon(item);
  const description = detail(item);
  const showDetail = item.kind !== 'site' || item.name !== description;
  const label = showDetail ? item.name + ' · ' + description : item.name;
  const more = useRef<HTMLButtonElement>(null);
  return (
    <ListRow
      draggable={!!space.folders?.length}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        drag(item);
      }}
      onDragEnd={() => drag()}
    >
      <Button variant="ghost" className="row-main" onClick={() => run(() => openItem(item, space.id))}>
        <span className="tile" data-kind={item.kind}>
          <Icon />
        </span>
        <span className="row-label">
          <bdi className={isLocal(item) ? 'local-name' : undefined}>{item.name}</bdi>
          {showDetail && <small className="destination">{description}</small>}
        </span>
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        className="ui-touch-target"
        title="Edit link"
        aria-label={'Edit ' + label}
        onClick={() =>
          edit(
            isLocal(item)
              ? { kind: 'local', item }
              : isServer(item)
                ? { kind: 'server', item }
                : { kind: 'site', item },
          )
        }
      >
        <Pencil />
      </Button>
      <Menu
        title={label}
        entries={[
          ...(space.folders?.length
            ? [
                {
                  type: 'item' as const,
                  label: 'Move to folder',
                  icon: <FolderInput />,
                  onSelect: () => change({ action: 'move', item }),
                },
              ]
            : []),
          {
            type: 'destructive',
            label: 'Remove link',
            icon: <Trash2 />,
            onSelect: () => {
              if (more.current) edit({ kind: 'remove', item, trigger: more.current });
            },
          },
        ]}
        trigger={
          <Button
            variant="ghost"
            ref={more}
            size="icon-sm"
            className="ui-touch-target"
            aria-label={'Manage link ' + label}
            title="Manage link"
          >
            <MoreHorizontal />
          </Button>
        }
      />
    </ListRow>
  );
}

export function Resources({
  space,
  items,
  edit,
  run,
  actions,
}: {
  space: Workspace;
  items?: Item[];
  edit: (editor: Editor) => void;
  run: Run;
  actions?: ReactNode;
}) {
  const [change, organize] = useState<Change>();
  const [dragging, drag] = useState<Item>();
  const folders = space.folders ?? [];
  const byFolder = new Map<string | undefined, Item[]>();
  for (const item of items ?? space.items) {
    const key = items ? undefined : item.folderId;
    if (!byFolder.has(key)) byFolder.set(key, []);
    byFolder.get(key)!.push(item);
  }
  function dropTarget(id?: string) {
    if (!dragging || dragging.folderId === id) return {};
    const move = () => {
      run(() => moveLink(space, dragging, id));
      drag(undefined);
    };
    return {
      onDragOver: (e: React.DragEvent) => {
        e.preventDefault();
        e.currentTarget.setAttribute('data-drop', '');
      },
      onDragLeave: (e: React.DragEvent) => e.currentTarget.removeAttribute('data-drop'),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        e.currentTarget.removeAttribute('data-drop');
        move();
      },
    };
  }
  function branch(parent?: string, level = 0): ReactNode {
    const links = byFolder.get(parent) ?? [];
    const children = items ? [] : folders.filter((folder) => folder.parent === parent);
    return (
      <>
        {children.map((folder) => (
          <div key={folder.id} className="link-folder">
            <div className="folder-heading">
              <Button
                variant="ghost"
                aria-expanded={!folder.collapsed}
                onClick={() => run(() => setCollapsed(space, folder))}
                {...dropTarget(folder.id)}
              >
                {folder.collapsed ? <ChevronRight /> : <ChevronDown />}
                {folder.collapsed ? <Folder /> : <FolderOpen />}
                <bdi>{folder.name}</bdi>
              </Button>
              <Menu
                title={folder.name}
                entries={[
                  {
                    type: 'item',
                    label: 'New subfolder',
                    icon: <FolderPlus />,
                    onSelect: () => organize({ action: 'create', parent: folder.id }),
                  },
                  {
                    type: 'item',
                    label: 'Edit folder',
                    icon: <Pencil />,
                    onSelect: () => organize({ action: 'edit', folder }),
                  },
                  {
                    type: 'destructive',
                    label: 'Remove folder',
                    icon: <Trash2 />,
                    onSelect: () => organize({ action: 'remove', folder }),
                  },
                ]}
                trigger={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="ui-touch-target"
                    aria-label={'Manage folder ' + folder.name}
                  >
                    <MoreHorizontal />
                  </Button>
                }
              />
            </div>
            {!folder.collapsed && (
              <div className={level < 3 ? 'folder-contents' : undefined}>{branch(folder.id, level + 1)}</div>
            )}
          </div>
        ))}
        {links.length > 0 && (
          <ul className="rows">
            {links.map((item) => (
              <LinkRow key={item.id} {...{ item, space, edit, run, change: organize, drag }} />
            ))}
          </ul>
        )}
        {!links.length && !children.length && (
          <p className="empty">
            {parent
              ? 'Move links here from their menu.'
              : 'Pin a site, choose a local file or save a server to get started.'}
          </p>
        )}
      </>
    );
  }
  return (
    <>
      {!items && (
        <div className="section-head">
          <h2 {...dropTarget()}>Saved resources</h2>
          <div className="actions">
            {actions}
            <Button
              variant="ghost"
              size="sm"
              className="ui-touch-target"
              onClick={() => organize({ action: 'create' })}
            >
              <FolderPlus />
              <span className="max-sm:sr-only">New folder</span>
            </Button>
          </div>
        </div>
      )}
      {branch()}
      {change && <Organize space={space} change={change} close={() => organize(undefined)} />}
    </>
  );
}
