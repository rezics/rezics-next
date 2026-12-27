import { ResourceIdentifier } from '../resource-identifier';
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ExternalLink, Users, UserRoundPen } from 'lucide-react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { localizeHref } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import {
  normalizeKnowledgeCollaboratorHandle,
  type KnowledgeCollaborator,
  type KnowledgeCollaboratorChange,
  type KnowledgeCollaboratorChangeResult,
  type KnowledgeCollaboratorLookup,
  type KnowledgeCollaboratorRole,
  type KnowledgeCollaboratorTarget,
  type KnowledgeRealmCollaborator,
  type KnowledgeCollaboratorsRead,
  type KnowledgeCollaborationIdentity,
} from './notebook-collaboration';
import { knowledgeActionLink, knowledgeControl } from './workspace';

export type KnowledgeNotebookCollaborationOperations = {
  read: (cursor: string | null) => Promise<KnowledgeCollaboratorsRead>;
  lookup: (handle: string) => Promise<KnowledgeCollaboratorLookup>;
  change: (intent: KnowledgeCollaboratorChange) => Promise<KnowledgeCollaboratorChangeResult>;
  current: () => boolean;
  subscribeRetirement: (retire: () => void) => () => void;
};

type Account = Pick<KnowledgeCollaborator, 'accountId' | 'identity'>;

type Review = {
  account?: Account;
  target: KnowledgeCollaboratorTarget;
  label: string | null;
  previous?: KnowledgeCollaboratorRole;
};

function label(account: Account | KnowledgeCollaborationIdentity) {
  const identity = 'handle' in account ? account : account.identity;
  if (!identity) return null;
  return identity.displayName ? `${identity.displayName} (@${identity.handle})` : `@${identity.handle}`;
}

