import type { PublishingGrant } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { AccountConfirmationDialog } from '../accounts/confirmation-dialog';
import { AccountReference, InterventionIdentity } from '../accounts/intervention-identity';
import { requestPublishing } from '../accounts/publishing/browser';
import {
  parseReference,
  referenceText,
  type GrantPage,
  type Invitation,
  type Publisher,
  type Request,
} from '../accounts/publishing/contract';
import { pairingPrefix, takePairing } from '../accounts/publishing/pairing';
import {
  observeInvitations,
  publisherName,
  updateInvitations,
  type SavedInvitation,
} from '../accounts/publishing/saved';
import { GrantScope, ShareInvitation, grantStatus } from '../accounts/publishing/summary';
import { m } from '../paraglide/messages.js';
import { useSettingsAmbient } from './adapters/ambient-view';
import { PublishingEditor } from './publishing-editor';
import { useSettingsNavigationDraft } from './reading-navigation';
import { useSettingsLiveness, type SettingsSessionOwner } from './settings-session-owner';

type Command = Extract<Request, { op: 'grant' | 'revoke' }>;

function InvitationEditor({
  owner,
  initial,
  onCancel,
  onSaved,
}: {
  owner: SettingsSessionOwner;
  initial: string;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const id = useId();
  const current = useSettingsLiveness(owner.isCurrent);
  const controller = useRef<AbortController | null>(null);
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invitation, setInvitation] = useState<Invitation>();
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    field.current?.focus();
    return () => controller.current?.abort();
  }, []);
  async function inspect(event: FormEvent) {
    event.preventDefault();
    const token = owner.credential();
    if (!token || !owner.subject || controller.current || !current()) return;
    const reference = parseReference(text);
    if (!reference || reference.accountId === owner.subject) return setError(m.publishing_invalid());
    setError('');
    setBusy(true);
    const active = new AbortController();
    controller.current = active;
    const result = await requestPublishing(owner.subject, token, { op: 'open', reference }, active.signal);
    if (!current() || active.signal.aborted) return;
    controller.current = null;
    setBusy(false);
    if (result.state === 'invitation') setInvitation(result.invitation);
    else setError(result.state === 'unavailable' ? m.access_unavailable() : m.publishing_invalid());
  }
  return (
    <form onSubmit={inspect} className="space-y-4">
      <Field>
        <FieldLabel htmlFor={id}>{m.publishing_invitation()}</FieldLabel>
        <Input
          ref={field}
          id={id}
          autoComplete="off"
          spellCheck={false}
          required
          value={text}
          dir="ltr"
          maxLength={120}
          disabled={busy}
          onChange={(event) => {
            setText(event.target.value);
            setInvitation(undefined);
            setError('');
          }}
        />
      </Field>
      {invitation && (
        <>
          <InterventionIdentity account={invitation.author} />
          <GrantScope grant={invitation.grant} place={invitation.place} />
          <p className="text-sm">{m.publishing_authority()}</p>
          <p className="text-sm text-muted-foreground">{m.publishing_local()}</p>
        </>
      )}
      {busy && <p role="status">{m.access_loading()}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="ui-control" variant="outline" onClick={onCancel}>
          {m.action_cancel()}
        </Button>
        {invitation ? (
          <Button
            type="button"
            className="ui-control"
            onClick={() => {
              if (!current() || !owner.subject) return;
              if (updateInvitations(owner.subject, invitation.grant, invitation.author)) onSaved();
              else setError(m.publishing_storage());
            }}
          >
            {m.publishing_save()}
          </Button>
        ) : (
          <Button type="submit" className="ui-control" disabled={busy}>
            {m.publishing_check()}
          </Button>
        )}
      </div>
    </form>
  );
}

type GrantDetails = { grant: PublishingGrant; account: Publisher | undefined };

function grantDetails(grant: PublishingGrant, page: GrantPage): GrantDetails {
  return { grant, account: page.identities.find(({ id }) => id === grant.recipient.id) };
}

