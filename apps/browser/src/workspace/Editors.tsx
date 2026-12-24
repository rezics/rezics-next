import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { useConnectionForm } from '../remote/ConnectionForm';
import { supportedSystems } from '../remote/catalog';
import { Dialog, field } from './common';
import {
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

function ServerEditor({ item, space, close }: { item?: Server; space: Workspace; close: () => void }) {
  const { fields, read, protocol, available, ready } = useConnectionForm('save', item);
  return (
    <Dialog
      title={item ? 'Edit server' : 'Add a server'}
      close={close}
      save={async (data) => {
        const connection = read(data);
        return saveItem(
          space.id,
          {
            id: item?.id ?? crypto.randomUUID(),
            name: field(data, 'name') || connection.host,
            ...connection,
          },
          !!item,
        );
      }}
    >
      <Label className="grid min-w-0 gap-2 leading-snug">
        Name
        <Input name="name" maxLength={120} placeholder="Use host name" defaultValue={item?.name} />
      </Label>
      {fields}
      {ready && (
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
  if (editor.kind === 'workspace') {
    if (editor.mode === 'remove')
      return (
        <Dialog
          title="Remove workspace?"
          close={close}
          danger
          label="Remove workspace"
          save={() => removeSpace(space.id)}
        >
          <p>
            Remove “<bdi>{space.name}</bdi>” from this profile? This removes {space.items.length} saved{' '}
            {space.items.length === 1 ? 'link' : 'links'}
            {space.workflows?.length ? ' and saved workflows' : ''}
            {space.following?.length ? ' and followed lists' : ''}. Open tabs and files on disk stay intact.
          </p>
        </Dialog>
      );
    const create = editor.mode === 'create';
    return (
      <Dialog
        title={create ? 'New workspace' : 'Rename workspace'}
        close={close}
        save={(data) => saveSpace(field(data, 'name'), create ? undefined : space.id)}
      >
        <Label className="grid min-w-0 gap-2 leading-snug">
          Name
          <Input name="name" required maxLength={60} defaultValue={create ? '' : space.name} />
        </Label>
      </Dialog>
    );
  }

  const item = editor.item;
  if (editor.kind === 'remove')
    return (
      <Dialog
        title="Remove saved link?"
        close={close}
        danger
        label="Remove link"
        save={() => removeItem(space.id, editor.item)}
      >
        {editor.item.kind === 'site' && (
          <div>
            <bdi>{editor.item.name}</bdi>
            <p dir="ltr">{siteLabel(editor.item.url)}</p>
          </div>
        )}
        {editor.item.kind === 'site' ? (
          <p>
            Remove this link from <bdi>{space.name}</bdi>? Open tabs stay open.
          </p>
        ) : (
          <p>
            Remove “<bdi>{editor.item.name}</bdi>” from <bdi>{space.name}</bdi>? This only removes the saved link.
          </p>
        )}
      </Dialog>
    );
  if (editor.kind === 'local')
    return (
      <Dialog
        title="Rename file link"
        close={close}
        save={(data) => saveItem(space.id, { ...editor.item, name: field(data, 'name') }, true)}
      >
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
        label={item ? 'Save' : 'Pin site'}
        save={async (data) => {
          const url = siteUrl(field(data, 'url'));
          return saveItem(
            space.id,
            {
              id: item?.id ?? crypto.randomUUID(),
              kind: 'site',
              url: url.href,
              name: field(data, 'name') || url.host,
            },
            !!item,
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
        <p>Save a public address without passwords or access tokens.</p>
      </Dialog>
    );
  return <ServerEditor item={editor.item} space={space} close={close} />;
}