/** The list and each reviewed change belong to one owner visit. */
export function KnowledgeNotebookCollaborationPanel({
  notebookId,
  locale,
  operations,
}: {
  notebookId: string;
  locale: string;
  operations: KnowledgeNotebookCollaborationOperations;
}) {
  const id = useId();
  const options = { locale: locale as never };
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const changing = useRef(false);
  useLayoutEffect(() => {
    if (!changing.current) return;
    changing.current = false;
    (open ? heading : opener).current?.focus();
  }, [open]);
  const [listing, setListing] = useState<KnowledgeCollaboratorsRead | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [retired, setRetired] = useState(false);
  const [handle, setHandle] = useState('');
  const [editors, setEditors] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [role, setRole] = useState<KnowledgeCollaboratorRole>('reader');
  const [lookup, setLookup] = useState<KnowledgeCollaboratorLookup | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const returnTo = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (review) reviewHeading.current?.focus();
    else if (returnTo.current) {
      returnTo.current.focus();
      returnTo.current = null;
    }
  }, [review]);
  const [retry, setRetry] = useState<KnowledgeCollaboratorChange | null>(null);
  const [result, setResult] = useState<KnowledgeCollaboratorChangeResult['state'] | null>(null);
  const [busy, setBusy] = useState<'read' | 'lookup' | 'change' | null>(null);
  const [link, setLink] = useState<string | true | null>(null);
  const lifetime = useRef(0);
  const inFlight = useRef(false);
  const current = (started: number) => started === lifetime.current && operations.current();
  const normalized = normalizeKnowledgeCollaboratorHandle(handle);
  const locked = !!busy || !!review;
  useLoadingFeedback(!!busy && !retired);
  const roster = listing?.state === 'ready' ? listing : null;

  // Only an explicit handle lookup can lead to an invitation. Post-change reads verify the selected ID.
  const invited =
    lookup?.state === 'ready' && account?.accountId === lookup.identity.accountId ? lookup.identity : null;
  const direct = roster?.page.collaborators.find((row) => row.accountId === account?.accountId);
  const people = account
    ? direct
      ? [{ ...account, ...direct }]
      : []
    : (roster?.page.collaborators.filter((row) => !editors || row.role === 'editor') ?? []);
  const realms = account ? [] : (roster?.page.realms.filter((row) => !editors || row.role === 'editor') ?? []);
  const more = !direct && roster?.page.next;

  function clearVisit() {
    lifetime.current++;
    setEditors(false);
    setRole('reader');
    setCursor(null);
    setResult(null);
    setBusy(null);
    returnTo.current = null;
    setAccount(null);
    setListing(null);
    setHandle('');
    setLookup(null);
    setReview(null);
    setRetry(null);
    setLink(null);
  }

  function retire() {
    clearVisit();
    setRetired(true);
  }

  function close() {
    changing.current = true;
    clearVisit();
    setOpen(false);
  }

  useLayoutEffect(() => {
    const stop = operations.subscribeRetirement(retire);
    return () => {
      lifetime.current++;
      stop();
    };
  }, [operations]);

  function closed(state: string) {
    if (state === 'denied') {
      close();
      setResult('denied');
      return true;
    }
    if (state !== 'signed-out' && state !== 'retired') return false;
    retire();
    return true;
  }

  async function run(kind: NonNullable<typeof busy>, action: (owns: () => boolean) => Promise<void>) {
    if (inFlight.current || retired || !operations.current()) return;
    const started = lifetime.current;
    inFlight.current = true;
    setBusy(kind);
    const owns = () => current(started);
    try {
      await action(owns);
    } finally {
      inFlight.current = false;
      if (owns()) setBusy(null);
    }
  }

  async function read(nextCursor: string | null, owns: () => boolean) {
    heading.current?.focus();
    setBusy('read');
    setCursor(nextCursor);
    setListing(null);
    const next = await operations.read(nextCursor).catch(() => ({ state: 'unavailable' as const }));
    if (owns() && !closed(next.state)) setListing(next);
  }

  function restart(showEditors: boolean, selected: Account | null = null) {
    void run('read', async (owns) => {
      setResult(null);
      setLink(null);
      if (!selected) setLookup(null);
      setEditors(showEditors);
      setAccount(selected);
      setHandle('');
      await read(null, owns);
    });
  }

  function findAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!normalized || locked || !roster) return;
    void run('lookup', async (owns) => {
      setLookup(null);
      setLink(null);
      setResult(null);
      const next = await operations.lookup(normalized).catch(() => ({ state: 'unavailable' as const }));
      if (!owns() || closed(next.state)) return;
      setLookup(next);
      if (next.state !== 'ready') return;
      setRole('reader');
      setAccount({ accountId: next.identity.accountId, identity: next.identity });
      await read(null, owns);
    });
  }

  function startReview(
    button: HTMLButtonElement,
    row: KnowledgeCollaborator | KnowledgeCollaborationIdentity | KnowledgeRealmCollaborator,
    role: KnowledgeCollaboratorRole | null,
  ) {
    if (locked || inFlight.current || retired || !operations.current()) return;
    returnTo.current = button;
    setReview({
      ...('accountId' in row ? { account: 'handle' in row ? { accountId: row.accountId, identity: row } : row } : {}),
      ...('role' in row ? { previous: row.role } : {}),
      target: 'realmId' in row ? { realmId: row.realmId, role: null } : { accountId: row.accountId, role },
      label: 'realmId' in row ? null : label(row),
    });
    setResult(null);
  }

  function submit() {
    if (!review || !roster) return;
    void run('change', async (owns) => {
      const intent = retry ?? {
        ...review.target,
        credential: roster.credential,
        idempotencyKey: crypto.randomUUID(),
      };
      setRetry(intent);
      const changed = await operations.change(intent).catch(() => ({ state: 'uncertain' as const }));
      if (!owns() || closed(changed.state)) return;
      setResult(changed.state);
      if (changed.state === 'uncertain') return;
      setRetry(null);
      returnTo.current = null;
      heading.current?.focus();
      setReview(null);
      setLink(null);
      setAccount(review.account ?? null);
      setRole('reader');
      setHandle('');
      setLookup(null);
      await read(null, owns);
    });
  }

  async function copyLink() {
    const started = lifetime.current;
    const path = localizeHref(`/knowledge/notebooks/${notebookId}`, { locale: options.locale });
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      if (current(started)) setLink(true);
    } catch {
      if (current(started)) setLink(url);
    }
  }

  if (retired) return null;
  const roleLabel = (value: KnowledgeCollaboratorRole) =>
    value === 'reader' ? m.knowledge_collaboration_reader({}, options) : m.knowledge_collaboration_editor({}, options);

  const toolbar = (
    <div hidden={!!review} className="min-w-0 space-y-2">
      {account && <p className="text-sm text-muted-foreground">{m.knowledge_handover_check({}, options)}</p>}
      <div className="flex flex-wrap gap-2">
        {(editors || account) && (
          <Button
            type="button"
            variant="outline"
            disabled={locked}
            className={knowledgeControl}
            onClick={() => restart(false)}
          >
            {m.knowledge_handover_all({}, options)}
          </Button>
        )}
        {(!editors || account) && (
          <Button
            type="button"
            variant="outline"
            disabled={locked}
            className={knowledgeControl}
            onClick={() => restart(true)}
          >
            <UserRoundPen aria-hidden />
            {m.knowledge_handover_editors({}, options)}
          </Button>
        )}
        {(editors || account) && (
          <Button
            type="button"
            variant="outline"
            disabled={locked}
            className={knowledgeControl}
            onClick={() => restart(editors, account)}
          >
            {m.knowledge_memo_refresh({}, options)}
          </Button>
        )}
        {(!editors || account) && (
          <Button type="button" variant="outline" onClick={() => void copyLink()} className={knowledgeControl}>
            {m.knowledge_collaboration_copy_link({}, options)}
          </Button>
        )}
      </div>
      {link === true && <p role="status">{m.knowledge_collaboration_link_copied({}, options)}</p>}
      {typeof link === 'string' && (
        <Field>
          <FieldLabel htmlFor={`${id}-link`}>{m.knowledge_collaboration_notebook_link({}, options)}</FieldLabel>
          <Input id={`${id}-link`} readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
        </Field>
      )}
    </div>
  );

  if (!open) {
    return (
      <>
        {result === 'denied' && (
          <p className="w-full text-sm" role="alert">
            {m.knowledge_handover_denied({}, options)}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          className={knowledgeControl}
          ref={opener}
          aria-expanded={false}
          onClick={() => {
            changing.current = true;
            setResult(null);
            setOpen(true);
            void run('read', (owns) => read(null, owns));
          }}
        >
          <Users aria-hidden />
          {m.knowledge_collaboration_manage({}, options)}
        </Button>
      </>
    );
  }

  return (
    <section className="w-full min-w-0 space-y-4 border-y border-border py-4" aria-labelledby={`${id}-heading`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} id={`${id}-heading`} className="font-semibold">
          {m.knowledge_collaboration_manage({}, options)}
        </h2>
        <Button type="button" variant="ghost" className={knowledgeControl} disabled={locked || !!retry} onClick={close}>
          {m.rw_knowledge_close_collaborators({}, options)}
        </Button>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
        <span>{m.knowledge_private_notebook_id({}, options)}</span>
        <ResourceIdentifier value={notebookId} locale={locale} full />
      </div>
      {editors && !account && !review && <h3 className="font-semibold">{m.knowledge_handover_editors({}, options)}</h3>}
      {account && !review && (
        <div className="space-y-1 [overflow-wrap:anywhere]">
          <h3 className="font-medium">
            <bdi>{label(people[0] ?? account)}</bdi>
          </h3>
          <ResourceIdentifier value={account.accountId} locale={locale} full />
        </div>
      )}
      {result === 'acknowledged' && (
        <p role="status" className="text-sm">
          {m.knowledge_collaboration_saved({}, options)}
        </p>
      )}
      {busy === 'read' && <p role="status">{m.knowledge_navigation_preparing({}, options)}</p>}
      {listing && !roster && (
        <div className="space-y-2" role="alert">
          <p>{m.knowledge_collaboration_unavailable({}, options)}</p>
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            onClick={() => void run('read', (owns) => read(cursor, owns))}
          >
            {m.knowledge_navigation_retry({}, options)}
          </Button>
          {cursor && (
            <Button
              type="button"
              variant="ghost"
              className={knowledgeControl}
              onClick={() => restart(editors, account)}
            >
              {m.knowledge_collaboration_first_page({}, options)}
            </Button>
          )}
        </div>
      )}
      {(result === 'unavailable' || result === 'rejected' || result === 'missing') && (
        <p role="alert">{m.knowledge_collaboration_change_failed({}, options)}</p>
      )}
      {roster && (
        <>
          {!account && toolbar}
          <form hidden={!!review || !!account} className="min-w-0 space-y-2" onSubmit={findAccount}>
            <div className="flex flex-wrap items-end gap-2">
              <Field className="min-w-36 flex-1">
                <FieldLabel htmlFor={`${id}-handle`}>
                  {m.knowledge_collaboration_account_handle({}, options)}
                </FieldLabel>
                <Input
                  id={`${id}-handle`}
                  value={handle}
                  maxLength={65}
                  placeholder="@handle"
                  autoComplete="off"
                  disabled={locked}
                  onChange={(event) => {
                    setHandle(event.currentTarget.value);
                    setLookup(null);
                  }}
                />
              </Field>
              <Button disabled={!normalized || locked} type="submit" variant="outline" className={knowledgeControl}>
                {m.realm_bans_target_lookup({}, options)}
              </Button>
            </div>
            {busy === 'lookup' && <p role="status">{m.realm_bans_target_pending({}, options)}</p>}
            {lookup?.state === 'missing' && (
              <p role="alert">{m.knowledge_collaboration_account_missing({}, options)}</p>
            )}
            {lookup?.state === 'unavailable' && <p role="alert">{m.realm_bans_target_unavailable({}, options)}</p>}
          </form>
          {account && !direct && (
            <div hidden={!!review} className="space-y-3">
              <p role="status">
                {more ? m.knowledge_handover_continue({}, options) : m.knowledge_handover_absent({}, options)}
              </p>
              {!more && invited && (
                <div className="space-y-2">
                  <ChoiceField
                    label={m.knowledge_collaboration_role({}, options)}
                    value={role}
                    disabled={locked}
                    onValueChange={setRole}
                    items={[
                      { value: 'reader', label: roleLabel('reader') },
                      { value: 'editor', label: roleLabel('editor') },
                    ]}
                  />
                  <Button
                    className="ui-control"
                    type="button"
                    disabled={locked}
                    onClick={(event) => startReview(event.currentTarget, invited, role)}
                  >
                    {m.knowledge_collaboration_review_invite({}, options)}
                  </Button>
                </div>
              )}
            </div>
          )}
          {review && (
            <section className="min-w-0 space-y-3 [overflow-wrap:anywhere]" aria-labelledby={`${id}-review`}>
              <h3 ref={reviewHeading} tabIndex={-1} id={`${id}-review`} className="font-medium">
                {m.knowledge_collaboration_review({}, options)}
              </h3>
              <div>
                {review.label && (
                  <p>
                    <bdi>{review.label}</bdi>
                  </p>
                )}
                <ResourceIdentifier
                  value={'realmId' in review.target ? review.target.realmId : review.target.accountId}
                  locale={locale}
                  full
                />
              </div>
              <p className="font-medium">
                {review.previous && <>{roleLabel(review.previous)} → </>}
                {'realmId' in review.target
                  ? m.knowledge_collaboration_realm_remove({}, options)
                  : review.target.role
                    ? roleLabel(review.target.role)
                    : m.knowledge_collaboration_revoke({}, options)}
              </p>
              {'realmId' in review.target ? (
                <p>{m.knowledge_collaboration_realm_effect({}, options)}</p>
              ) : (
                <>
                  <p>{m.knowledge_collaboration_direct_effect({}, options)}</p>
                  {review.target.role === 'editor' && <p>{m.knowledge_handover_editor_scope({}, options)}</p>}
                  {review.previous === 'editor' && <p>{m.knowledge_handover_before({}, options)}</p>}
                </>
              )}
              {result === 'uncertain' && <p role="alert">{m.knowledge_private_uncertain({}, options)}</p>}
              <div className="flex flex-wrap gap-2">
                <Button
                  className={knowledgeControl}
                  type="button"
                  disabled={!!busy}
                  onClick={submit}
                  variant={review.target.role ? 'default' : 'destructive'}
                >
                  {busy === 'change'
                    ? m.knowledge_collaboration_saving({}, options)
                    : retry
                      ? m.knowledge_private_retry_exact({}, options)
                      : 'realmId' in review.target
                        ? m.knowledge_collaboration_realm_confirm({}, options)
                        : review.target.role
                          ? m.knowledge_collaboration_confirm_role({}, options)
                          : m.knowledge_collaboration_confirm_revoke({}, options)}
                </Button>
                {!retry && (
                  <Button className="ui-control" type="button" variant="outline" onClick={() => setReview(null)}>
                    {m.action_cancel({}, options)}
                  </Button>
                )}
              </div>
            </section>
          )}
          <div hidden={!!review} className="min-w-0 space-y-4">
            {realms.length > 0 && (
              <div className="space-y-1">
                <h3 id={`${id}-realms`} className="font-medium">
                  {m.knowledge_collaboration_realms({}, options)}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {m.knowledge_collaboration_realm_membership({}, options)}
                </p>
                <ul className="divide-y divide-border" aria-labelledby={`${id}-realms`}>
                  {realms.map((row) => (
                    <li key={row.realmId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <p>{roleLabel(row.role)}</p>
                        <ResourceIdentifier value={row.realmId} locale={locale} full />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <a
                          className={`${knowledgeActionLink} gap-1 text-sm`}
                          href={localizeHref(`/realms/${row.realmId}/members`, options)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {m.access_realm_members({}, options)}
                          <ExternalLink aria-hidden className="size-3.5" />
                        </a>
                        <Button
                          className="ui-control-sm"
                          size="sm"
                          type="button"
                          variant="outline"
                          disabled={locked}
                          onClick={(event) => startReview(event.currentTarget, row, null)}
                        >
                          {m.knowledge_collaboration_realm_remove({}, options)}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {people.length > 0 && (
              <div>
                <h3 id={`${id}-accounts`} className="font-medium">
                  {account
                    ? m.knowledge_collaboration_role({}, options)
                    : m.knowledge_collaboration_members({}, options)}
                </h3>
                <ul className="min-w-0 divide-y divide-border" aria-labelledby={`${id}-accounts`}>
                  {people.map((row) => (
                    <li
                      key={row.accountId}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 [overflow-wrap:anywhere]"
                    >
                      <p>
                        {account ? (
                          <strong>{roleLabel(row.role)}</strong>
                        ) : (
                          <>
                            {' '}
                            {row.identity ? (
                              <bdi>{label(row)}</bdi>
                            ) : (
                              <ResourceIdentifier
                                value={row.accountId}
                                locale={locale}
                                peers={people.map((entry) => entry.accountId)}
                              />
                            )}{' '}
                            · {roleLabel(row.role)}
                          </>
                        )}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          className="ui-control-sm"
                          size="sm"
                          type="button"
                          variant="outline"
                          disabled={locked}
                          onClick={(event) =>
                            startReview(event.currentTarget, row, row.role === 'reader' ? 'editor' : 'reader')
                          }
                        >
                          {m.knowledge_collaboration_change_role({}, options)}
                        </Button>
                        <Button
                          className="ui-control-sm"
                          size="sm"
                          type="button"
                          variant="outline"
                          disabled={locked}
                          onClick={(event) => startReview(event.currentTarget, row, null)}
                        >
                          {m.knowledge_collaboration_revoke({}, options)}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!account && people.length === 0 && realms.length === 0 && (
              <p role="status">
                {editors ? m.knowledge_handover_no_editors({}, options) : m.knowledge_collaboration_empty({}, options)}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {cursor !== null && !account && (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={locked}
                  onClick={() => void run('read', (owns) => read(null, owns))}
                >
                  {m.knowledge_collaboration_first_page({}, options)}
                </Button>
              )}
              {more && (
                <Button
                  className="ui-control"
                  type="button"
                  variant="outline"
                  disabled={locked}
                  onClick={() => void run('read', (owns) => read(more, owns))}
                >
                  {account ? m.knowledge_handover_next({}, options) : m.knowledge_navigation_more({}, options)}
                </Button>
              )}
            </div>
          </div>
          {account && toolbar}
        </>
      )}
    </section>
  );
}
