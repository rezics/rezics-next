import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { EmptyState } from '@rezics/ui/empty-state';
import { FormActions } from '@rezics/ui/form-layout';
import { ListRow, ListRowControl } from '@rezics/ui/list-row';
import { ResourceDetails } from '../resource-details';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { AccountName, accountLabel } from './identity';
import { MessageBodyField } from './conversation';
import type { MessagingReturn } from './window';
import { useDirectoryMore, type DirectoryAdvance } from './directory-more';
import { MessagingWindowReturn } from './window-return';
import { messagingBodyLimit, type Conversation, type DirectDestination, type Member, type Recipient } from './model';

type AccountMatch = Recipient & { destination?: DirectDestination };
type Lookup = (handle: string, signal: AbortSignal) => Promise<AccountMatch | null>;
type Invite = (conversationId: string, recipient: Recipient) => Promise<boolean>;

export function messagingStartCopy() {
  return {
    direct: m.messaging_start_direct(),
    group: m.messaging_start_group(),
    invite: m.messaging_start_invite(),
    handle: m.messaging_start_handle(),
    find: m.messaging_start_find(),
    finding: m.messaging_start_finding(),
    notFound: m.messaging_start_not_found(),
    lookupFailed: m.messaging_start_lookup_failed(),
    ownAccount: m.messaging_start_own_account(),
    alreadySelected: m.messaging_start_already_selected(),
    chooseRecipient: m.messaging_start_choose_recipient(),
    addRecipient: m.messaging_start_add_recipient(),
    removeRecipient: (name: string) => m.messaging_start_remove_recipient({ name }),
    changeRecipient: m.messaging_start_change_recipient(),
    recipientLimit: (count: string) => m.messaging_start_recipient_limit({ count }),
    groupName: m.messaging_start_group_name(),
    firstMessage: m.messaging_start_first_message(),
    sendRequest: m.messaging_start_send_request(),
    create: m.messaging_start_create(),
    inviteAction: m.messaging_start_invite_action(),
    groupLabel: m.messaging_start_group_label(),
    chooseGroup: m.messaging_start_choose_group(),
    noGroups: m.messaging_start_no_groups(),
    working: m.messaging_start_working(),
    failed: m.messaging_start_failed(),
    sentInvitation: m.messaging_start_sent_invitation(),
  };
}

export type StartCopy = ReturnType<typeof messagingStartCopy>;

