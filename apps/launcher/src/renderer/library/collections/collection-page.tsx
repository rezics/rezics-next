import { Button } from '@rezics/ui/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import {
  Ellipsis,
  FileArchive,
  FolderOpen,
  Heart,
  ImagePlus,
  Layers3,
  ListFilter,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { useState } from 'react';
import { collectionCreators } from '../../../plugins/builtin-plugins';
import { CollectionArt } from '../shelf/library-covers';
import type { LibraryGroup } from '../model/library-model';
import type { LibraryState } from '../model/library-state';

export function CollectionCards({ library }: { library: LibraryState }) {
  const [count, setCount] = useState(36);
  const { groups } = library.scope;
  return (
    <>
      <ul className="collection-grid" aria-label="Your collections">
        <li>
          <button
            className="collection-new"
            disabled={library.locked}
            onClick={() => library.setDialog({ type: 'new' })}
          >
            <Plus aria-hidden="true" />
            Create collection
          </button>
        </li>
        {groups.slice(0, count).map((group) => {
          const Icon = group.mode === 'favorites' ? Heart : group.mode === 'dynamic' ? ListFilter : Layers3;
          return (
            <li key={group.id}>
              <button
                className="collection-cover"
                onClick={() => library.browse(group.id)}
                title={group.title}
                aria-label={group.title + ' collection, ' + group.games.length + ' games'}
              >
                <CollectionArt group={group} />
                <span className="collection-caption">
                  <span className="collection-count">
                    <Icon aria-hidden="true" />
                    {group.games.length} {group.games.length === 1 ? 'game' : 'games'}
                  </span>
                  <strong>{group.title}</strong>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {count < groups.length && (
        <Button variant="outline" className="mt-4" onClick={() => setCount(count + 36)}>
          Show more collections
        </Button>
      )}
    </>
  );
}

export function CollectionPage({ library }: { library: LibraryState }) {
  return (
    <>
      <header className="shelf-heading">
        <h1>
          Collections <span>{library.scope.groups.length}</span>
        </h1>
      </header>
      {library.scope.all.length < library.index.all.length && (
        <p className="muted mb-4">Counts show games in this workspace. Collection edits apply across workspaces.</p>
      )}
      <CollectionCards library={library} />
    </>
  );
}

export function CollectionMenu({ library, group }: { library: LibraryState; group: LibraryGroup }) {
  const { id, mode } = group;
  const custom = mode === 'manual' || mode === 'dynamic';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" title="Collection options" aria-label="Collection options" />}
      >
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={() => library.setDialog({ type: 'cover', id })}>
          <ImagePlus />
          Collection cover
        </DropdownMenuItem>
        {custom && (
          <DropdownMenuItem onClick={() => library.setDialog({ type: 'rename', id })}>
            <Pencil />
            Rename collection
          </DropdownMenuItem>
        )}
        {mode === 'dynamic' && (
          <DropdownMenuItem onClick={() => library.setDialog({ type: 'rules', id })}>
            <ListFilter />
            Edit filters
          </DropdownMenuItem>
        )}
        {custom && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={() => library.setDialog({ type: 'delete', id })}>
              <Trash2 />
              Delete collection
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AddToCollection({
  library,
  group,
  create,
}: {
  library: LibraryState;
  group: LibraryGroup;
  create: (id: string) => void;
}) {
  const actions = collectionCreators.filter((entry) => entry.collection === group.id && entry.action !== 'tool');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="outline" size="sm" aria-label={'Add to ' + group.title} title={'Add to ' + group.title} />
        }
      >
        <Plus aria-hidden="true" /> Add
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" sideOffset={10} className="w-64">
        <DropdownMenuItem disabled={library.locked} onClick={() => library.setDialog({ type: 'add', id: group.id })}>
          <FolderOpen />
          Add existing instances
        </DropdownMenuItem>
        {actions.map(({ id, label, action }) => (
          <DropdownMenuItem key={id} onClick={() => create(id)}>
            {action === 'create' ? <Plus /> : <FileArchive />}
            {label}
          </DropdownMenuItem>
        ))}
        {group.mode !== 'provider' && (
          <DropdownMenuItem disabled={library.locked} onClick={() => create('local')}>
            <Upload />
            Import a game
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
