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
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Plus, Trash2 } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ComponentType, type FormEvent } from 'react';
import type { AccountChoiceLabelProps, AccountPickerProps } from '../accounts/picker-contract';
import type { AccountIdentity as AccountChoice } from '../accounts/reference';
import { coverSrc } from '../media/cover-src';
import { ResourceIdentifier } from '../resource-identifier';
import { searchSubjectChoices } from '../subject/choice-search';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { familyName, TargetIdentity } from './shared';
import { pathHref } from './address';
import { OtherTarget, policyName, type EditorChoice } from './target-fields';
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

export type PathAccounts = {
  AccountPicker: ComponentType<AccountPickerProps>;
  AccountChoiceLabel: ComponentType<AccountChoiceLabelProps>;
};
type AccountContext = { viewer: string; accounts: Record<string, AccountChoice>; people: PathAccounts };

function NamespaceFields({
  people: { AccountPicker, AccountChoiceLabel },
  namespace,
  viewer,
  accounts,
  choice,
}: AccountContext & { namespace?: PathNamespace; choice: EditorChoice }) {
  const hint = useId();
  const [grants, setGrants] = useState<
    (PathGrant & { key: number; existing: boolean; selected?: AccountChoice | null })[]
  >(() => namespace?.grants.map((grant, i) => ({ ...grant, key: i, existing: true })) ?? []);
  const next = useRef(grants.length);
  const ids = grants.map(({ accountId }) => accountId).filter(Boolean);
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
        <div className={labelClass}>
          <ChoiceField
            {...choice}
            name="policy"
            label={m.paths_policy()}
            aria-describedby={hint + '-policy'}
            items={PATH_POLICIES.map((value) => ({ value, label: policyName(value) }))}
          />
          <span id={hint + '-policy'} className={helpClass}>
            {m.paths_policy_hint()}
          </span>
        </div>
      )}
      <div className={labelClass}>
        <ChoiceField
          {...choice}
          label={m.settings_privacy_visibility_label()}
          name="visibility"
          defaultValue={namespace?.visibility ?? 'private'}
          aria-describedby={hint + '-visibility'}
          items={[
            { value: 'private', label: m.settings_privacy_private() },
            { value: 'public', label: m.settings_privacy_public() },
          ]}
        />
        <span id={hint + '-visibility'} className={helpClass}>
          {m.paths_visibility_hint()}
        </span>
      </div>
      {namespace && (
        <FormSection title={m.orders_entitlement_label()} description={m.paths_grants_hint()} headingLevel={3}>
          {grants.map(({ key, accountId, role, existing, selected }, i) => {
            const account = selected ?? accounts[accountId];
            const name = account?.handle ? '@' + account.handle : account?.displayName || accountId || i + 1;
            return (
              <div key={key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <div className="col-span-2 min-w-0">
                  {existing ? (
                    <>
                      <input name="accountId" type="hidden" value={accountId} />
                      {account ? (
                        <AccountChoiceLabel account={account} peers={ids} />
                      ) : (
                        <span className="flex flex-wrap items-center gap-2 text-sm">
                          {m.access_unknown_account()}{' '}
                          <ResourceIdentifier value={accountId} peers={ids} label={m.access_account()} />
                        </span>
                      )}
                    </>
                  ) : (
                    <AccountPicker
                      autoFocus
                      name="accountId"
                      label={m.access_account()}
                      viewer={viewer}
                      exclude={grants.filter((row) => row.key !== key).map((row) => row.accountId)}
                      onChange={(selected) =>
                        setGrants((rows) =>
                          rows.map((row) =>
                            row.key === key ? { ...row, accountId: selected?.id ?? '', selected } : row,
                          ),
                        )
                      }
                    />
                  )}
                </div>
                <ChoiceField
                  {...choice}
                  name="role"
                  defaultValue={role}
                  aria-label={m.orders_entitlement_label() + ' ' + name}
                  items={[
                    { value: 'reader', label: accessName('reader') },
                    { value: 'editor', label: accessName('editor') },
                  ]}
                />
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control"
                  onClick={() => setGrants(grants.filter((item) => item.key !== key))}
                  aria-label={m.library_remove() + ' ' + name}
                >
                  <Trash2 aria-hidden />
                  {m.library_remove()}
                </Button>
              </div>
            );
          })}
          {grants.length < PATH_GRANT_LIMIT && ids.length === grants.length && (
            <Button
              type="button"
              variant="outline"
              className="ui-control w-fit"
              onClick={() =>
                setGrants([...grants, { key: next.current++, accountId: '', role: 'reader', existing: false }])
              }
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

function SubjectTarget() {
  const [selected, choose] = useState<EntityPickerSubject[]>([]);
  return (
    <div className={labelClass}>
      {m.search_label()}
      <EntityPicker
        src={coverSrc}
        search={searchSubjectChoices}
        label={m.search_label()}
        placeholder={m.board_preview_search()}
        value={selected}
        onValueChange={choose}
      />
      <input name="targetId" type="hidden" value={selected[0]?.id ?? ''} />
    </div>
  );
}

type TargetContext = { viewer: string; choice: EditorChoice; AccountPicker: PathAccounts['AccountPicker'] };

function TargetFields({ viewer, choice, AccountPicker }: TargetContext) {
  const [family, setFamily] = useState<PathFamily>('subject');
  return (
    <>
      <ChoiceField
        name="family"
        label={m.access_resource()}
        disabled={choice.disabled}
        value={family}
        onValueChange={(value) => {
          choice.onValueChange();
          setFamily(value);
        }}
        items={PATH_FAMILIES.map((value) => ({ value, label: familyName(value) }))}
      />
      {family === 'account' ? (
        <AccountPicker name="targetId" label={m.access_account()} viewer={viewer} />
      ) : family === 'subject' ? (
        <SubjectTarget />
      ) : (
        <OtherTarget key={family + ':' + viewer} family={family} viewer={viewer} choice={choice} />
      )}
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

function AddressFields({ edit, viewer, choice, AccountPicker }: TargetContext & { edit: NameEdit }) {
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
      {target ? (
        <TargetIdentity target={target} />
      ) : (
        <TargetFields viewer={viewer} choice={choice} AccountPicker={AccountPicker} />
      )}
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
      if (roles.length !== grants.length || new Set(grants.map((grant) => grant.accountId)).size !== grants.length)
        return;
      return { action: 'update', id: edit.namespace.id, version: edit.namespace.version, title, visibility, grants };
    }
    case 'claim': {
      const path = acceptedName(edit, text('path'));
      if (!path) return;
      const family = edit.target?.family ?? (text('family') as PathFamily);
      const id = edit.target?.id ?? text('targetId');
      const zoneId = edit.target?.zoneId ?? text('zoneId');
      if (!id || (family === 'zone-page') !== Boolean(zoneId)) return;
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
  people,
  editing,
  viewer,
  accounts,
  close,
  save,
}: AccountContext & {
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
  const choice = { disabled: busy, onValueChange: () => setFailure(undefined) };
  const title = editTitle(edit);
  const context = 'binding' in edit ? edit.binding.path : 'namespace' in edit ? edit.namespace?.title : undefined;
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
        edit.action === 'create' && edit.ownerId ? (
          accounts[edit.ownerId] ? (
            <people.AccountChoiceLabel account={accounts[edit.ownerId]!} />
          ) : (
            <ResourceIdentifier value={edit.ownerId} />
          )
        ) : context ? (
          <bdi className="wrap-anywhere">{context}</bdi>
        ) : edit.action === 'create' ? (
          m.paths_intro()
        ) : (
          m.paths_root_names()
        )
      }
    >
      <form className="grid min-w-0 gap-4" onSubmit={submit} onChange={choice.onValueChange}>
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          {edit.action === 'create' ? (
            <NamespaceFields people={people} choice={choice} accounts={accounts} viewer={viewer} />
          ) : edit.action === 'update' ? (
            <NamespaceFields
              people={people}
              choice={choice}
              namespace={edit.namespace}
              accounts={accounts}
              viewer={viewer}
            />
          ) : (
            <AddressFields AccountPicker={people.AccountPicker} choice={choice} edit={edit} viewer={viewer} />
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
