import {
  isLibraryDraft,
  newLibraryId,
  type LibraryReader,
  type LibraryRef,
  type LibraryWrite,
} from '@rezics/library-contract';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { useLayoutEffect, useRef, useState } from 'react';
import { Failure, useAction } from '../../actions';
import { Identifier } from '../../identifier';
import type { ShelfGame } from './matches';

export function SaveGame({
  game,
  personal,
  resources,
  saved,
  close,
}: {
  game: ShelfGame;
  personal: boolean;
  resources: Pick<LibraryReader, 'save'>;
  saved(ref: LibraryRef): void;
  close(): void;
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
  const action = useAction();
  const pending = useRef<LibraryWrite | undefined>(undefined);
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
      const previous = pending.current;
      if (previous?.scope !== scope || previous.draft?.name !== draft.name) {
        pending.current = { scope, draft, expectedRevision: 0, id, commandId: newLibraryId() };
      }
      const change = pending.current!;
      const receipt = await resources.save(change);
      if (receipt.id !== change.id) throw new Error('Could not confirm this game. Retry the same save.');
      if (active.current) saved({ scope, resourceId: receipt.id });
    });
  }

  const disabled = action.pending || !isLibraryDraft(draft);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !action.pending) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-auto wrap-anywhere" showCloseButton={!action.pending}>
        <DialogHeader>
          <DialogTitle>Save as a game</DialogTitle>
          <DialogDescription>
            {supported
              ? 'Create a private game resource with this Catalogue link.'
              : 'This Catalogue ID is unsupported. The private game will be saved without a Catalogue link.'}{' '}
            Choose an installation separately on each device.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1">
          <bdi>{game.title ?? 'Title unavailable'}</bdi>
          <Identifier value={game.subjectId} label="Catalogue Subject" full />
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
        <Failure error={action.error} />
        <DialogFooter className="flex-wrap">
          <Button variant="ghost" disabled={action.pending} onClick={close}>
            Cancel
          </Button>
          <Button
            className="ui-control"
            variant={personal ? 'outline' : 'default'}
            disabled={disabled}
            onClick={() => save('local')}
          >
            {action.pending && pending.current?.scope === 'local' ? 'Saving…' : 'Save on this device'}
          </Button>
          {personal && (
            <Button className="ui-control" disabled={disabled} onClick={() => save('personal')}>
              {action.pending && pending.current?.scope === 'personal' ? 'Saving…' : 'Save to my account'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
