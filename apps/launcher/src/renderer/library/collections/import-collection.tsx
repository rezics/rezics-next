import { libraryLimits } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { Failure, useAction } from '../../actions';
import type { LibraryIndex } from '../model/library-model';
import type { LibraryState } from '../model/library-state';

export type ImportLibrary = Pick<LibraryState, 'data' | 'pending' | 'error' | 'edit' | 'reload' | 'browse'> & {
  index: Pick<LibraryIndex, 'groups'>;
};
type ImportItem = { id: string; name: string; existing: boolean };
type Unassigned = { games: ImportItem[]; message: string };

export type ImportCollection = ReturnType<typeof useImportCollection>;

export function useImportCollection(destination: string | undefined, library: ImportLibrary) {
  const { data, edit } = library;
  // A scan can find an installation outside this workspace that already belongs to the destination.
  const current = library.index.groups.find((group) => group.id === destination);
  const [target] = useState(() =>
    current && current.mode !== 'dynamic' ? { id: current.id, title: current.title, mode: current.mode } : undefined,
  );
  // A background library refresh must not silently approve a newer revision of this import.
  const [revision, setRevision] = useState(data?.revision);
  const [unassigned, setUnassigned] = useState<Unassigned>();
  const [assigned, setAssigned] = useState(0);
  const retry = useAction();
  if (!target) return;
  const { id, mode, title } = target;
  const group = current?.id === id && current.mode === mode ? current : undefined;

  function canInclude(instanceId: string) {
    return !!group && !group.members.has(instanceId) && (mode !== 'provider' || !!group.eligible?.has(instanceId));
  }

  async function save(games: ImportItem[], expected: string | undefined) {
    let remaining = games;
    try {
      if (!group) throw new Error('This collection is no longer available.');
      if (!expected || data?.issue) throw new Error(data?.issue ?? 'Wait for the library to load.');
      while (remaining.length) {
        const batch = remaining.slice(0, libraryLimits.batch);
        const saved = await edit(
          { action: 'membership', id, instanceIds: batch.map((game) => game.id), include: true },
          expected,
        );
        expected = saved.revision;
        setRevision(expected);
        setAssigned((count) => count + batch.length);
        remaining = remaining.slice(batch.length);
      }
      setUnassigned(undefined);
    } catch (error) {
      setUnassigned({
        games: remaining,
        message: error instanceof Error ? error.message : 'Could not update the collection.',
      });
    }
  }

  async function include(items: ImportItem[]) {
    // New provider games join automatically. Only an explicit selection can undo a prior exclusion.
    const games = [...new Map(items.map((game) => [game.id, game])).values()];
    const manual = games.filter((item) => mode !== 'provider' || item.existing);
    if (manual.length < games.length) setAssigned((count) => count + games.length - manual.length);
    if (manual.length) await save(manual, revision);
  }

  const recovery = unassigned && (
    <section className="form-panel stack">
      <h1>Could not add games to {title}</h1>
      <Failure error={unassigned.message} />
      <p>These games are already in your library. Retrying only updates the collection.</p>
      <ul className="max-h-48 overflow-auto [overflow-wrap:anywhere]">
        {unassigned.games.map((game) => (
          <li key={game.id}>{game.name}</li>
        ))}
      </ul>
      {group && group.title !== title && (
        <p>
          The collection is now named <bdi>{group.title}</bdi>.
        </p>
      )}
      {!group && <p>The original collection is no longer available.</p>}
      <Failure error={library.error ?? data?.issue} />
      <div className="actions">
        {group && data?.revision && !library.error && !data.issue ? (
          <Button
            disabled={library.pending || retry.pending}
            onClick={() => void retry.run(() => save(unassigned.games, data.revision))}
          >
            Retry collection
          </Button>
        ) : (
          <Button variant="outline" disabled={library.pending || retry.pending} onClick={library.reload}>
            Reload library
          </Button>
        )}
        <Button variant="ghost" disabled={retry.pending} onClick={() => setUnassigned(undefined)}>
          Continue without adding
        </Button>
      </div>
    </section>
  );
  const name = group?.title ?? title;
  const notice = assigned ? (
    <p role="status">
      Added to {name} · {assigned}
    </p>
  ) : (
    <p>
      Selected games will join <strong>{name}</strong> across workspaces.
    </p>
  );
  const finish = assigned && group ? () => library.browse(id) : undefined;
  return { title: name, canInclude, include, recovery, notice, finish };
}