function Recipient({ grant, account, status }: GrantDetails & { status?: string }) {
  const role =
    grant.recipient.kind === 'organization'
      ? grant.recipient.role === 'owner'
        ? m.access_org_owners()
        : m.access_org_members()
      : account?.automated
        ? m.public_account_automated()
        : null;
  return (
    <div className="min-w-0 wrap-anywhere">
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-medium">
        <bdi>{account ? account.displayName || publisherName(account) : m.access_unknown_account()}</bdi>
        {status && <span className="rounded-md bg-muted px-2 py-0.5 text-sm">{status}</span>}
        {role && <span className="text-sm text-muted-foreground">{role}</span>}
      </p>
      {account?.handle && account.displayName && (
        <bdi className="block text-sm text-muted-foreground">@{account.handle}</bdi>
      )}
      {(!account?.handle || !account.displayName) && (
        <AccountReference label={m.lifecycle_account_id()} id={grant.recipient.id} />
      )}
      {account?.automated && account.operatorId && (
        <AccountReference label={m.agent_operated_by()} id={account.operatorId} />
      )}
    </div>
  );
}

export function PublishingSettings({ owner, fragment }: { owner: SettingsSessionOwner; fragment: string }) {
  const current = useSettingsLiveness(owner.isCurrent);
  const ambient = useSettingsAmbient();
  const router = useRouter();
  const [pairing, setPairing] = useState<ReturnType<typeof takePairing>>(null);
  const [pairingVisit, setPairingVisit] = useState(0);
  const [editor, setEditor] = useState<'grant' | 'invitation'>();
  const [initial, setInitial] = useState('');
  const [saved, setSaved] = useState<SavedInvitation[]>([]);
  const [message, setMessage] = useState('');
  const [created, setCreated] = useState<PublishingGrant>();
  const [page, setPage] = useState<GrantPage>();
  const [pages, setPages] = useState<string[]>([]);
  const [readState, setReadState] = useState<'loading' | 'error' | 'ready'>('loading');
  const [version, setVersion] = useState(0);
  const [revoke, setRevoke] = useState<GrantDetails>();
  const [receipt, setReceipt] = useState<GrantDetails>();
  // Native revocation is terminal for this exact grant. Never revive it from an older list observation.
  const [revoked, setRevoked] = useState<ReadonlySet<string>>(() => new Set());
  const [retry, setRetry] = useState<Command>();
  const [writing, setWriting] = useState(false);
  const activeWrite = useRef<AbortController | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef(false);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const receiptHeading = useRef<HTMLDivElement>(null);
  const viewer = owner.subject;
  const locked = writing || !!retry;
  const dirty = editor === 'grant' || locked;
  useSettingsNavigationDraft('publishing', dirty, () => dirty);

  useLayoutEffect(() => {
    if (!current() || (fragment !== 'publishing' && !fragment.startsWith(pairingPrefix))) return;
    const next = takePairing(fragment, ambient.now());
    if (next && !locked) {
      setPairingVisit((visit) => visit + 1);
      setPairing(next);
      setEditor(next === 'invalid' ? undefined : 'grant');
      setMessage('');
      setCreated(undefined);
      setReceipt(undefined);
    }
    if (fragment.startsWith(pairingPrefix)) {
      void router.navigate({
        unsafeRelative: 'path',
        hash: 'publishing',
        replace: true,
        search: true,
        resetScroll: false,
        hashScrollIntoView: false,
      });
    }
  }, [fragment, ambient, router, current, locked]);
  useLayoutEffect(() => {
    if (restoreFocus.current && !editor) {
      restoreFocus.current = false;
      heading.current?.focus();
    }
  }, [editor, created]);
  useLayoutEffect(() => {
    if (receipt && !writing) receiptHeading.current?.focus();
  }, [receipt, writing]);
  useLayoutEffect(() => () => activeWrite.current?.abort(), []);
  useEffect(() => {
    if (viewer && current()) return observeInvitations(viewer, setSaved);
  }, [viewer, current]);
  useEffect(() => {
    const token = owner.credential();
    if (!viewer || !token || !current()) return;
    const controller = new AbortController();
    const after = pages.at(-1);
    setReadState('loading');
    void requestPublishing(viewer, token, { op: 'list', ...(after ? { after } : {}) }, controller.signal).then(
      (result) => {
        if (!current() || controller.signal.aborted) return;
        if (result.state === 'page') {
          setPage(result.page);
          setReadState('ready');
        } else {
          setPage(undefined);
          setReadState('error');
        }
      },
    );
    return () => controller.abort();
  }, [owner, viewer, current, pages, version]);

  function close(text = '') {
    setEditor(undefined);
    setInitial('');
    setPairing(null);
    setMessage(text);
    restoreFocus.current = true;
  }

  function changePage(next: string[]) {
    setMessage('');
    setCreated(undefined);
    setReceipt(undefined);
    setPages(next);
    listHeading.current?.focus();
    listHeading.current?.scrollIntoView({ block: 'start' });
  }

  async function write(command: Command) {
    const token = owner.credential();
    if (!viewer || !token || !current() || activeWrite.current || (retry && command !== retry)) return;
    if (command.op === 'revoke' && !retry) {
      if (!revoke || revoke.grant.accountId !== viewer || revoke.grant.grantId !== command.grantId) return;
      setReceipt(revoke);
      setRevoke(undefined);
      if (created?.grantId === command.grantId) setCreated(undefined);
    }
    const active = new AbortController();
    activeWrite.current = active;
    setWriting(true);
    setMessage('');
    const result = await requestPublishing(viewer, token, command, active.signal);
    if (!current() || active.signal.aborted) return;
    activeWrite.current = null;
    setWriting(false);
    if (result.state === 'uncertain') {
      setRetry(command);
      return;
    }
    setRetry(undefined);
    if (result.state === 'created') {
      setCreated(result.grant);
      close(m.access_saved());
      setPages([]);
    } else if (result.state === 'revoked' && command.op === 'revoke') {
      setRevoked((ids) => new Set(ids).add(command.grantId));
    } else {
      setReceipt(undefined);
      setMessage(m.publishing_refused());
    }
    setVersion((v) => v + 1);
  }

  function start(op: 'grant' | 'invitation', text = '') {
    setCreated(undefined);
    setReceipt(undefined);
    setInitial(text);
    setEditor(op);
    setMessage('');
    setPairing(null);
  }

  const confirmed = receipt && revoked.has(receipt.grant.grantId);
  const recovery = retry && !writing && (
    <div className="space-y-2">
      <p role="alert">
        {m.access_uncertain()} {m.access_retry_help()}
      </p>
      <Button type="button" className="ui-control" onClick={() => void write(retry)}>
        {m.access_retry_operation()}
      </Button>
    </div>
  );
  return (
    <section
      id="publishing"
      className="min-w-0 scroll-mt-20 space-y-5 wrap-anywhere"
      aria-labelledby="publishing-heading"
    >
      <h2 tabIndex={-1} id="publishing-heading" ref={heading}>
        {m.publishing_heading()}
      </h2>
      {!current() || !viewer ? (
        <p role="alert">{m.access_unavailable()}</p>
      ) : (
        <>
          {pairing === 'invalid' && <p role="alert">{m.publishing_bot_error()}</p>}
          {editor === 'grant' ? (
            <PublishingEditor
              key={pairingVisit}
              owner={owner}
              pairing={pairing === 'invalid' ? null : pairing}
              locked={locked}
              onCancel={() => close()}
              onGrant={(input) => void write({ op: 'grant', input, key: ambient.id() })}
            />
          ) : editor === 'invitation' ? (
            <InvitationEditor
              owner={owner}
              initial={initial}
              onCancel={() => close()}
              onSaved={() => close(m.publishing_saved())}
            />
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{m.publishing_intro()}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" className="ui-control" disabled={locked} onClick={() => start('grant')}>
                  {m.publishing_give()}
                </Button>
                <Button
                  type="button"
                  className="ui-control"
                  variant="outline"
                  disabled={locked}
                  onClick={() => start('invitation')}
                >
                  {m.publishing_use()}
                </Button>
              </div>
            </>
          )}
          {message && <p role="status">{message}</p>}
          {!receipt && writing && <p role="status">{m.access_loading()}</p>}
          {!receipt && recovery}
          {!editor && (
            <>
              {created && (created.status === 'active' || created.status === 'pending') && (
                <ShareInvitation key={created.grantId} grant={created} reveal />
              )}
              {saved.length > 0 && (
                <section className="space-y-2 border-t pt-4">
                  <h3 className="font-semibold">{m.publishing_received()}</h3>
                  <ul className="divide-y">
                    {saved.map((item) => (
                      <li key={item.grantId} className="flex min-w-0 flex-wrap items-center gap-2 py-2">
                        <bdi className="min-w-0 flex-1 basis-32">{item.name}</bdi>
                        <Button
                          type="button"
                          className="ui-control"
                          variant="outline"
                          disabled={locked}
                          onClick={() => start('invitation', referenceText(item))}
                        >
                          {m.publishing_check()}
                        </Button>
                        <Button
                          type="button"
                          className="ui-control"
                          variant="ghost"
                          disabled={locked}
                          onClick={() => {
                            if (current()) setMessage(updateInvitations(viewer, item) ? '' : m.publishing_storage());
                          }}
                        >
                          {m.publishing_forget()}
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <div className="border-t pt-3">
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <h3 ref={listHeading} tabIndex={-1} className="scroll-mt-20 font-semibold">
                    {m.publishing_given()}
                  </h3>
                  <Button
                    type="button"
                    className="ui-control"
                    variant="ghost"
                    disabled={locked || readState === 'loading'}
                    onClick={() => {
                      setCreated(undefined);
                      setVersion((v) => v + 1);
                    }}
                  >
                    {m.managed_refresh()}
                  </Button>
                </div>
                {receipt && (
                  <div
                    ref={receiptHeading}
                    tabIndex={-1}
                    className="scroll-my-24 space-y-2 border-b py-4 focus-visible:outline-offset-4"
                  >
                    <div role="status" className="space-y-1">
                      <Recipient
                        {...receipt}
                        status={
                          confirmed
                            ? m.publishing_revoked()
                            : writing
                              ? m.publishing_revoking()
                              : m.publishing_revoke_unknown()
                        }
                      />
                      <GrantScope grant={receipt.grant} original />
                      {confirmed && <p className="text-sm">{m.publishing_other_grants()}</p>}
                    </div>
                    {recovery}
                  </div>
                )}
                {readState === 'loading' && <p role="status">{m.access_loading()}</p>}
                {readState === 'error' && <p role="alert">{m.publishing_list_unavailable()}</p>}
                {page && (
                  <>
                    {!receipt && !page.grants.length && !pages.length && !page.next && (
                      <p className="py-2 text-sm">{m.publishing_none()}</p>
                    )}
                    <ul className="divide-y" inert={locked || readState === 'loading'}>
                      {page.grants.map((grant) => {
                        if (grant.grantId === receipt?.grant.grantId) return null;
                        const status = revoked.has(grant.grantId) ? 'revoked' : grant.status;
                        const ended = status === 'revoked' || status === 'expired';
                        const details = grantDetails(grant, page);
                        return (
                          <li
                            className="flex min-w-0 flex-wrap items-start justify-between gap-3 py-4"
                            key={grant.grantId}
                          >
                            <div className="min-w-0 flex-1 basis-52 space-y-2">
                              <Recipient {...details} status={grantStatus(status)} />
                              <GrantScope grant={grant} original={ended} />
                            </div>
                            {(status === 'active' || status === 'pending') && (
                              <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm sm:max-w-72 sm:justify-end">
                                {grant.grantId !== created?.grantId && <ShareInvitation grant={grant} />}
                                <Button
                                  className="ui-control"
                                  variant="ghost"
                                  type="button"
                                  onClick={(event) => {
                                    trigger.current = event.currentTarget;
                                    setRevoke(details);
                                  }}
                                >
                                  {m.access_revoke()}
                                </Button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                    <div className="flex flex-wrap gap-2">
                      {pages.length > 0 && (
                        <Button
                          className="ui-control"
                          variant="outline"
                          disabled={locked || readState === 'loading'}
                          onClick={() => changePage(pages.slice(0, -1))}
                        >
                          {m.access_previous_page()}
                        </Button>
                      )}
                      {page.next && (
                        <Button
                          className="ui-control"
                          variant="outline"
                          disabled={locked || readState === 'loading'}
                          onClick={() => changePage([...pages, page.next!])}
                        >
                          {m.access_next_page()}
                        </Button>
                      )}
                    </div>
                    {revoke && (
                      <AccountConfirmationDialog
                        open
                        finalFocus={trigger}
                        title={m.access_revoke_title()}
                        description={m.access_revoke_description()}
                        cancelLabel={m.action_cancel()}
                        confirmLabel={m.access_revoke()}
                        onCancel={() => setRevoke(undefined)}
                        onConfirm={() => void write({ op: 'revoke', grantId: revoke.grant.grantId, key: ambient.id() })}
                      >
                        <Recipient {...revoke} />
                        <GrantScope grant={revoke.grant} />
                      </AccountConfirmationDialog>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
