import {
  PATH_FAMILIES,
  PATH_GRANT_LIMIT,
  PATH_MAX_BYTES,
  PATH_POLICIES,
  ROOT_NAMESPACE_ID,
  normalizePath,
  rootPathFamily,
  type PathBinding,
  type PathFamily,
  type PathGrant,
  type PathNamespace,
  type PathPolicy,
  type PathTarget,
} from '@rezics/operations/paths';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Plus, Trash2 } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { familyName, TargetIdentity } from './shared';
import { pathHref, routedIdPattern } from './address';
import type { PathCommand } from './server';

type Edit =
  | { action: 'create'; ownerId?: string }
  | { action: 'update'; namespace: PathNamespace }
  | { action: 'claim'; namespace: PathNamespace | null; target: PathTarget | undefined; root: string | undefined }
  | {
      action: 'rename' | 'primary' | 'retire';
      binding: PathBinding;
      namespace: PathNamespace | null;
      root: string | undefined;
    };
export type OpenEditor = (edit: Edit, opener: HTMLButtonElement | null) => void;
export type Editing = { edit: Edit; opener: HTMLButtonElement | null };

export function policyName(policy: PathPolicy) {
  return policy === 'exact' ? m.paths_exact() : policy === 'folded' ? m.paths_folded() : m.paths_npm();
}

export function accessName(role: PathNamespace['role']) {
  return role === 'owner'
    ? m.access_role_owner()
    : role === 'editor'
      ? m.knowledge_collaboration_editor()
      : m.knowledge_collaboration_reader();
}

function editTitle(edit: Edit) {
  switch (edit.action) {
    case 'create':
      return m.paths_new_namespace();
    case 'update':
      return m.paths_manage();
    case 'claim':
      return edit.namespace ? m.paths_add() : m.paths_new_root();
    case 'rename':
      return m.library_label_rename();
    case 'primary':
      return m.paths_set_primary();
    case 'retire':
      return m.library_remove();
  }
}

export function pathFailure(status: number) {
  if (status === 400 || status === 422) return m.paths_invalid();
  if (status === 401 || status === 403 || status === 404) return m.paths_denied();
  if (status === 409 || status === 412) return m.paths_conflict();
  return m.paths_uncertain();
}

const labelClass = 'grid min-w-0 gap-1.5 text-sm font-medium';
const helpClass = 'text-sm font-normal text-muted-foreground';

