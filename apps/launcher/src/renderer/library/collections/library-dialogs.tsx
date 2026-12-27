import { libraryLimits, type Instance, type LibraryChange, type LibraryFilter } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { FolderPlus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Failure, useAction } from '../../actions';
import { GameArt, CollectionArt, CoverEditor, forgetCover } from '../shelf/library-covers';
import { FilterFields } from '../sidebar/library-filters';
import { gameTerms, hasFilter, predicate } from '../model/library-model';
import type { LibraryDialogState, LibraryState } from '../model/library-state';
import { instanceMetadata } from '../shelf/installed-games';

export function LibraryDialogs({ library }: { library: LibraryState }) {
  const dialog = library.dialog;
  if (!dialog) return null;
  const target = 'id' in dialog ? dialog.id : dialog.game?.id;
  return <LibraryDialog key={dialog.type + ':' + (target ?? '')} library={library} dialog={dialog} />;
}

function LibraryDialog({ library, dialog }: { library: LibraryState; dialog: LibraryDialogState }) {
  const { data, index, edit, browse, setDialog } = library;
  // Pin drafts to what the player saw. Immediate membership toggles use the displayed state instead.
  const [openedAt] = useState(data?.revision);
  const item = 'id' in dialog ? index.groups.find((group) => group.id === dialog.id) : undefined;
  const [title, setTitle] = useState(dialog.type === 'rename' ? (item?.title ?? '') : '');
  const [filter, setFilter] = useState<LibraryFilter>(
    dialog.type === 'new' ? (dialog.filter ?? {}) : (item?.filter ?? {}),
  );
  const [dynamic, setDynamic] = useState(dialog.type === 'rules' || (dialog.type === 'new' && !!dialog.filter));
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(new Set<string>());
  const [limit, setLimit] = useState(40);
  const action = useAction();
  const close = () => setDialog(undefined);
  let heading = 'Collection unavailable';
  let description = 'This collection has changed. Close this window and choose another collection.';
  let content: ReactNode;
  let submit: (() => Promise<void>) | undefined;
  let confirm = '';
  let disabled = library.locked;
  const apply = async (change: LibraryChange) => {
    await edit(change, openedAt);
    close();
  };
  const mode = dialog.type;
  const editing = mode === 'new' || mode === 'rules';

  if (mode === 'new' || (item && (mode === 'rename' || mode === 'rules'))) {
    heading =
      mode === 'rename'
        ? 'Rename collection'
        : mode === 'rules'
          ? 'Edit filters'
          : dynamic
            ? 'New dynamic collection'
            : 'New collection';
    description =
      mode === 'rename'
        ? 'This changes the name in every workspace. Games stay in place.'
        : dynamic
          ? 'These filters apply to your entire library. Matching games join automatically.'
          : dialog.type === 'new' && dialog.game
            ? 'The selected game will join this collection across workspaces.'
            : 'Collections are shared across workspaces. Choose games after creating this collection.';
    confirm = mode === 'new' ? 'Create collection' : 'Save changes';
    disabled ||= (mode !== 'rules' && !title.trim()) || (dynamic && !hasFilter(filter));
    submit = async () => {
      if (mode === 'rename' && item) return apply({ action: 'rename', id: item.id, title });
      if (mode === 'rules' && item) return apply({ action: 'filter', id: item.id, filter });
      const result = await edit(
        {
          action: 'create',
          title,
          ...(dynamic && { filter }),
          ...(dialog.type === 'new' && dialog.game && !dynamic && { instanceIds: [dialog.game.id] }),
        },
        openedAt,
      );
      const id = result.collections.at(-1)?.id;
      close();
      if (id) browse(id);
    };
    const count = index.all.filter(predicate(filter, index.favorites, index.lastPlayed, index.journals)).length;
    content = (
      <>
        {mode !== 'rules' && (
          <label className="grid gap-2 text-sm">
            Collection name
            <Input
              autoFocus
              name="collectionName"
              autoComplete="off"
              value={title}
              placeholder="Weekend games"
              maxLength={libraryLimits.title}
              disabled={action.pending}
              onChange={(event) => setTitle(event.currentTarget.value)}
            />
          </label>
        )}
        {dialog.type === 'new' && !dialog.game && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={dynamic} onCheckedChange={setDynamic} />
            Choose games with filters
          </label>
        )}
        {editing && dynamic && (
          <>
            <FilterFields instances={index.all} filter={filter} change={setFilter} full />
            <p role="status" className="muted">
              {hasFilter(filter)
                ? count + (count === 1 ? ' matching game' : ' matching games') + ' in your library'
                : 'Choose a filter or enter a search term.'}
            </p>
          </>
        )}
      </>
    );
  } else if (mode === 'delete' && item) {
    heading = 'Delete ' + item.title + '?';
    description =
      'This removes the collection and its cover from every workspace. Games, mods and saves stay in place.';
    confirm = 'Delete collection';
    submit = async () => {
      await apply({ action: 'delete', id: item.id });
      forgetCover(item.id);
    };
  } else if (mode === 'cover' && item) {
    heading = item.title;
    description = 'This cover appears in every workspace on this device.';
    content = (
      <div className="flex items-center gap-4">
        <span className="edit-cover">
          <CollectionArt group={item} />
        </span>
        <CoverEditor id={item.id} />
      </div>
    );
  } else if (mode === 'manage') {
    const game = dialog.game;
    const edition = index.editionLabels.get(game.id);
    heading = edition ? game.name + ' · ' + edition : game.name;
    description =
      'Collection and cover changes apply across workspaces. Removing a game from a collection keeps its files.';
    const choices = index.groups.filter(
      (group) => group.mode !== 'dynamic' && (!group.eligible || group.eligible.has(game.id)),
    );
    content = (
      <>
        <div className="flex items-center gap-4">
          <span className="edit-cover portrait">
            <GameArt game={game} />
          </span>
          <CoverEditor id={game.id} />
        </div>
        <fieldset className="check-options max-h-48 overflow-y-auto">
          <legend>Collections</legend>
          {choices.map((group) => (
            <label key={group.id}>
              <Checkbox
                checked={group.members.has(game.id)}
                disabled={action.pending || disabled}
                onCheckedChange={(include) =>
                  void action.run(() => edit({ action: 'membership', id: group.id, instanceIds: [game.id], include }))
                }
              />
              {group.title}
            </label>
          ))}
        </fieldset>
        <Button
          className="justify-self-start"
          variant="outline"
          size="sm"
          disabled={action.pending || disabled}
          onClick={() => setDialog({ type: 'new', game })}
        >
          <FolderPlus aria-hidden="true" />
          New collection
        </Button>
      </>
    );
  } else if (mode === 'add' && item) {
    heading = 'Add existing instances';
    description =
      'Add games from your entire library to ' + item.title + '. This leaves workspace membership unchanged.';
    const available = index.all.filter(
      (game) => !item.members.has(game.id) && (!item.eligible || item.eligible.has(game.id)),
    );
    const shown = available.filter((game) => gameTerms(game).includes(query.trim().normalize('NFKC').toLowerCase()));
    const toggle = (game: Instance, include: boolean) =>
      setSelected((current) => {
        const updated = new Set(current);
        if (include) updated.add(game.id);
        else updated.delete(game.id);
        return updated;
      });
    const valid = [...selected].every((id) => available.some((game) => game.id === id));
    content = available.length ? (
      <>
        <Input
          type="search"
          name="existingQuery"
          autoFocus
          aria-label="Find existing instances"
          placeholder="Search by title or version"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <div className="existing-games">
          {shown.slice(0, limit).map((game) => (
            <label key={game.id}>
              <Checkbox
                checked={selected.has(game.id)}
                disabled={action.pending || (!selected.has(game.id) && selected.size >= libraryLimits.batch)}
                onCheckedChange={(include) => toggle(game, include)}
              />
              <span className="rail-thumbnail">
                <GameArt game={game} compact />
              </span>
              <span>
                <strong>{game.name}</strong>
                <small>
                  {[
                    index.editionLabels.get(game.id),
                    ...instanceMetadata(game, !index.editionLabels.has(game.id)),
                    !library.scope.byId.has(game.id) && 'Outside this workspace',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
            </label>
          ))}
          {!shown.length && <p>No matching instances.</p>}
          {shown.length > limit && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setLimit(limit + 40)}>
              Show more
            </Button>
          )}
        </div>
        {!valid && <p role="alert">The library changed. Close this window and choose again.</p>}
      </>
    ) : (
      <p className="muted">No other eligible games are available. Removed instances will appear here.</p>
    );
    disabled ||= !selected.size || !valid;
    confirm = selected.size ? 'Add selected (' + selected.size + ')' : 'Add selected';
    if (available.length)
      submit = () => apply({ action: 'membership', id: item.id, instanceIds: [...selected], include: true });
  }
  const stale = !!submit && (!openedAt || data?.revision !== openedAt);
  disabled ||= stale;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !action.pending) close();
      }}
    >
      <DialogContent
        className={'library-dialog' + (editing && dynamic ? ' is-dynamic' : '')}
        showCloseButton={!action.pending}
      >
        <DialogHeader>
          <DialogTitle>{heading}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (submit && !disabled) void action.run(submit);
          }}
        >
          {content}
          <Failure
            error={
              stale
                ? 'Your library changed. Reopen this dialog to review the latest details.'
                : (action.error ?? data?.issue)
            }
          />
          <DialogFooter>
            <Button variant="ghost" type="button" disabled={action.pending} onClick={close}>
              {submit ? 'Cancel' : 'Done'}
            </Button>
            {submit && (
              <Button
                variant={mode === 'delete' ? 'destructive' : 'default'}
                disabled={disabled || action.pending}
                type="submit"
              >
                {action.pending ? 'Saving…' : confirm}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
