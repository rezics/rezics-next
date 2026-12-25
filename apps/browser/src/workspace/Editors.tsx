import { useState } from 'react';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useConnectionForm } from '../remote/ConnectionForm';
import { address, supportedSystems } from '../remote/catalog';
import { Dialog, field } from './common';
import {
  changed,
  isServer,
  removeItem,
  removeSpace,
  saveItem,
  saveSpace,
  siteUrl,
  siteLabel,
  type Item,
  type Local,
  type Server,
  type Site,
  type Workspace,
} from './library';

export type Editor =
  | { kind: 'workspace'; mode: 'create' | 'rename' | 'remove' }
  | { kind: 'site'; item?: Site; url?: string; name?: string }
  | { kind: 'server'; item?: Server }
  | { kind: 'local'; item: Local }
  | { kind: 'remove'; item: Item; trigger: HTMLButtonElement };

function linkReview(space: Workspace, original?: Item) {
  if (!original) return null;
  const current = space.items.find((item) => item.id === original.id);
  if (!changed(original, current)) return null;
  return (
    <div role="status" className="grid gap-1 rounded-lg bg-muted p-3 text-sm wrap-anywhere">
      {current ? (
        <>
          <strong>Changed in another tab</strong>
          <bdi>{current.name}</bdi>
          {current.kind === 'site' && <span dir="ltr">{siteLabel(current.url)}</span>}
          {isServer(current) && <bdi>{address(current)}</bdi>}
        </>
      ) : (
        <strong>Removed in another tab</strong>
      )}
    </div>
  );
}

function ServerEditor({ item, space, close }: { item?: Server; space: Workspace; close: () => void }) {
  const review = linkReview(space, item);
  const { fields, read, protocol, available, ready } = useConnectionForm('save', item);
  return (
    <Dialog
      title={item ? 'Edit server' : 'Add a server'}
      label={review ? 'Save a copy' : 'Save'}
      close={close}
      save={async (data) => {
        const connection = read(data);
        return saveItem(
          space.id,
          {
            id: review ? crypto.randomUUID() : (item?.id ?? crypto.randomUUID()),
            name: field(data, 'name') || connection.host,
            ...connection,
          },
          review ? undefined : item,
        );
      }}
    >
      <Label className="grid min-w-0 gap-2 leading-snug">
        Name
        <Input name="name" maxLength={120} placeholder="Use host name" defaultValue={item?.name} />
      </Label>
      {fields}
      {review}
      {ready && !review && (
        <p>
          {available
            ? 'Save the address now. Open its server tab to connect.'
            : `Save the address here. Share a Vault snapshot to connect on ${supportedSystems(protocol)}.`}
        </p>
      )}
    </Dialog>
  );
}

export function Editors({ editor, space, close }: { editor: Editor; space: Workspace; close: () => void }) {
  const [original] = useState(space);
  if (editor.kind === 'workspace') {
    const modified = changed(original, space);
    if (editor.mode === 'remove')
      return (
        <Dialog
          title="Remove workspace?"
          close={close}
          danger
          label="Remove workspace"
          disabled={modified}
          save={() => removeSpace(original)}
        >
          <p>
            Remove “<bdi>{original.name}</bdi>” from this profile? This removes {original.items.length} saved{' '}
            {original.items.length === 1 ? 'link' : 'links'}
            {original.workflows?.length ? ' and saved workflows' : ''}
            {original.following?.length ? ' and followed lists' : ''}. Open tabs and files on disk stay intact.
          </p>
          {modified && <p role="alert">This workspace changed. Cancel and review it again before removing it.</p>}
        </Dialog>
      );
    const create = editor.mode === 'create';
    const renamed = !create && original.name !== space.name;
    return (
      <Dialog
        disabled={renamed}
        title={create ? 'New workspace' : 'Rename workspace'}
        close={close}
        save={(data) => saveSpace(field(data, 'name'), create ? undefined : original)}
      >
        <Label className="grid min-w-0 gap-2 leading-snug">
          Name
          <Input name="name" required maxLength={60} defaultValue={create ? '' : original.name} />
        </Label>
        {renamed && (
          <p role="alert">
            Renamed to <bdi>{space.name}</bdi> in another tab. Reopen Rename to try again.
          </p>
        )}
      </Dialog>
    );
  }

  const item = editor.item;
  const review = linkReview(space, item);
  if (editor.kind === 'remove')
    return (
      <Dialog
        title="Remove saved link?"
        close={close}
        danger
        label="Remove link"
        disabled={!!review}
        save={() => removeItem(space.id, editor.item)}
      >
        {editor.item.kind === 'site' && (
          <div>
            <bdi>{editor.item.name}</bdi>
            <p dir="ltr">{siteLabel(editor.item.url)}</p>
          </div>
        )}
        {review ??
          (editor.item.kind === 'site' ? (
            <p>
              Remove this link from <bdi>{space.name}</bdi>? Open tabs stay open.
            </p>
          ) : (
            <p>
              Remove “<bdi>{editor.item.name}</bdi>” from <bdi>{space.name}</bdi>? This only removes the saved link.
            </p>
          ))}
      </Dialog>
    );
  if (editor.kind === 'local')
    return (
      <Dialog
        title="Rename file link"
        disabled={!!review}
        close={close}
        save={(data) => saveItem(space.id, { ...editor.item, name: field(data, 'name') }, editor.item)}
      >
        {review}
        <Label className="grid min-w-0 gap-2 leading-snug">
          Display name
          <Input name="name" required maxLength={120} defaultValue={editor.item.name} />
        </Label>
      </Dialog>
    );
  if (editor.kind === 'site')
    return (
      <Dialog
        title={item ? 'Edit pinned site' : 'Pin a site'}
        close={close}
        label={review ? 'Save a copy' : item ? 'Save' : 'Pin site'}
        save={async (data) => {
          const url = siteUrl(field(data, 'url'));
          return saveItem(
            space.id,
            {
              id: review ? crypto.randomUUID() : (item?.id ?? crypto.randomUUID()),
              kind: 'site',
              url: url.href,
              name: field(data, 'name') || url.host,
            },
            review ? undefined : item,
          );
        }}
      >
        <Label className="grid min-w-0 gap-2 leading-snug">
          Address
          <Input
            name="url"
            inputMode="url"
            autoComplete="off"
            required
            maxLength={4096}
            placeholder="example.com"
            defaultValue={editor.item?.url ?? editor.url}
          />
        </Label>
        <Label className="grid min-w-0 gap-2 leading-snug">
          Name
          <Input
            name="name"
            maxLength={120}
            placeholder="Use site address"
            defaultValue={editor.item?.name ?? editor.name?.slice(0, 120)}
          />
        </Label>
        {review ?? <p>Save a public address without passwords or access tokens.</p>}
      </Dialog>
    );
  return <ServerEditor item={editor.item} space={space} close={close} />;
}
