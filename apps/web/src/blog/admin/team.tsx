import type { ManagedPage, PageGrant } from '@rezics/blog';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import type { BlogPrivateProps } from '../bridge';
import { actions, Confirm, roleLabel, secondary, subheading } from './controls';
import { useDeskWrite, type ReadCurrent } from './operations';
import { accountIdPattern } from './settings';

type Role = PageGrant['role'];
const roles: Role[] = ['author', 'editor', 'designer', 'analyst', 'admin'];
const blank: PageGrant = { role: 'author', accountId: '' };

export function Team({
  owner,
  page,
  refresh,
  readCurrent,
}: {
  owner: BlogPrivateProps;
  page: ManagedPage;
  refresh: () => void;
  readCurrent: ReadCurrent;
}) {
  const [draft, edit] = useState(blank);
  const { busy, submit, notice } = useDeskWrite(owner);
  const { role } = draft;
  const accountId = draft.accountId.trim().toLowerCase();
  const existing = page.grants.find((grant) => grant.accountId === accountId);
  const full = page.grants.length >= 32 && !existing;
  const invalid = !accountIdPattern.test(accountId) || accountId === page.ownerId;
  const dirty = !!accountId && role !== existing?.role;
  const { release } = useAuthoringDeparture(
    dirty || busy,
    busy,
    JSON.stringify(draft),
    undefined,
    undefined,
    undefined,
    {
      title: m.access_leave_title(),
      pending: m.access_leave_pending(),
      unsaved: m.access_leave_unsaved(),
    },
  );
  const permissions = {
    author: m.blog_admin_author_help(),
    editor: m.blog_admin_editor_help(),
    designer: m.blog_admin_designer_help(),
    analyst: m.blog_admin_analyst_help(),
    admin: m.blog_admin_administrator_help(),
  };
  function save(grants: PageGrant[]) {
    void submit(
      { op: 'setTeam', pageId: page.id, expectedVersionId: page.versionId, grants },
      () => {
        release();
        refresh();
      },
      readCurrent,
    );
  }

  return (
    <section className="max-w-2xl space-y-4">
      <h2 className={subheading}>{m.subject_credit_team()}</h2>
      <div className={actions}>
        {roleLabel('owner')} <ResourceIdentifier value={page.ownerId} full />
      </div>
      <p className={secondary}>{m.blog_admin_organization_access()}</p>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">
          {m.lifecycle_account_id()}
          <Input
            value={draft.accountId}
            disabled={busy}
            autoComplete="off"
            maxLength={36}
            aria-invalid={!!accountId && invalid}
            onChange={(e) => edit({ ...draft, accountId: e.target.value })}
          />
        </label>
        <ChoiceField
          label={m.access_role()}
          disabled={busy}
          value={role}
          onValueChange={(role) => edit({ ...draft, role })}
          items={roles.map((value) => ({ value, label: roleLabel(value) }))}
        />
      </div>
      {!!accountId && invalid && <p role="alert">{m.blog_admin_id_error()}</p>}
      {full && <p role="status">{m.blog_admin_limit()}</p>}
      <p className={secondary}>{permissions[role]}</p>
      <div className={actions}>
        <Confirm
          label={existing ? m.thread_edit_save() : m.studio_book_add_kind()}
          title={page.name}
          detail={permissions[role]}
          disabled={!dirty || invalid || full || busy}
          confirm={() => save([...page.grants.filter((item) => item.accountId !== accountId), { accountId, role }])}
        >
          <p className="wrap-anywhere">{accountId}</p>
          <p>
            {existing && roleLabel(existing.role) + ' → '}
            {roleLabel(role)}
          </p>
          <p>{m.blog_admin_organization_access()}</p>
        </Confirm>
        {!!accountId && (
          <Button variant="ghost" onClick={() => edit(blank)} disabled={busy}>
            {m.action_cancel()}
          </Button>
        )}
      </div>
      {notice}
      <ul className="grid gap-3">
        {page.grants.map((grant) => (
          <li key={grant.accountId} className="flex flex-wrap items-center justify-between gap-2">
            <div className="grid min-w-0">
              <span>{roleLabel(grant.role)}</span>
              <ResourceIdentifier full value={grant.accountId} />
            </div>
            <div className={actions}>
              <Button disabled={busy || dirty} className="ui-control" variant="outline" onClick={() => edit(grant)}>
                {m.thread_content_edit()}
              </Button>
              <Confirm
                label={m.relation_remove()}
                title={page.name}
                detail={m.blog_admin_revoke()}
                disabled={busy || dirty}
                destructive
                confirm={() => save(page.grants.filter((item) => item.accountId !== grant.accountId))}
              >
                <p className="wrap-anywhere">
                  {roleLabel(grant.role)} · {grant.accountId}
                </p>
              </Confirm>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