function AccountLookup({
  copy,
  lookup,
  viewerAccountId,
  excluded,
  onChoose,
  action,
  disabled,
}: {
  copy: StartCopy;
  lookup: Lookup;
  viewerAccountId: string;
  excluded: readonly Recipient[];
  onChoose: (recipient: AccountMatch) => void;
  action: string | ((account: AccountMatch) => string);
  disabled: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [handle, setHandle] = useState('');
  const [result, setResult] = useState<{ account: AccountMatch } | 'pending' | 'missing' | 'failed' | null>(null);
  const normalized = handle.trim().replace(/^@/, '').toLowerCase();

  useEffect(() => () => request.current?.abort(), []);

  async function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!normalized || result === 'pending' || disabled) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setResult('pending');
    try {
      const account = await lookup(normalized, controller.signal);
      if (!controller.signal.aborted) setResult(account ? { account } : 'missing');
    } catch {
      if (!controller.signal.aborted) setResult('failed');
    }
  }

  function choose(account: AccountMatch) {
    onChoose(account);
    setHandle('');
    setResult(null);
    input.current?.focus();
  }

  const matched = typeof result === 'object' ? result?.account : undefined;
  const own = matched?.accountId === viewerAccountId;
  const duplicate = !!matched && excluded.some((recipient) => recipient.accountId === matched.accountId);
  return (
    <div className="space-y-2">
      <form className="space-y-2" onSubmit={(event) => void find(event)}>
        <Field className="gap-2">
          <FieldLabel htmlFor={id}>{copy.handle}</FieldLabel>
          <div className="flex flex-wrap gap-2">
            <Input
              id={id}
              ref={input}
              name="handle"
              value={handle}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              maxLength={65}
              disabled={disabled}
              className="min-w-32 flex-1"
              onChange={(event) => {
                request.current?.abort();
                setHandle(event.currentTarget.value);
                setResult(null);
              }}
            />
            <Button
              className="ui-control"
              type="submit"
              variant="outline"
              disabled={disabled || !normalized || result === 'pending'}
            >
              {result === 'pending' ? copy.finding : copy.find}
            </Button>
          </div>
        </Field>
      </form>
      {result === 'missing' ? (
        <p role="status" className="text-sm text-muted-foreground">
          {copy.notFound}
        </p>
      ) : null}
      {result === 'failed' ? (
        <p role="alert" className="text-sm text-destructive">
          {copy.lookupFailed}
        </p>
      ) : null}
      {matched ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
          <strong className="min-w-0 text-sm wrap-anywhere" role="status">
            <AccountName recipient={matched} />
          </strong>
          {own || duplicate ? (
            <span className="text-sm text-muted-foreground">{own ? copy.ownAccount : copy.alreadySelected}</span>
          ) : (
            <Button
              className="ui-control h-auto max-w-full whitespace-normal wrap-anywhere"
              type="button"
              variant="secondary"
              disabled={disabled}
              onClick={() => choose(matched)}
            >
              {typeof action === 'string' ? action : action(matched)}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

type SubmissionState = 'ready' | 'working' | 'failed' | 'saved' | 'uncertain';
type SubmissionResult = boolean | 'uncertain';

function useSubmission() {
  const inFlight = useRef(false);
  const [state, setState] = useState<SubmissionState>('ready');

  async function run(action: () => Promise<SubmissionResult>) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setState('working');
    try {
      const saved = await action();
      setState(saved === 'uncertain' ? 'uncertain' : saved ? 'saved' : 'failed');
      return saved === true;
    } catch {
      setState('failed');
      return false;
    } finally {
      inFlight.current = false;
    }
  }

  return { state, run, clear: () => setState('ready') };
}

export function MessagingStart({
  mode,
  recipient,
  groups = [],
  copy = messagingStartCopy(),
  lookup,
  viewerAccountId,
  createDirect,
  createGroup,
  invite,
  loadMore,
  advance,
  returns,
  loadingMore,
  loadError,
  existingDirect,
  groupRecipientLimit,
  groupTitleLimit,
  onDirectRecipient,
  changeRecipient,
}: {
  mode: 'direct' | 'group' | 'invite';
  recipient?: Recipient | undefined;
  groups?: readonly Conversation[];
  copy?: StartCopy;
  lookup: Lookup;
  viewerAccountId: string;
  createDirect: (recipient: Recipient, body: string) => Promise<SubmissionResult>;
  createGroup: (title: string, recipients: readonly Recipient[]) => Promise<boolean>;
  invite: Invite;
  loadMore?: (() => void) | undefined;
  advance?: DirectoryAdvance | undefined;
  returns?: MessagingReturn | undefined;
  loadingMore?: boolean;
  loadError?: boolean;
  existingDirect?: boolean;
  groupRecipientLimit: number;
  groupTitleLimit: number;
  onDirectRecipient: (account: AccountMatch) => void;
  changeRecipient: () => void;
}) {
  const heading = useId();
  const groupField = useId();
  const submission = useSubmission();
  const [picked, setPicked] = useState<Recipient[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [discard, setDiscard] = useState(false);
  const [groupId, setGroupId] = useState<string | null>(null);
  const isGroup = mode === 'group';
  const isInvite = mode === 'invite';
  const otherRecipient = recipient?.accountId === viewerAccountId ? undefined : recipient;
  const working = submission.state === 'working';
  const uncertain = submission.state === 'uncertain';
  const choices = groups
    .filter(
      (group) => group.kind === 'group' && group.membership === 'active' && group.ownerAccountId === viewerAccountId,
    )
    .map((group) => ({ value: group.id, label: group.title }));
  const more = useDirectoryMore(
    advance,
    isInvite && !working ? loadMore : undefined,
    JSON.stringify([mode, recipient?.accountId, groupId]),
    choices.map((item) => item.value),
    !groupId,
  );
  const validGroup = groupId !== null && choices.some((choice) => choice.value === groupId);
  const invited = isInvite && submission.state === 'saved';
  const takeMoreRecipients = isGroup && picked.length < groupRecipientLimit;

  function choose(account: AccountMatch) {
    submission.clear();
    if (mode === 'direct') {
      onDirectRecipient(account);
      return;
    }
    setPicked((current) => [...current, account]);
  }

  function directAction({ destination }: AccountMatch) {
    if (!destination) return copy.chooseRecipient;
    if (destination.membership === 'invited') return m.messaging_start_review_request();
    if (destination.membership === 'requested') return m.messaging_start_open_sent();
    return destination.canSend ? m.messaging_page_open_conversation() : m.messaging_start_open_closed();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (existingDirect || invited || uncertain || working) return;
    if (isGroup && title.trim()) {
      void submission.run(() => createGroup(title.trim(), picked));
    } else if (isInvite && validGroup && otherRecipient) {
      void submission.run(() => invite(groupId, otherRecipient));
    } else if (mode === 'direct' && otherRecipient && body.trim()) {
      void submission.run(() => createDirect(otherRecipient, body.trim()));
    }
  }

  return (
    <section aria-labelledby={heading} className="min-w-0 space-y-5">
      <h1 id={heading} className="text-2xl font-semibold tracking-tight">
        {isGroup ? copy.group : isInvite ? copy.invite : copy.direct}
      </h1>
      {isGroup || !otherRecipient ? (
        <div className="space-y-3">
          {!isGroup || takeMoreRecipients ? (
            <AccountLookup
              copy={copy}
              lookup={lookup}
              viewerAccountId={viewerAccountId}
              excluded={picked}
              onChoose={choose}
              action={isGroup ? copy.addRecipient : directAction}
              disabled={working}
            />
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {copy.recipientLimit(new Intl.NumberFormat(getLocale()).format(groupRecipientLimit))}
            </p>
          )}
          {isGroup && picked.length ? (
            <ul role="list">
              {picked.map((account) => (
                <ListRow
                  key={account.accountId}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-1"
                >
                  <span className="min-w-0 font-medium wrap-anywhere">
                    <AccountName recipient={account} />
                  </span>
                  <ListRowControl>
                    <Button
                      className="ui-control-sm"
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={working}
                      onClick={() =>
                        setPicked((current) => current.filter((item) => item.accountId !== account.accountId))
                      }
                    >
                      {copy.removeRecipient(accountLabel(account))}
                    </Button>
                  </ListRowControl>
                </ListRow>
              ))}
            </ul>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 font-medium wrap-anywhere">
            <AccountName recipient={otherRecipient} />
          </span>
          {mode === 'direct' && !existingDirect && !uncertain ? (
            <>
              <Button
                className="ui-control"
                type="button"
                variant="ghost"
                disabled={working}
                onClick={() => (body ? setDiscard(true) : changeRecipient())}
              >
                {copy.changeRecipient}
              </Button>
              <AlertDialog open={discard} onOpenChange={setDiscard}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{copy.changeRecipient}</AlertDialogTitle>
                    <AlertDialogDescription className="wrap-anywhere">
                      <AccountName recipient={otherRecipient} /> · {m.messaging_start_discard()}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{m.messaging_group_cancel()}</AlertDialogCancel>
                    <AlertDialogAction variant="destructive" onClick={changeRecipient}>
                      {copy.changeRecipient}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </>
          ) : null}
        </div>
      )}
      {isGroup || otherRecipient ? (
        <form onSubmit={submit} className="space-y-4">
          {isGroup ? (
            <Field className="gap-2">
              <FieldLabel htmlFor={groupField}>{copy.groupName}</FieldLabel>
              <Input
                id={groupField}
                name="groupName"
                value={title}
                disabled={working}
                maxLength={groupTitleLimit}
                onChange={(event) => setTitle(event.currentTarget.value)}
              />
            </Field>
          ) : isInvite ? (
            choices.length ? (
              <Field className="gap-2">
                <FieldLabel htmlFor={groupField}>{copy.groupLabel}</FieldLabel>
                <Select
                  name="group"
                  value={validGroup ? groupId : null}
                  items={choices}
                  disabled={working}
                  onValueChange={(id) => {
                    if (id !== groupId) submission.clear();
                    setGroupId(id);
                  }}
                >
                  <SelectTrigger id={groupField} className="w-full min-w-0">
                    <SelectValue placeholder={copy.chooseGroup} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {choices.map((choice) => (
                        <SelectItem key={choice.value} value={choice.value}>
                          {choice.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            ) : !loadError && !loadMore && !returns ? (
              <EmptyState title={copy.noGroups} density="compact" />
            ) : null
          ) : (
            <div className="space-y-2">
              <MessageBodyField
                label={copy.firstMessage}
                showLabel
                value={body}
                maxLength={messagingBodyLimit}
                onChange={(value) => {
                  if (submission.state === 'failed') submission.clear();
                  setBody(value);
                }}
                readOnly={uncertain || existingDirect}
                disabled={working}
              />
              {!existingDirect &&
                (uncertain ? (
                  <p role="alert" className="text-sm leading-6">
                    {m.messaging_start_unconfirmed()}
                  </p>
                ) : (
                  <p className="text-sm leading-6 text-muted-foreground">{m.messaging_start_request_hint()}</p>
                ))}
            </div>
          )}
          {isInvite && loadError ? (
            <p role="alert" className="text-sm text-destructive">
              {m.messaging_page_unavailable()}
            </p>
          ) : null}
          <FormActions className="empty:hidden">
            {uncertain && !existingDirect && otherRecipient ? (
              <Button
                type="button"
                className="ui-control"
                onClick={() => void submission.run(() => createDirect(otherRecipient, body.trim()))}
              >
                {m.messaging_start_retry_request()}
              </Button>
            ) : !existingDirect && !invited && (!isInvite || choices.length > 0) ? (
              <Button
                type="submit"
                className="ui-control"
                focusableWhenDisabled
                disabled={working || (isGroup ? !title.trim() : isInvite ? !validGroup : !body.trim())}
              >
                {working ? copy.working : isGroup ? copy.create : isInvite ? copy.inviteAction : copy.sendRequest}
              </Button>
            ) : null}
            {isInvite && returns && <MessagingWindowReturn actions={returns} disabled={loadingMore || working} />}
            {isInvite && loadMore ? (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                disabled={loadingMore || working}
                onClick={more}
              >
                {loadingMore
                  ? m.messaging_directory_loading_more()
                  : loadError
                    ? m.messaging_page_retry()
                    : m.messaging_directory_load_more()}
              </Button>
            ) : null}
          </FormActions>
          {!existingDirect && submission.state === 'failed' ? (
            <p role="alert" className="text-sm text-destructive">
              {copy.failed}
            </p>
          ) : null}
          {invited ? (
            <p role="status" className="text-sm text-muted-foreground">
              {copy.sentInvitation}
            </p>
          ) : null}
        </form>
      ) : null}
    </section>
  );
}

export function messagingGroupCopy() {
  return {
    details: m.messaging_group_details(),
    members: m.messaging_group_members(),
    owner: m.messaging_group_owner(),
    invited: m.messaging_group_invited(),
    invite: m.messaging_group_invite(),
    remove: m.messaging_group_remove(),
    removeName: (name: string) => m.messaging_group_remove_name({ name }),
    removeDetail: m.messaging_group_remove_detail(),
    withdraw: m.messaging_group_withdraw(),
    withdrawName: (name: string) => m.messaging_group_withdraw_name({ name }),
    withdrawDetail: m.messaging_group_withdraw_detail(),
    transfer: m.messaging_group_transfer(),
    transferName: (name: string) => m.messaging_group_transfer_name({ name }),
    transferDetail: m.messaging_group_transfer_detail(),
    leave: m.messaging_group_leave(),
    leaveDetail: m.messaging_group_leave_detail(),
    ownerLeaveDetail: m.messaging_group_owner_leave_detail(),
    cancel: m.messaging_group_cancel(),
    working: m.messaging_group_working(),
    failed: m.messaging_group_failed(),
    updated: m.messaging_group_updated(),
  };
}

export type GroupCopy = ReturnType<typeof messagingGroupCopy>;

type GroupAction = { kind: 'leave' } | { kind: 'remove' | 'transfer'; member: Member };

export function MessagingGroup({
  conversation,
  viewerAccountId,
  copy = messagingGroupCopy(),
  startCopy = messagingStartCopy(),
  lookup,
  invite,
  remove,
  transfer,
  leave,
}: {
  conversation: Conversation;
  viewerAccountId: string;
  copy?: GroupCopy;
  startCopy?: StartCopy;
  lookup: Lookup;
  invite: Invite;
  remove: (conversationId: string, accountId: string) => Promise<boolean>;
  transfer: (conversationId: string, accountId: string) => Promise<boolean>;
  leave: (conversationId: string) => Promise<boolean>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const membership = useSubmission();
  const invitation = useSubmission();
  const [action, setAction] = useState<GroupAction | null>(null);
  const [recipient, setRecipient] = useState<Recipient>();
  const members = conversation.members;
  const owner = conversation.ownerAccountId === viewerAccountId;
  const acting = membership.state === 'working';
  const inviting = invitation.state === 'working';
  const withdrawing = action?.kind === 'remove' && action.member.membership === 'invited';
  const actionTitle =
    action?.kind === 'remove'
      ? (withdrawing ? copy.withdrawName : copy.removeName)(accountLabel(action.member))
      : action?.kind === 'transfer'
        ? copy.transferName(accountLabel(action.member))
        : copy.leave;
  const actionDetail =
    action?.kind === 'remove'
      ? withdrawing
        ? copy.withdrawDetail
        : copy.removeDetail
      : action?.kind === 'transfer'
        ? copy.transferDetail
        : owner
          ? copy.ownerLeaveDetail
          : copy.leaveDetail;
  const actionLabel =
    action?.kind === 'remove'
      ? withdrawing
        ? copy.withdraw
        : copy.remove
      : action?.kind === 'transfer'
        ? copy.transfer
        : copy.leave;

  function ask(next: GroupAction, control: HTMLElement) {
    returnTo.current = control;
    membership.clear();
    setAction(next);
  }

  async function confirm() {
    if (!action) return;
    const id = conversation.id;
    const saved = await membership.run(() => {
      if (action.kind === 'leave') return leave(id);
      const current = members?.find((member) => member.accountId === action.member.accountId);
      if (!owner || !current || current.membership !== action.member.membership) return Promise.resolve(false);
      return action.kind === 'remove' ? remove(id, action.member.accountId) : transfer(id, action.member.accountId);
    });
    if (saved) setAction(null);
  }

  async function sendInvitation() {
    if (!recipient || !owner) return;
    const saved = await invitation.run(() => invite(conversation.id, recipient));
    if (saved) setRecipient(undefined);
  }

  if (conversation.kind !== 'group' || conversation.membership !== 'active' || !members) return null;
  return (
    <ResourceDetails key={conversation.id} label={copy.details}>
      <div ref={container} tabIndex={-1} className="space-y-5">
        <section className="space-y-2" aria-label={copy.members}>
          <h2 className="font-semibold">{copy.members}</h2>
          <ul role="list">
            {members.map((member) => (
              <ListRow key={member.accountId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                  <span className="min-w-0 font-medium wrap-anywhere">
                    <AccountName recipient={member} />
                  </span>
                  {member.accountId === conversation.ownerAccountId ? (
                    <span className="text-muted-foreground">{copy.owner}</span>
                  ) : null}
                  {member.membership === 'invited' ? (
                    <span className="text-muted-foreground">{copy.invited}</span>
                  ) : null}
                </div>
                {owner && member.accountId !== viewerAccountId ? (
                  <ListRowControl className="flex flex-wrap items-center gap-1">
                    {member.membership === 'active' ? (
                      <Button
                        className="ui-control-sm"
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={acting || inviting}
                        aria-label={copy.transferName(accountLabel(member))}
                        onClick={(event) => ask({ kind: 'transfer', member }, event.currentTarget)}
                      >
                        {copy.transfer}
                      </Button>
                    ) : null}
                    <Button
                      className="ui-control-sm"
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={acting || inviting}
                      aria-label={(member.membership === 'invited' ? copy.withdrawName : copy.removeName)(
                        accountLabel(member),
                      )}
                      onClick={(event) => ask({ kind: 'remove', member }, event.currentTarget)}
                    >
                      {member.membership === 'invited' ? copy.withdraw : copy.remove}
                    </Button>
                  </ListRowControl>
                ) : null}
              </ListRow>
            ))}
          </ul>
        </section>
        {owner ? (
          <section className="space-y-2" aria-label={copy.invite}>
            <h2 className="font-semibold">{copy.invite}</h2>
            {recipient ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 font-medium wrap-anywhere">
                  <AccountName recipient={recipient} />
                </span>
                <Button
                  className="ui-control-sm"
                  type="button"
                  size="sm"
                  disabled={inviting || acting}
                  onClick={() => void sendInvitation()}
                >
                  {inviting ? startCopy.working : startCopy.inviteAction}
                </Button>
                <Button
                  className="ui-control-sm"
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={inviting || acting}
                  onClick={() => {
                    setRecipient(undefined);
                    invitation.clear();
                  }}
                >
                  {startCopy.changeRecipient}
                </Button>
              </div>
            ) : (
              <AccountLookup
                copy={startCopy}
                lookup={lookup}
                viewerAccountId={viewerAccountId}
                excluded={members}
                onChoose={(account) => {
                  invitation.clear();
                  setRecipient(account);
                }}
                action={startCopy.chooseRecipient}
                disabled={acting}
              />
            )}
            {invitation.state === 'failed' ? (
              <p role="alert" className="text-sm text-destructive">
                {startCopy.failed}
              </p>
            ) : null}
            {invitation.state === 'saved' ? (
              <p role="status" className="text-sm text-muted-foreground">
                {startCopy.sentInvitation}
              </p>
            ) : null}
          </section>
        ) : null}
        <div className="space-y-2">
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={acting || inviting}
            onClick={(event) => ask({ kind: 'leave' }, event.currentTarget)}
          >
            {copy.leave}
          </Button>
          {membership.state === 'saved' ? (
            <p role="status" className="text-sm text-muted-foreground">
              {copy.updated}
            </p>
          ) : null}
        </div>
      </div>
      <AlertDialog
        open={!!action}
        onOpenChange={(open) => {
          if (!open && !acting) setAction(null);
        }}
      >
        <AlertDialogContent
          finalFocus={() => {
            const control = returnTo.current;
            return control?.isConnected ? control : (container.current ?? undefined);
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{actionTitle}</AlertDialogTitle>
            <AlertDialogDescription>{actionDetail}</AlertDialogDescription>
          </AlertDialogHeader>
          {membership.state === 'failed' ? (
            <p role="alert" className="text-sm text-destructive">
              {copy.failed}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel className="ui-control" disabled={acting}>
              {copy.cancel}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              className="ui-control"
              variant={action?.kind === 'transfer' ? 'default' : 'destructive'}
              disabled={acting || !action}
              onClick={() => void confirm()}
            >
              {acting ? copy.working : actionLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ResourceDetails>
  );
}
