import { useId, useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { IdentifierDetail } from '../resource-identifier';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { manuscriptInput } from './manuscript-contract';
import { manuscriptCopy } from './manuscript-editor-copy';
import type { TitleCandidate, TitleRead, TitleRecipient } from './manuscript-title-contract';
import { titleCopy } from './manuscript-title-copy';
import { workbenchCopy } from './workbench-copy';
import { WritingTitle } from './writing-title';

type Shared = { locale: Locale; busy: boolean; current(): boolean };

export function TitleEditor({
  locale,
  title,
  busy,
  current,
  rename,
}: Shared & { title: string; rename(title: string): void }) {
  const [draft, setDraft] = useState(title);
  const id = useId();
  const next = draft.trim();
  const valid = v.is(manuscriptInput.entries.title, next);
  const changed = next !== title.trim();
  const options = { locale };
  const copy = manuscriptCopy[locale];
  useAuthoringDeparture(
    () => current() && changed && !busy,
    false,
    id,
    () => setDraft(title),
    undefined,
    undefined,
    workbenchCopy[locale].departure,
    (location) => JSON.stringify([location.pathname, location.search]),
  );
  return (
    <form
      className="studio-stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && current() && valid && changed) rename(next);
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>{copy.title}</FieldLabel>
        <WritingTitle
          id={id}
          label={copy.title}
          value={draft}
          onTitle={setDraft}
          autoComplete="off"
          maxLength={512}
          readOnly={busy}
          aria-invalid={!valid}
          aria-describedby={id + '-limit'}
        />
        <p id={id + '-limit'} className="studio-help">
          {copy.titleLimit}
        </p>
      </Field>
      <Button className="ui-control" type="submit" disabled={busy || !valid || !changed}>
        {m.studio_workspace_save({}, options)}
      </Button>
    </form>
  );
}

function EditLink({ catalogueId, locale, busy, current }: Shared & { catalogueId: string }) {
  const options = { locale };
  const copy = titleCopy[locale];
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const address = new URL(localizeHref('/studio?title=' + catalogueId, options), window.location.origin).href;
  async function copyLink() {
    if (busy || !current()) return;
    try {
      await navigator.clipboard.writeText(address);
      if (current()) setStatus('copied');
    } catch {
      if (current()) setStatus('failed');
    }
  }
  return (
    <div className="studio-stack">
      <Button type="button" className="ui-control" variant="secondary" disabled={busy} onClick={() => void copyLink()}>
        {copy.link}
      </Button>
      <p className="studio-help">{copy.plainLink}</p>
      {status === 'copied' ? <p role="status">{m.book_share_copied({}, options)}</p> : null}
      {status === 'failed' ? (
        <>
          <p role="alert">{m.rwtaglink_manual({}, options)}</p>
          <Input aria-label={copy.link} readOnly value={address} onFocus={(event) => event.target.select()} />
        </>
      ) : null}
    </div>
  );
}

type Management = Shared & {
  catalogueId: string;
  view: TitleRead;
  lookup(query: string): Promise<TitleCandidate | null>;
  assign(recipient: TitleRecipient): void;
};

export function TitleManagement(props: Management) {
  const { view, locale, catalogueId, busy, current, lookup, assign } = props;
  const { title, recipient, viewer } = view;
  const options = { locale };
  const copy = titleCopy[locale];
  const id = useId();
  const [query, setQuery] = useState('');
  const [missing, setMissing] = useState(false);
  const [candidate, setCandidate] = useState<TitleCandidate | null>(null);
  const [role, setRole] = useState<'' | 'owner' | 'member'>('');
  const [removing, setRemoving] = useState(false);
  const proposed: TitleRecipient =
    candidate?.kind === 'account'
      ? { kind: 'account', id: candidate.id }
      : candidate && role
        ? { kind: 'organization', id: candidate.id, role }
        : null;
  const same =
    proposed &&
    recipient &&
    proposed.id === recipient.id &&
    (proposed.kind === 'account' || (recipient.kind === 'organization' && recipient.role === proposed.role));
  const owner = new URLSearchParams({
    catalogueId,
    ownerAccount: viewer.accountId,
    ownerEpoch: String(viewer.authnEpoch),
  });

  async function find() {
    if (busy || !current() || !query.trim()) return;
    const found = await lookup(query.trim());
    if (!current()) return;
    setMissing(!found);
    setCandidate(found);
  }
  const owners = m.access_org_owners({}, options);
  const members = m.access_org_members({}, options);
  const subject = m.access_identity_subject_id({}, options);
  return (
    <>
      <div className="grid min-w-0 gap-1">
        {title ? (
          <h2 dir="auto" className="studio-break text-xl font-semibold">
            {title}
          </h2>
        ) : (
          <>
            <p>{copy.withheld}</p>
            <a className="studio-skip min-h-10 w-fit" href={localizeHref('/studio?' + owner, options)}>
              {manuscriptCopy[locale].openBook}
            </a>
          </>
        )}
        <dl className="text-sm">
          <IdentifierDetail value={catalogueId} label={copy.bookId} locale={locale} />
        </dl>
      </div>
      <section className="grid min-w-0 gap-2 border-t pt-4">
        <h2 className="font-semibold">{m.access_review_current({}, options)}</h2>
        {recipient ? (
          <>
            <p>
              {recipient.kind === 'account'
                ? m.access_account({}, options)
                : recipient.role === 'owner'
                  ? owners
                  : members}
            </p>
            <dl className="text-sm">
              <IdentifierDetail value={recipient.id} label={subject} locale={locale} />
            </dl>
            {!candidate && !removing ? (
              <>
                {title ? <EditLink catalogueId={catalogueId} locale={locale} current={current} busy={busy} /> : null}
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control w-fit"
                  disabled={busy}
                  onClick={() => setRemoving(true)}
                >
                  {m.access_revoke({}, options)}
                </Button>
              </>
            ) : null}
          </>
        ) : (
          <p>{copy.none}</p>
        )}
      </section>
      {candidate || removing ? (
        <section className="studio-stack border-t pt-4">
          <h2 className="font-semibold" aria-live="polite">
            {removing ? m.access_revoke_title({}, options) : m.access_review_proposed({}, options)}
          </h2>
          {candidate ? (
            <>
              <p className="studio-break">
                <bdi>{candidate.label || m.access_account({}, options)}</bdi>
              </p>
              <dl className="text-sm">
                <IdentifierDetail value={candidate.id} label={subject} locale={locale} />
              </dl>
              {candidate.kind === 'organization' ? (
                <>
                  <ChoiceField<'' | 'owner' | 'member'>
                    label={m.access_role({}, options)}
                    value={role}
                    onValueChange={setRole}
                    disabled={busy}
                    items={[
                      { value: '', label: m.access_choose({}, options), disabled: true },
                      { value: 'owner', label: owners },
                      { value: 'member', label: members },
                    ]}
                  />
                  <p className="studio-help">{copy.role}</p>
                </>
              ) : (
                <p className="studio-help">{m.access_account({}, options)}</p>
              )}
            </>
          ) : null}
          {recipient ? <p>{removing ? copy.remove : copy.replace}</p> : null}
          <div className="studio-action-row">
            <Button
              type="button"
              className="ui-control"
              disabled={busy || (!removing && (!proposed || Boolean(same)))}
              onClick={() => {
                if (!busy && current() && (removing || (proposed && !same))) assign(removing ? null : proposed);
              }}
            >
              {m.access_review_confirm({}, options)}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="ui-control"
              disabled={busy}
              onClick={() => {
                setRemoving(false);
                setCandidate(null);
                setRole('');
              }}
            >
              {m.access_cancel({}, options)}
            </Button>
          </div>
        </section>
      ) : title ? (
        <form
          className="studio-stack border-t pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void find();
          }}
        >
          <Field>
            <FieldLabel htmlFor={id}>{m.staff_accounts_query({}, options)}</FieldLabel>
            <Input
              id={id}
              value={query}
              autoComplete="off"
              maxLength={128}
              readOnly={busy}
              aria-invalid={missing}
              onChange={(event) => {
                setQuery(event.target.value);
                setMissing(false);
              }}
            />
            {missing ? <p role="alert">{copy.missing}</p> : null}
          </Field>
          <Button type="submit" className="ui-control" disabled={busy || !query.trim()}>
            {m.access_find_account({}, options)}
          </Button>
        </form>
      ) : null}
    </>
  );
}
