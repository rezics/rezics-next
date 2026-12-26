import { useEffect, useId, useRef, useState, type ComponentType } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { manuscriptInput } from './manuscript-contract';
import { manuscriptCopy } from './manuscript-editor-copy';
import type { TitleCandidate, TitleRead, TitleRecipient } from './manuscript-title-contract';
import { titleCopy } from './manuscript-title-copy';
import { workbenchCopy } from './workbench-copy';
import { WritingTitle } from './writing-title';

type Shared = { locale: Locale; busy: boolean; current(): boolean };

function useReceiptFocus<T extends HTMLElement>(saved: boolean) {
  const target = useRef<T>(null);
  useEffect(() => {
    if (saved) target.current?.focus();
  }, [saved]);
  return target;
}

export function TitleEditor({
  locale,
  title,
  busy,
  current,
  rename,
  saved,
}: Shared & { title: string; saved: boolean; rename(title: string): void }) {
  const [draft, setDraft] = useState(title);
  const receipt = useReceiptFocus<HTMLParagraphElement>(saved);
  const words = titleCopy[locale];
  const id = useId();
  const next = draft.trim();
  const valid = v.is(manuscriptInput.entries.title, next);
  const changed = next !== title.trim();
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
      <p className="studio-help">{words.editorScope}</p>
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
          aria-describedby={!valid ? id + '-limit' : undefined}
        />
        {!valid && (
          <p id={id + '-limit'} role="alert" className="studio-help">
            {copy.titleLimit}
          </p>
        )}
      </Field>
      {saved && !changed ? (
        <p role="status" className="font-medium outline-offset-4" tabIndex={-1} ref={receipt}>
          {words.saved}
        </p>
      ) : (
        <Button className="ui-control" type="submit" disabled={busy || !valid || !changed}>
          {words.save}
        </Button>
      )}
    </form>
  );
}

