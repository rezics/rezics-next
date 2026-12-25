import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { Dialog, field } from './common';
import { errorText, linkLocal, pickLocal, saveItem, type Local } from './library';

export function canPick(item: Local) {
  return item.kind === 'directory'
    ? typeof showDirectoryPicker === 'function'
    : typeof showOpenFilePicker === 'function';
}

export function LocalEditor({
  item,
  spaceId,
  close,
  currentName,
  saved,
}: {
  item: Local;
  spaceId: string;
  close: () => void;
  currentName: string | undefined;
  saved?: (next: Local, handle?: FileSystemHandleUnion) => void;
}) {
  return (
    <LocalLinkForm
      item={item}
      close={close}
      currentName={currentName}
      select={canPick(item) ? () => pickLocal(item.kind === 'directory') : undefined}
      save={async (name, handle) => {
        if (currentName === undefined) throw Error('This link was removed.');
        const original = { ...item, name: currentName };
        if (handle) {
          const next = await linkLocal(spaceId, handle, original, name);
          saved?.(next, handle);
        } else {
          const next = { ...item, name };
          await saveItem(spaceId, next, original);
          saved?.(next);
        }
      }}
    />
  );
}

export function LocalLinkForm<T extends { name: string }>({
  item,
  close,
  currentName,
  select,
  save,
}: {
  item: Pick<Local, 'kind' | 'name'>;
  close: () => void;
  currentName: string | undefined;
  select?: () => Promise<T>;
  save: (name: string, selected?: T) => Promise<void>;
}) {
  const [chosen, choose] = useState<T>();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const [reviewed, review] = useState(item.name);
  const [name, rename] = useState(item.name);
  const stale = reviewed !== currentName;
  const folder = item.kind === 'directory';
  async function pick() {
    if (!select) return;
    setError('');
    setPicking(true);
    try {
      choose(await select());
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setError(errorText(e));
    } finally {
      setPicking(false);
    }
  }
  return (
    <Dialog
      title={folder ? 'Edit folder link' : 'Edit file link'}
      disabled={stale || picking || !name.trim()}
      label={chosen ? 'Replace link' : 'Save'}
      close={close}
      save={(data) => save(field(data, 'name'), chosen)}
    >
      {stale && (
        <div className="grid gap-2 rounded-lg bg-muted p-3 text-sm" role="status">
          {currentName === undefined ? (
            <span>This link was removed or replaced. Return to Workspace files to see the current links.</span>
          ) : (
            <>
              <span>
                Renamed in another tab to <bdi className="font-semibold">{currentName}</bdi>.
              </span>
              <Button
                type="button"
                variant="outline"
                className="justify-self-start"
                onClick={() => {
                  review(currentName);
                  rename(currentName);
                }}
              >
                Use updated name
              </Button>
            </>
          )}
        </div>
      )}
      <Label className="grid min-w-0 gap-2 leading-snug">
        Display name
        <Input name="name" required maxLength={120} value={name} onChange={(event) => rename(event.target.value)} />
      </Label>
      {select && currentName !== undefined && (
        <div className="grid gap-2">
          <p>
            {chosen ? (
              <>
                New location · <bdi>{chosen.name}</bdi>
              </>
            ) : (
              'If the original moved, choose its new location.'
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" type="button" disabled={picking} onClick={pick}>
              {folder ? 'Choose folder' : 'Choose file'}
            </Button>
            {chosen && (
              <Button variant="ghost" type="button" onClick={() => choose(undefined)}>
                Keep original
              </Button>
            )}
          </div>
          {chosen && <p>Read only. This replaces the saved link. Files on disk stay unchanged.</p>}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </Dialog>
  );
}
