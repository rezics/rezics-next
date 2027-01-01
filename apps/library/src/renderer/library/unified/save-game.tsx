import { gameCue } from '../../game-cue';
import {
  isLibraryDraft,
  newLibraryId,
  type LibraryReader,
  type LibraryRef,
  type LibraryWrite,
} from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useLayoutEffect, useRef, useState } from 'react';
import { Failure, type useAction } from '../../actions';
import { Identifier } from '../../identifier';
import type { GameMatch } from './matches';

export function SaveGame({
  game,
  personal,
  resources,
  saved,
  action,
}: {
  game: GameMatch;
  personal: boolean;
  resources: Pick<LibraryReader, 'save'>;
  saved(ref: LibraryRef): void;
  action: ReturnType<typeof useAction>;
}) {
  const [name, setName] = useState(
    () =>
      game.title
        ?.replace(/[\u0000-\u001f\u007f]/gu, ' ')
        .trim()
        .slice(0, 160)
        .toWellFormed() ?? '',
  );
  const [id] = useState(newLibraryId);
  const [target] = useState(() => ({ id: newLibraryId(), kind: 'game' as const, name: 'Game installation' }));
  const gameDraft = { kind: 'game' as const, name: name.trim(), targets: [target] };
  const linked = { ...gameDraft, subjectId: game.subjectId };
  const supported = isLibraryDraft({ ...linked, name: 'Game' });
  const draft = supported ? linked : gameDraft;
  const [pending, setPending] = useState<LibraryWrite>();
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  function save(scope: 'local' | 'personal') {
    if (!isLibraryDraft(draft)) return;
    void action.run(async () => {
      // A lost response can be retried without creating a second resource.
      const change =
        pending?.scope === scope && pending.draft?.name === draft.name
          ? pending
          : { scope, draft, expectedRevision: 0, id, commandId: newLibraryId() };
      setPending(change);
      const receipt = await resources.save(change);
      if (receipt.id !== change.id) throw new Error('Could not confirm this game. Retry the same save.');
      if (active.current) saved({ scope, resourceId: receipt.id });
    });
  }

  const disabled = action.pending || !isLibraryDraft(draft);
  return (
    <div className="grid min-w-0 gap-4 wrap-anywhere">
      <div className="grid gap-1">
        <strong>
          <bdi>{game.title ?? 'Title unavailable'}</bdi>
        </strong>
        {gameCue(game) && <bdi className="muted">{gameCue(game)}</bdi>}
        <Identifier value={game.subjectId} label="Catalogue Subject" full />
        <p className="muted">
          {supported
            ? 'This private game will link to the Catalogue entry.'
            : 'This Catalogue ID is unsupported. The private game will be saved without a Catalogue link.'}
        </p>
      </div>
      <label className="grid gap-2 font-medium">
        Game name
        <Input
          autoFocus
          name="resourceName"
          value={name}
          disabled={action.pending}
          maxLength={160}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <Failure error={pending ? action.error : undefined} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          className="ui-control"
          variant={personal ? 'outline' : 'default'}
          disabled={disabled}
          onClick={() => save('local')}
        >
          {action.pending && pending?.scope === 'local' ? 'Saving…' : 'Save on this device'}
        </Button>
        {personal && (
          <Button className="ui-control" disabled={disabled} onClick={() => save('personal')}>
            {action.pending && pending?.scope === 'personal' ? 'Saving…' : 'Save to my account'}
          </Button>
        )}
      </div>
    </div>
  );
}
