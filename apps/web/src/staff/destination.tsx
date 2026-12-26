import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useRouter } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { routedId } from '../accounts/identity-lookup';
import { RealmPicker, type RealmChoice } from '../community/realm-picker';
import { CollectionPicker, type CollectionChoice } from '../library/collection-picker';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { siteLink } from '../threads/post-link';
import { useStaffWorkspace } from './workspace';

type Destination = 'claims' | 'permissions';

function linkedResource(input: string, tool: Destination) {
  const value = input.trim().toLowerCase();
  if (routedId(value)) return value;
  if (!value || typeof window === 'undefined') return;
  const parts = siteLink(input, window.location.origin)?.parts;
  if (!parts) return;
  const [kind, id, section] = parts;
  if (kind === 'realms' && (parts.length === 2 || (parts.length === 3 && section === 'claims')))
    return id?.toLowerCase();
  if (tool === 'permissions' && parts.length === 2 && (kind === 'access' || kind === 'collections'))
    return id?.toLowerCase();
}

/** Directory results only supply an address. The destination always performs its own admission. */
export function StaffDestination({ tool }: { tool: Destination }) {
  const { subject, revision, permitted, valid } = useStaffWorkspace();
  const entry = permitted(tool);
  if (!subject || !entry) return null;
  return (
    <Selection key={JSON.stringify([subject, revision])} tool={tool} viewer={subject} current={() => valid(entry)} />
  );
}

function Selection({ tool, viewer, current }: { tool: Destination; viewer: string; current: () => boolean }) {
  const router = useRouter();
  const id = useId();
  const [mode, setMode] = useState('realm');
  const [editing, setEditing] = useState(false);
  const [realm, setRealm] = useState<RealmChoice | null>(null);
  const [collection, setCollection] = useState<CollectionChoice | null>(null);
  const [input, setInput] = useState('');
  const resource =
    mode === 'realm' ? realm?.realmId : mode === 'collection' ? collection?.id : linkedResource(input, tool);
  const ready = !editing && routedId(resource) && resource !== PAGE_GLOBAL_CONTEXT;
  const invalid = !!input.trim() && !ready;
  return (
    <form
      className="grid min-w-0 max-w-xl gap-3 py-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || !current()) return;
        if (tool === 'claims') void router.navigate({ href: localizeHref('/realms/' + resource + '/claims') });
        else
          void router.navigate({
            to: '/access/$resourceId',
            params: { resourceId: resource },
            search: { from: '/' + getLocale() + '/platform/staff?view=permissions' },
          });
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>{m.staff_destination_mode()}</FieldLabel>
        <NativeSelect
          className="ui-control"
          id={id}
          value={mode}
          onChange={(event) => {
            setMode(event.currentTarget.value);
            setRealm(null);
            setCollection(null);
            setInput('');
            setEditing(false);
          }}
        >
          <NativeSelectOption value="realm">{m.realm_resource_label()}</NativeSelectOption>
          {tool === 'permissions' && (
            <NativeSelectOption value="collection">{m.library_collection_identity()}</NativeSelectOption>
          )}
          <NativeSelectOption value="reference">{m.staff_destination_link()}</NativeSelectOption>
        </NativeSelect>
      </Field>
      {mode === 'realm' ? (
        <RealmPicker
          viewer={viewer}
          label={m.realm_resource_label()}
          hideLabel
          value={realm}
          onEditingChange={setEditing}
          onValueChange={setRealm}
        />
      ) : mode === 'collection' ? (
        <CollectionPicker
          viewer={viewer}
          label={m.library_collection_identity()}
          hideLabel
          value={collection}
          onEditingChange={setEditing}
          onValueChange={setCollection}
        />
      ) : (
        <Field>
          <FieldLabel htmlFor={id + '-reference'}>
            {tool === 'claims' ? m.staff_claim_reference() : m.staff_permissions_reference()}
          </FieldLabel>
          <Input
            className="ui-control"
            id={id + '-reference'}
            dir="ltr"
            required
            autoComplete="off"
            spellCheck={false}
            maxLength={2048}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? id + '-invalid' : undefined}
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          {invalid && (
            <p id={id + '-invalid'} className="text-sm text-destructive">
              {m.staff_destination_invalid()}
            </p>
          )}
        </Field>
      )}
      <Button type="submit" className="ui-control justify-self-start" disabled={!ready}>
        {tool === 'claims' ? m.realm_review_open() : m.access_heading()}
      </Button>
    </form>
  );
}