function NamespaceFields({ namespace }: { namespace?: PathNamespace }) {
  const [grants, setGrants] = useState(() => namespace?.grants.map((grant, i) => ({ ...grant, key: i })) ?? []);
  const next = useRef(grants.length);
  return (
    <>
      <label className={labelClass}>
        {m.library_collection_title()}
        <Input
          className="ui-control"
          name="title"
          maxLength={120}
          required
          pattern=".*\S.*"
          defaultValue={namespace?.title}
        />
      </label>
      {!namespace && (
        <label className={labelClass}>
          {m.paths_policy()}
          <NativeSelect className="w-full min-w-0" name="policy">
            {PATH_POLICIES.map((value) => (
              <NativeSelectOption key={value} value={value}>
                {policyName(value)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <span className={helpClass}>{m.paths_policy_hint()}</span>
        </label>
      )}
      <label className={labelClass}>
        {m.settings_privacy_visibility_label()}
        <NativeSelect className="w-full min-w-0" name="visibility" defaultValue={namespace?.visibility ?? 'private'}>
          <NativeSelectOption value="private">{m.settings_privacy_private()}</NativeSelectOption>
          <NativeSelectOption value="public">{m.settings_privacy_public()}</NativeSelectOption>
        </NativeSelect>
        <span className={helpClass}>{m.paths_visibility_hint()}</span>
      </label>
      {namespace && (
        <FormSection title={m.orders_entitlement_label()} description={m.paths_grants_hint()} headingLevel={3}>
          {grants.map(({ key, accountId, role }, i) => (
            <div key={key} className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-2">
              <label className={labelClass + ' col-span-2'}>
                {m.lifecycle_account_id()} {i + 1}
                <Input
                  name="accountId"
                  className="ui-control"
                  autoComplete="off"
                  required
                  dir="ltr"
                  pattern={routedIdPattern}
                  defaultValue={accountId}
                />
              </label>
              <NativeSelect
                name="role"
                className="w-full"
                defaultValue={role}
                aria-label={m.orders_entitlement_label() + ' ' + (i + 1)}
              >
                <NativeSelectOption value="reader">{accessName('reader')}</NativeSelectOption>
                <NativeSelectOption value="editor">{accessName('editor')}</NativeSelectOption>
              </NativeSelect>
              <Button
                type="button"
                variant="ghost"
                className="ui-control"
                onClick={() => setGrants(grants.filter((item) => item.key !== key))}
                aria-label={m.library_remove() + ' ' + (accountId || i + 1)}
              >
                <Trash2 aria-hidden />
                {m.library_remove()}
              </Button>
            </div>
          ))}
          {grants.length < PATH_GRANT_LIMIT && (
            <Button
              type="button"
              variant="outline"
              className="ui-control w-fit"
              onClick={() => setGrants([...grants, { key: next.current++, accountId: '', role: 'reader' }])}
            >
              <Plus aria-hidden />
              {m.realm_members_add_member()}
            </Button>
          )}
        </FormSection>
      )}
    </>
  );
}

function TargetFields() {
  const [family, setFamily] = useState<PathFamily>('subject');
  return (
    <>
      <label className={labelClass}>
        {m.access_resource()}
        <NativeSelect
          className="w-full min-w-0"
          name="family"
          value={family}
          onChange={(event) => setFamily(event.currentTarget.value as PathFamily)}
        >
          {PATH_FAMILIES.map((value) => (
            <NativeSelectOption key={value} value={value}>
              {familyName(value)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {family === 'zone-page' && (
        <label className={labelClass}>
          {m.paths_zone_id()}
          <Input name="zoneId" className="ui-control" autoComplete="off" dir="ltr" pattern={routedIdPattern} required />
        </label>
      )}
      <label className={labelClass}>
        {m.library_follow_count_context_id_label()}
        <Input
          key={family}
          className="ui-control"
          dir="ltr"
          name="targetId"
          autoComplete="off"
          maxLength={256}
          required
        />
        <span className={helpClass}>{m.paths_target_hint()}</span>
      </label>
    </>
  );
}

type NameEdit = Extract<Edit, { namespace: PathNamespace | null; root: string | undefined }>;
function acceptedName(edit: NameEdit, raw: string) {
  const value = normalizePath(raw, edit.namespace?.policy ?? 'folded');
  if (!value || edit.namespace) return value;
  const family = edit.action === 'claim' ? edit.target?.family : edit.binding.target.family;
  return rootPathFamily(value) === family ? value : null;
}

function AddressFields({ edit }: { edit: NameEdit }) {
  const binding = 'binding' in edit ? edit.binding : null;
  const target = 'target' in edit ? edit.target : edit.binding.target;
  const [name, setName] = useState(binding?.path ?? (!edit.namespace && target?.family === 'zone' ? 'z/' : ''));
  const value = acceptedName(edit, name);
  const hint = edit.namespace
    ? policyName(edit.namespace.policy)
    : target?.family === 'zone'
      ? m.paths_zone_hint()
      : m.paths_root_hint();
  const display = edit.root ? edit.root + '/' + value : value;
  return (
    <>
      {target ? <TargetIdentity target={target} /> : <TargetFields />}
      {(edit.action === 'claim' || edit.action === 'rename') && (
        <label className={labelClass}>
          {m.library_label_name()}
          <Input
            className="ui-control"
            name="path"
            required
            dir="ltr"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={PATH_MAX_BYTES}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <span className={helpClass}>{hint}</span>
          {value && display && (
            <span className="font-mono text-sm font-normal wrap-anywhere" dir="ltr">
              {edit.namespace && !edit.root ? display : decodeURIComponent(pathHref(getLocale(), display))}
            </span>
          )}
        </label>
      )}
      {edit.action === 'retire' && <p>{m.paths_remove_warning()}</p>}
      {edit.action === 'rename' && <p>{m.paths_rename_warning()}</p>}
      {!edit.namespace && <p className={helpClass}>{m.paths_primary_hint()}</p>}
    </>
  );
}

function commandFor(edit: Edit, form: FormData): PathCommand | undefined {
  const text = (key: string) => String(form.get(key) ?? '').trim();
  const title = text('title');
  const visibility = text('visibility') === 'public' ? ('public' as const) : ('private' as const);
  switch (edit.action) {
    case 'create':
      return { ...edit, title, visibility, policy: text('policy') as PathPolicy };
    case 'update': {
      const roles = form.getAll('role');
      const grants: PathGrant[] = form
        .getAll('accountId')
        .map((id, i) => ({ accountId: String(id).trim(), role: roles[i] === 'editor' ? 'editor' : 'reader' }));
      // An organization can grant its members access using its own account ID.
      if (new Set(grants.map((grant) => grant.accountId)).size !== grants.length) return;
      return { action: 'update', id: edit.namespace.id, version: edit.namespace.version, title, visibility, grants };
    }
    case 'claim': {
      const path = acceptedName(edit, text('path'));
      if (!path) return;
      const family = edit.target?.family ?? (text('family') as PathFamily);
      const id = edit.target?.id ?? text('targetId');
      const zoneId = edit.target?.zoneId ?? text('zoneId');
      if (!id) return;
      const target = { family, id, ...(zoneId ? { zoneId } : {}) };
      return { action: 'claim', namespaceId: edit.namespace?.id ?? ROOT_NAMESPACE_ID, path, target };
    }
    default: {
      const { namespaceId, path, revision } = edit.binding;
      if (edit.action === 'rename') {
        const newPath = acceptedName(edit, text('path'));
        if (!newPath || newPath === path) return;
        return { action: 'rename', namespaceId, path, revision, newPath };
      }
      return { action: edit.action, namespaceId, path, revision };
    }
  }
}

export function PathEditor({
  editing,
  close,
  save,
}: {
  editing: Editing;
  close: () => void;
  save: (command: PathCommand, key: string) => Promise<number>;
}) {
  const { edit, opener } = editing;
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<number>();
  const warning = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (failure) warning.current?.focus();
  }, [failure]);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const pending = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const command = commandFor(edit, new FormData(event.currentTarget));
    if (!command) return setFailure(400);
    pending.current = true;
    setBusy(true);
    setFailure(undefined);
    const body = JSON.stringify(command);
    if (attempt.current?.body !== body) attempt.current = { body, key: crypto.randomUUID() };
    const status = await save(command, attempt.current.key).catch(() => 503);
    pending.current = false;
    setBusy(false);
    if (status === 200) return setOpen(false);
    if (status < 500) attempt.current = null;
    setFailure(status);
  }
  const title = editTitle(edit);
  const context = 'binding' in edit ? edit.binding.path : 'namespace' in edit ? edit.namespace?.title : edit.ownerId;
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) setOpen(next);
      }}
      onOpenChangeComplete={(next) => {
        if (!next) close();
      }}
      closeLabel={m.exposure_close()}
      finalFocus={() => (opener?.isConnected ? opener : (document.getElementById('path-names') ?? false))}
      title={title}
      description={
        context ? (
          <bdi className="wrap-anywhere">{context}</bdi>
        ) : edit.action === 'create' ? (
          m.paths_intro()
        ) : (
          m.paths_root_names()
        )
      }
    >
      <form className="grid min-w-0 gap-4" onSubmit={submit} onChange={() => setFailure(undefined)}>
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          {edit.action === 'create' ? (
            <NamespaceFields />
          ) : edit.action === 'update' ? (
            <NamespaceFields namespace={edit.namespace} />
          ) : (
            <AddressFields edit={edit} />
          )}
        </fieldset>
        {failure && (
          <p role="alert" tabIndex={-1} ref={warning} className="text-sm text-destructive">
            {pathFailure(failure)}
          </p>
        )}
        <FormActions>
          <Button
            className="ui-control"
            type="submit"
            variant={edit.action === 'retire' ? 'destructive' : 'default'}
            disabled={busy}
          >
            {busy
              ? m.creator_saving()
              : failure && failure >= 500
                ? m.settings_retry()
                : edit.action === 'update'
                  ? m.library_entry_management_save()
                  : title}
          </Button>
          <Button type="button" variant="ghost" className="ui-control" disabled={busy} onClick={() => setOpen(false)}>
            {m.action_cancel()}
          </Button>
        </FormActions>
      </form>
    </ResponsiveDialog>
  );
}
