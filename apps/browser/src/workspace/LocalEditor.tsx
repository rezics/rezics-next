import { useState, type ReactNode } from 'react';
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
  review,
  saved,
}: {
  item: Local;
  spaceId: string;
  close: () => void;
  review?: ReactNode;
  saved?: (next: Local, handle?: FileSystemHandleUnion) => void;
}) {
  return (
    <LocalLinkForm
      item={item}
      close={close}
      review={review}
      select={canPick(item) ? () => pickLocal(item.kind === 'directory') : undefined}
      save={async (name, handle) => {
        if (handle) {
          const next = await linkLocal(spaceId, handle, item, name);
          saved?.(next, handle);
        } else {
          const next = { ...item, name };
          await saveItem(spaceId, next, item);
          saved?.(next);
        }
      }}
    />
  );
}

export function LocalLinkForm<T extends { name: string }>({
  item,
  close,
  review,
  select,
  save,
}: {
  item: Pick<Local, 'kind' | 'name'>;
  close: () => void;
  review?: ReactNode;
  select?: () => Promise<T>;
  save: (name: string, selected?: T) => Promise<void>;
}) {
  const [chosen, choose] = useState<T>();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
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
      disabled={!!review || picking}
      label={chosen ? 'Replace link' : 'Save'}
      close={close}
      save={(data) => save(field(data, 'name'), chosen)}
    >
      {review}
      <Label className="grid min-w-0 gap-2 leading-snug">
        Display name
        <Input name="name" required maxLength={120} defaultValue={item.name} />
      </Label>
      {!review && select && (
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
