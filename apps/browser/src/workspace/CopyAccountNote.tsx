import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { useState } from 'react';
import { accountReferences, portableSite, saveAccountNote, type AccountLibrary } from './account-library';
import { Dialog } from './common';
import { ReferenceLabel } from './NoteReferences';
import type { ResearchNote } from './note-library';
import { currentSpace, layoutLimit } from './pairing';
import { readLibrary, type Workspace } from './store';

function choices(space: Workspace, note: ResearchNote) {
  const ids = new Set(note.references);
  const items = space.items.filter((item) => ids.has(item.id) && portableSite(item));
  return accountReferences([], { ...space, items });
}

function currentVersion(space: Workspace, note: ResearchNote) {
  return JSON.stringify(space.notes?.find((n) => n.id === note.id)) === JSON.stringify(note);
}

export function CopyAccountNote({
  space,
  note,
  personal,
  close,
  copied,
}: {
  space: Workspace;
  note: ResearchNote;
  personal: AccountLibrary;
  close: () => void;
  copied: () => void;
}) {
  const [snapshot] = useState(space);
  const [sources] = useState(() => choices(snapshot, note));
  const [picked, choose] = useState<string[]>([]);
  const latest = choices(space, note);
  function outdated(current: Workspace, links = choices(current, note)) {
    return current.name !== snapshot.name || !currentVersion(current, note) || picked.some((id) => !links.has(id));
  }
  const stale = outdated(space, latest);
  const message = 'The workspace, note or a selected source changed. Close and review it again.';
  return (
    <Dialog
      title="Copy to account?"
      label="Save account copy"
      close={close}
      disabled={stale}
      save={async () => {
        if (outdated(currentSpace(await readLibrary(), snapshot))) throw new Error(message);
        await saveAccountNote(personal.account, { name: note.name, body: note.body, references: picked });
        copied();
      }}
    >
      <p>
        Check the full text for private details. A separate copy goes to your REZICS account{' '}
        <bdi>{personal.owner.slice(0, 8)}</bdi>. The original stays in <bdi>{snapshot.name}</bdi>.
      </p>
      <div
        className="grid max-h-[26dvh] min-w-0 gap-1 overflow-auto rounded-md border p-3 whitespace-pre-wrap wrap-anywhere"
        tabIndex={0}
        dir="auto"
      >
        {note.name && <strong>{note.name}</strong>}
        {note.body}
      </div>
      {sources.size > 0 && (
        <fieldset className="min-w-0">
          <legend className="font-medium">Include public sources</legend>
          <p>Only select links anyone can open. Their names and addresses travel with this copy.</p>
          <div className="source-links">
            {[...sources.values()].map((link) => {
              const checked = picked.includes(link.id);
              return (
                <Label key={link.id} className="grid min-w-0 leading-snug">
                  <Checkbox
                    checked={checked}
                    disabled={!checked && (!latest.has(link.id) || picked.length >= layoutLimit)}
                    onCheckedChange={(on) => choose(on ? [...picked, link.id] : picked.filter((id) => id !== link.id))}
                  />
                  <ReferenceLabel link={link} />
                </Label>
              );
            })}
          </div>
        </fieldset>
      )}
      {note.references.length > sources.size && (
        <p>
          Files, servers, unavailable links and restricted addresses stay in this workspace. Identical sites appear
          once.
        </p>
      )}
      {stale && <p role="alert">{message}</p>}
      {!personal.account.enabled && <p>Sync is off. This copy stays on this device until you enable sync.</p>}
    </Dialog>
  );
}