function EditLink({ catalogueId, locale, busy, current, saved }: Shared & { catalogueId: string; saved: boolean }) {
  const options = { locale };
  const copy = titleCopy[locale];
  const copyAction = useReceiptFocus<HTMLButtonElement>(saved);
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
      <p className="studio-help">{copy.plainLink}</p>
      <Button type="button" className="ui-control" ref={copyAction} disabled={busy} onClick={() => void copyLink()}>
        {copy.link}
      </Button>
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

type Lookup = (query: string, signal: AbortSignal) => Promise<TitleCandidate | null>;

export type TitlePeople = {
  Picker: ComponentType<{
    viewer: string;
    name: string;
    disabled: boolean;
    label: string;
    autoFocus: boolean;
    lookup: Lookup;
    missing: string;
    onChange(account: TitleCandidate | null): void;
  }>;
  Label: ComponentType<{ account: TitleCandidate; peers: string[] }>;
};

type Management = Shared & {
  catalogueId: string;
  view: TitleRead;
  saved: boolean;
  people: TitlePeople;
  lookup: Lookup;
  assign(recipient: TitleRecipient): void;
};

export function TitleManagement({
  view,
  saved,
  locale,
  catalogueId,
  busy,
  current,
  lookup,
  assign,
  people,
}: Management) {
  const { title, recipient, viewer, identity } = view;
  const { Picker, Label } = people;
  const options = { locale };
  const copy = titleCopy[locale];
  const [candidate, setCandidate] = useState<TitleCandidate | null>(null);
  const [role, setRole] = useState<'' | 'owner' | 'member'>('');
  const [mode, setMode] = useState<'current' | 'replace' | 'remove'>('current');
  const proposed: TitleRecipient =
    candidate?.kind === 'actor'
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
  const owners = m.access_org_owners({}, options);
  const members = m.access_org_members({}, options);
  const subject = m.access_identity_subject_id({}, options);
  const reviewing = mode === 'remove' || !!candidate;
  const peers = [recipient?.id, candidate?.id].filter((id): id is string => !!id);

  function select(account: TitleCandidate | null) {
    setCandidate(account);
    setRole('');
  }
  return (
    <>
      {title ? (
        <section className="grid min-w-0 gap-1">
          <h2 className="text-sm font-medium">{copy.preview}</h2>
          <p dir="auto" className="studio-break text-xl font-semibold">
            {title}
          </p>
          <p className="studio-help">{copy.scope}</p>
        </section>
      ) : (
        <div>
          <p>{copy.withheld}</p>
          <a className="studio-skip min-h-10 w-fit" href={localizeHref('/studio?' + owner, options)}>
            {manuscriptCopy[locale].openBook}
          </a>
        </div>
      )}
      {recipient ? (
        <section className="grid min-w-0 gap-2 border-t pt-4">
          <h2 className="font-semibold">{copy.current}</h2>
          {identity && identity.id === recipient.id ? (
            <Label account={identity} peers={peers} />
          ) : (
            <span className="flex flex-wrap items-center gap-2 text-sm">
              {m.access_unknown_account({}, options)}
              <ResourceIdentifier value={recipient.id} peers={peers} label={subject} />
            </span>
          )}
          {recipient.kind === 'organization' && <p>{recipient.role === 'owner' ? owners : members}</p>}
          {mode === 'current' && (
            <>
              {title && (
                <EditLink catalogueId={catalogueId} saved={saved} locale={locale} current={current} busy={busy} />
              )}
              <div className="studio-action-row">
                {title && (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control"
                    disabled={busy}
                    onClick={() => setMode('replace')}
                  >
                    {m.messaging_start_change_recipient({}, options)}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control"
                  disabled={busy}
                  onClick={() => setMode('remove')}
                >
                  {m.access_revoke({}, options)}
                </Button>
              </div>
            </>
          )}
        </section>
      ) : (
        <p className="text-sm">{copy.none}</p>
      )}
      {title && (!recipient || mode === 'replace') && (
        <section className="grid min-w-0 gap-3 border-t pt-4">
          <Picker
            name="titleRecipient"
            autoFocus={mode === 'replace'}
            viewer={viewer.accountId}
            label={m.staff_accounts_query({}, options)}
            lookup={lookup}
            missing={copy.missing}
            disabled={busy}
            onChange={select}
          />
          {candidate?.kind === 'organization' && (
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
          )}
        </section>
      )}
      {reviewing || mode === 'replace' ? (
        <div className="studio-stack">
          {recipient && reviewing ? <p>{mode === 'remove' ? copy.remove : copy.replace}</p> : null}
          <div className="studio-action-row">
            {reviewing && (
              <Button
                type="button"
                className="ui-control"
                disabled={busy || (mode !== 'remove' && (!proposed || Boolean(same)))}
                onClick={() => {
                  if (!busy && current() && (mode === 'remove' || (proposed && !same)))
                    assign(mode === 'remove' ? null : proposed);
                }}
              >
                {mode === 'remove' ? m.access_revoke({}, options) : copy.assign}
              </Button>
            )}
            {recipient && (
              <Button
                type="button"
                variant="ghost"
                className="ui-control"
                disabled={busy}
                onClick={() => {
                  setMode('current');
                  select(null);
                }}
              >
                {m.access_cancel({}, options)}
              </Button>
            )}
          </div>
        </div>
      ) : null}
      <NativeDisclosure label={m.access_identity_details({}, options)}>
        <dl className="grid min-w-0 gap-2 text-sm">
          <IdentifierDetail value={catalogueId} label={copy.bookId} locale={locale} />
          {recipient && <IdentifierDetail value={recipient.id} label={subject} locale={locale} />}
          {candidate && (
            <IdentifierDetail value={candidate.id} label={m.access_review_proposed({}, options)} locale={locale} />
          )}
        </dl>
      </NativeDisclosure>
    </>
  );
}
