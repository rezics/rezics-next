import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { AccessDeparture, useAccessDraft } from './departure';
import { PendingAccessIntent } from './pending-intent';
import { AccessDraftStore, accessAuthority, grantReference } from './draft';
import { AuthoringDepartureBoundary } from '../../threads/authoring-departure';
import { recipientRequest } from './request';
import { OwnerTransferForm, resourceName, identityLabel } from './owner-transfer.tsx';
import { realmOwnerRole, transferableOwner } from './owner-transfer.ts';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { AccessScope } from './scope';
import { GrantList, subjectIdentity, subjectTitle, mayChangeGrant } from './grant-list';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { AccountConfirmationDialog } from '../confirmation-dialog';
import { Plus, RefreshCw } from 'lucide-react';
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { m } from '../../paraglide/messages.js';
import {
  interval,
  type AccessIO,
  type AccessSnapshot,
  type AccessState,
  type Change,
  type Grant,
  type Identity,
  type Subject,
} from './data';
import { GrantContents, GrantReview, PermissionExpansion, grantInterval } from './grant-review';
import { permissionPresentation, rolePresentation } from './permission-presentation';
import { AccessRecovery } from './recovery';

const controlClass = 'ui-control min-w-0';
const selectClass =
  'max-w-full whitespace-normal w-full min-w-0 data-[size=default]:h-auto *:data-[slot=select-value]:line-clamp-none *:data-[slot=select-value]:wrap-anywhere';

type DutyTemplate = { label: string; actions: readonly string[] };
export type StaffGrantOptions = { recipient: string; templates: readonly DutyTemplate[] };

function canOffer(page: AccessSnapshot, template: DutyTemplate) {
  return (
    page.mutationState === 'ready' &&
    template.actions.length > 0 &&
    template.actions.every((action) => page.actions.includes(action))
  );
}

function canAdd(page: AccessSnapshot) {
  return page.mutationState === 'ready' && (page.actions.length > 0 || page.roles.some((item) => item.delegable));
}

function SubjectName({ subject, page }: { subject: Subject; page: AccessSnapshot }) {
  const identity = subjectIdentity(page, subject);
  return (
    <>
      <bdi>{subjectTitle(subject, identity)}</bdi>
      {identity?.state === 'active' && identity.displayName && identity.handle && (
        <bdi className="ms-2 font-normal text-muted-foreground">@{identity.handle}</bdi>
      )}
    </>
  );
}

function localDate(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, -1);
}

function useRecipientLookup(io: AccessIO, draft?: { recipient: string; handle: string }, actorOnly = false) {
  const [recipient, setRecipient] = useState(draft?.recipient ?? 'account');
  const [handle, setHandle] = useState(draft?.handle ?? '');
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const requestAbort = useRef<AbortController | null>(null);
  // Cancelling or replacing a form retires both successful and failed reads.
  useLayoutEffect(
    () => () => {
      generation.current++;
      requestAbort.current?.abort();
    },
    [],
  );

  const invalidate = () => {
    generation.current++;
    requestAbort.current?.abort();
    setIdentity(null);
    setFinding(false);
    setError(null);
  };
  const lookup = async () => {
    const request = ++generation.current;
    requestAbort.current?.abort();
    const caller = (requestAbort.current = new AbortController());
    setFinding(true);
    setIdentity(null);
    setError(null);
    try {
      const found = await recipientRequest((signal) => io.lookup(handle, signal), caller.signal);
      if (request !== generation.current) return;
      if (
        !found ||
        found.state !== 'active' ||
        (actorOnly && found.kind !== 'actor') ||
        (recipient === 'organization' && found.kind !== 'organization')
      ) {
        setError(m.access_lookup_failed());
      } else {
        setIdentity(found);
      }
    } catch {
      if (request === generation.current) setError(m.access_unavailable());
    } finally {
      if (request === generation.current) setFinding(false);
    }
  };
  return {
    recipient,
    handle,
    identity,
    finding,
    error,
    setError,
    lookup,
    retire() {
      generation.current++;
      requestAbort.current?.abort();
    },
    changeHandle(value: string) {
      invalidate();
      setHandle(value);
    },
    changeRecipient(value: string) {
      invalidate();
      setRecipient(value);
    },
  };
}

function GrantForm({
  page,
  grant,
  io,
  onSubmit,
  onCancel,
  drafts,
  staff,
  template,
}: {
  staff?: StaffGrantOptions | undefined;
  template: DutyTemplate | null;
  drafts: AccessDraftStore;
  page: AccessSnapshot;
  grant: Grant | null;
  io: AccessIO;
  onSubmit(change: Omit<Change, 'key'>): void;
  onCancel(): void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [retained] = useState(() => drafts.readGrant(page, grant));
  const [kind, setKind] = useState<'role' | 'direct'>(
    template
      ? 'direct'
      : (retained?.kind ?? grant?.kind ?? (!staff && page.roles.some((item) => item.delegable) ? 'role' : 'direct')),
  );
  const [role, setRole] = useState(
    retained?.role ?? grant?.role ?? (staff ? '' : (page.roles.find((role) => role.delegable)?.id ?? '')),
  );
  const bundle = grant?.kind === 'direct' && grant.actions.length > 1 ? grant.actions : null;
  const bundleLabel = bundle ? `${m.access_review_current()} (${bundle.length})` : '';
  const [action, setAction] = useState(
    retained?.action ?? (bundle ? 'current' : grant?.actions[0]) ?? (staff ? '' : (page.actions[0] ?? '')),
  );
  const { recipient, handle, identity, finding, error, setError, lookup, retire, changeHandle, changeRecipient } =
    useRecipientLookup(
      io,
      retained ?? (staff ? { recipient: 'account', handle: staff.recipient } : undefined),
      !!staff,
    );
  const [groupRole, setGroupRole] = useState<'owner' | 'member'>(retained?.groupRole ?? 'member');
  const [startsAt, setStartsAt] = useState(retained?.startsAt ?? localDate(grant?.startsAt ?? null));
  const [endsAt, setEndsAt] = useState(retained?.endsAt ?? localDate(grant?.endsAt ?? null));
  const [permissionFilter, setPermissionFilter] = useState(retained?.permissionFilter ?? '');
  const [review, setReview] = useState<{
    signature: string;
    advice: string;
    change: Omit<Change, 'key'>;
  } | null>(null);
  const signature = JSON.stringify([
    kind,
    role,
    action,
    template?.actions,
    recipient,
    handle,
    identity,
    groupRole,
    startsAt,
    endsAt,
  ]);
  const advice = JSON.stringify([
    page.resource,
    page.authority,
    page.roles,
    page.actions,
    page.grants,
    page.identities,
    page.mutationState,
    grant,
  ]);
  const [original] = useState(signature);
  const changed = !!retained || signature !== original;
  useLayoutEffect(() => {
    drafts.rememberGrant(
      page,
      grant,
      {
        kind,
        role,
        action,
        recipient,
        handle,
        groupRole,
        startsAt,
        endsAt,
        permissionFilter,
      },
      changed,
    );
  }, [drafts, advice, signature, permissionFilter, changed]);
  useAccessDraft(signature, changed, retire);
  useLayoutEffect(() => setReview(null), [signature, advice]);

  useLoadingFeedback(finding);
  const filter = permissionFilter.trim().toLocaleLowerCase();
  const roles = page.roles.filter((item) => {
    const name = rolePresentation(item.id);
    const expansion = item.actions.map((id) => permissionPresentation(id));
    return `${name.label} ${name.identifier} ${expansion.map((entry) => `${entry.label} ${entry.identifier}`).join(' ')}`
      .toLocaleLowerCase()
      .includes(filter);
  });
  const selectedRole = page.roles.find((item) => item.id === role);
  const matchedRoles = roles.length;
  if (selectedRole && !roles.some((item) => item.id === role)) roles.unshift(selectedRole);
  const actions = page.actions.filter((item) => {
    const name = permissionPresentation(item);
    return `${name.label} ${name.identifier} ${name.effect}`.toLocaleLowerCase().includes(filter);
  });
  const matchedActions = actions.length;
  if (page.actions.includes(action) && !actions.includes(action)) actions.unshift(action);
  const oldRole = grant?.kind === 'role' && grant.role === role ? grant.actions : null;
  const roleActions = selectedRole?.actions ?? oldRole ?? [];
  const selectedActions = bundle && action === 'current' ? bundle : [action];
  const selectedActionIsAvailable = selectedActions.every((item) => page.actions.includes(item));
  const currentReview = review?.signature === signature && review.advice === advice ? review : null;

  useLayoutEffect(() => {
    if (!currentReview) heading.current?.focus();
  }, [currentReview]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (finding || currentReview || (io.isCurrent && !io.isCurrent())) return;
    if (!event.currentTarget.checkValidity()) {
      setError(m.access_form_invalid());
      return;
    }
    const valid = interval(startsAt, endsAt);
    const subject: Subject | null =
      grant?.subject ??
      (recipient === 'active_accounts'
        ? { kind: 'active_accounts' }
        : identity
          ? recipient === 'organization'
            ? identity.kind === 'organization'
              ? { kind: 'organization', id: identity.id, role: groupRole }
              : null
            : { kind: 'account', id: identity.id }
          : null);
    if (
      page.mutationState !== 'ready' ||
      (grant && !mayChangeGrant(page, grant)) ||
      !valid ||
      !subject ||
      subject.kind === 'realm' ||
      (staff && !grant && (subject.kind !== 'account' || identity?.kind !== 'actor')) ||
      (template
        ? !canOffer(page, template)
        : kind === 'role'
          ? !page.roles.some((item) => item.id === role && item.delegable)
          : !selectedActionIsAvailable)
    ) {
      setError(m.access_form_invalid());
      return;
    }
    const change: Omit<Change, 'key'> = {
      resourceId: page.resource.id,
      operation: grant ? 'change' : 'create',
      kind,
      subject,
      role: kind === 'role' ? role : null,
      actions: template ? [...template.actions] : kind === 'direct' ? selectedActions : [],
      valid,
      ...(grant ? { previous: { role: grant.role, actions: grant.actions, valid: grant.valid } } : {}),
    };
    setReview({ signature, advice, change });
  };

  const reviewedSubject = currentReview?.change.subject;
  const reviewedIdentity =
    reviewedSubject?.kind === 'account' || reviewedSubject?.kind === 'organization'
      ? identity?.id === reviewedSubject.id
        ? identity
        : page.identities.find((item) => item.id === reviewedSubject.id)
      : undefined;
  const recipientLabel = reviewedSubject ? subjectTitle(reviewedSubject, reviewedIdentity) : '';
  const recipientKind =
    reviewedSubject?.kind === 'organization'
      ? m.access_organization_group()
      : reviewedSubject?.kind === 'active_accounts'
        ? m.access_active_accounts()
        : m.access_account();
  const recipientId =
    reviewedSubject?.kind === 'account' || reviewedSubject?.kind === 'organization' ? reviewedSubject.id : null;

  return (
    <form
      noValidate
      onSubmit={submit}
      className="min-w-0 space-y-5 border-y border-border py-5"
      aria-labelledby="access-form-heading"
      aria-busy={finding}
    >
      <header className={currentReview ? 'sr-only' : 'space-y-1'}>
        <h2
          ref={heading}
          id="access-form-heading"
          tabIndex={-1}
          className="scroll-mt-24 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-ring"
        >
          {grant ? m.access_edit_grant() : m.access_add_grant()}
        </h2>
      </header>
      {currentReview ? (
        <GrantReview
          page={page}
          grant={grant}
          change={currentReview.change}
          recipientLabel={recipientLabel}
          recipientHandle={
            reviewedIdentity?.state === 'active' && reviewedIdentity.displayName ? reviewedIdentity.handle : null
          }
          recipientKind={recipientKind}
          recipientId={recipientId}
          startsAt={startsAt}
          endsAt={endsAt}
          onBack={() => setReview(null)}
          onConfirm={() => onSubmit(currentReview.change)}
        />
      ) : (
        <>
          <section className="grid min-w-0 items-start gap-4 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            {grant ? (
              <div className="col-span-full space-y-1 [overflow-wrap:anywhere]">
                <p className="text-sm font-medium text-muted-foreground">{m.access_recipient()}</p>
                <p className="font-medium">
                  <SubjectName subject={grant.subject} page={page} />
                </p>
                {grant.role === realmOwnerRole && grant.subject.kind === 'account' && grant.state === 'active' && (
                  <p className="text-sm text-muted-foreground">{m.rw_access_last_owner()}</p>
                )}
              </div>
            ) : (
              <>
                {!staff && (
                  <Field>
                    <FieldLabel htmlFor="access-recipient">{m.access_recipient()}</FieldLabel>
                    <Select
                      items={[
                        { value: 'account', label: m.access_account() },
                        { value: 'organization', label: m.access_organization_group() },
                        { value: 'active_accounts', label: m.access_active_accounts() },
                      ]}
                      value={recipient}
                      onValueChange={(value) => changeRecipient(value!)}
                    >
                      <SelectTrigger id="access-recipient" className={selectClass}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="account">{m.access_account()}</SelectItem>
                          <SelectItem value="organization">{m.access_organization_group()}</SelectItem>
                          <SelectItem value="active_accounts">{m.access_active_accounts()}</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                {recipient !== 'active_accounts' ? (
                  <>
                    <Field>
                      <FieldLabel htmlFor="access-handle">
                        {staff ? m.staff_accounts_query() : m.access_handle()}
                      </FieldLabel>
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          id="access-handle"
                          className="min-w-32 flex-1"
                          value={handle}
                          onChange={(event) => changeHandle(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                            event.preventDefault();
                            if (!finding && handle.trim()) void lookup();
                          }}
                          autoComplete="off"
                          maxLength={65}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className={controlClass}
                          disabled={finding || !handle.trim()}
                          onClick={() => void lookup()}
                        >
                          {m.access_find_account()}
                        </Button>
                      </div>
                      <FieldDescription aria-live="polite">
                        {identity ? identityLabel(identity) : m.access_confirm_identity()}
                      </FieldDescription>
                    </Field>
                    {recipient === 'organization' ? (
                      <Field className="@2xl:col-start-2">
                        <FieldLabel htmlFor="access-group-role">{m.access_group_membership()}</FieldLabel>
                        <Select
                          items={[
                            { value: 'member', label: m.access_org_members() },
                            { value: 'owner', label: m.access_org_owners() },
                          ]}
                          value={groupRole}
                          onValueChange={(value) => setGroupRole(value! as 'owner' | 'member')}
                        >
                          <SelectTrigger id="access-group-role" className={selectClass}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value="member">{m.access_org_members()}</SelectItem>
                              <SelectItem value="owner">{m.access_org_owners()}</SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    ) : null}
                  </>
                ) : (
                  <p className="self-center text-sm font-medium">{m.access_active_accounts_description()}</p>
                )}
              </>
            )}
          </section>
          <section className="space-y-4 border-t border-border pt-4">
            {template ? (
              <div className="space-y-3">
                <h3 className="font-semibold">{template.label}</h3>
                <PermissionExpansion actions={template.actions} />
              </div>
            ) : (
              <div className="grid min-w-0 items-start gap-4 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <Field>
                  <FieldLabel htmlFor="access-kind">{m.access_grant_kind()}</FieldLabel>
                  <Select
                    items={[
                      { value: 'role', label: m.access_named_role() },
                      { value: 'direct', label: m.access_direct_action() },
                    ]}
                    value={kind}
                    disabled={grant !== null}
                    onValueChange={(value) => {
                      setKind(value! as 'role' | 'direct');
                      setPermissionFilter('');
                    }}
                  >
                    <SelectTrigger id="access-kind" className={selectClass}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="role">{m.access_named_role()}</SelectItem>
                        <SelectItem value="direct">{m.access_direct_action()}</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="access-permission-filter">{m.access_search_permissions()}</FieldLabel>
                  <Input
                    id="access-permission-filter"
                    type="search"
                    value={permissionFilter}
                    onChange={(event) => setPermissionFilter(event.target.value)}
                    aria-label={m.access_search_permissions()}
                    placeholder={m.access_search_permissions()}
                  />
                  <FieldDescription>{m.access_filter_help()}</FieldDescription>
                  <FieldLabel htmlFor="access-role">{kind === 'role' ? m.access_role() : m.access_action()}</FieldLabel>
                  <Select
                    items={[
                      { value: '', label: m.access_choose() },
                      ...(bundle ? [{ value: 'current', label: bundleLabel }] : []),
                      ...(kind === 'role'
                        ? page.roles.map((item) => {
                            const presented = rolePresentation(item.id);
                            return {
                              value: item.id,
                              label: `${presented.label} · ${presented.identifier}${item.delegable ? '' : ` — ${m.access_selection_unavailable()}`}`,
                            };
                          })
                        : page.actions.map((value) => {
                            const presented = permissionPresentation(value);
                            return { value, label: `${presented.label} · ${presented.identifier}` };
                          })),
                    ]}
                    value={kind === 'role' ? role : action}
                    onValueChange={(value) => (kind === 'role' ? setRole(value!) : setAction(value!))}
                    required
                  >
                    <SelectTrigger id="access-role" className={selectClass}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="" disabled>
                          {m.access_choose()}
                        </SelectItem>
                        {bundle && <SelectItem value="current">{bundleLabel}</SelectItem>}
                        {kind === 'role'
                          ? roles.map((item) => {
                              const presented = rolePresentation(item.id);
                              return (
                                <SelectItem key={item.id} value={item.id} disabled={!item.delegable}>
                                  {`${presented.label} · ${presented.identifier}${item.delegable ? '' : ` — ${m.access_selection_unavailable()}`}`}
                                </SelectItem>
                              );
                            })
                          : actions.map((item) => {
                              const presented = permissionPresentation(item);
                              return (
                                <SelectItem key={item} value={item}>
                                  {`${presented.label} · ${presented.identifier}`}
                                </SelectItem>
                              );
                            })}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  {(kind === 'role' ? matchedRoles : matchedActions) === 0 ? (
                    <p role="status" className="text-sm text-muted-foreground">
                      {m.access_no_permission_matches()}
                    </p>
                  ) : null}
                  {kind === 'role' ? (
                    <div className="space-y-2">
                      {roleActions.length ? <PermissionExpansion actions={roleActions} /> : null}
                      {selectedRole && !selectedRole.delegable ? (
                        <p className="text-sm text-muted-foreground">{m.access_selection_unavailable()}</p>
                      ) : null}
                      {roles.some((item) => item.id !== role) ? (
                        <details className="max-h-64 overflow-y-auto border-t border-border pt-3">
                          <NativeDisclosureSummary className="ui-control cursor-pointer content-center font-medium">
                            {m.access_review_expansion()}
                          </NativeDisclosureSummary>
                          <ul className="mt-3 grid gap-4">
                            {roles
                              .filter((item) => item.id !== role)
                              .map((item) => {
                                const presented = rolePresentation(item.id);
                                return (
                                  <li key={item.id} className="min-w-0">
                                    <p className="font-medium">{presented.label}</p>
                                    <code className="break-all text-xs text-muted-foreground">
                                      {presented.identifier}
                                    </code>
                                    {!item.delegable ? (
                                      <p className="text-sm text-muted-foreground">
                                        {m.access_selection_unavailable()}
                                      </p>
                                    ) : null}
                                    <PermissionExpansion actions={item.actions} />
                                  </li>
                                );
                              })}
                          </ul>
                        </details>
                      ) : null}
                    </div>
                  ) : selectedActionIsAvailable || bundle ? (
                    <>
                      <PermissionExpansion actions={selectedActions} />
                      {!selectedActionIsAvailable && <p>{m.access_selection_unavailable()}</p>}
                    </>
                  ) : null}
                </Field>
              </div>
            )}
          </section>
          <section aria-label={m.access_interval_help()} className="space-y-4 border-t border-border pt-4">
            <p className="text-sm text-muted-foreground">{m.access_interval_help()}</p>
            <div className="grid min-w-0 gap-4 @2xl:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="access-start">{m.access_starts()}</FieldLabel>
                <Input
                  id="access-start"
                  type="datetime-local"
                  step="any"
                  value={startsAt}
                  onChange={(event) => setStartsAt(event.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="access-end">{m.access_ends()}</FieldLabel>
                <Input
                  id="access-end"
                  type="datetime-local"
                  step="any"
                  value={endsAt}
                  onChange={(event) => setEndsAt(event.target.value)}
                />
              </Field>
            </div>
          </section>
          {finding ? (
            <p role="status" className="text-sm text-muted-foreground">
              {m.access_loading()}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button type="submit" className={controlClass} disabled={finding}>
              {m.access_review_title()}
            </Button>
            <Button type="button" className={controlClass} variant="ghost" onClick={onCancel}>
              {m.access_cancel()}
            </Button>
          </div>
        </>
      )}
    </form>
  );
}
export function ResourceAccessPage({
  initial,
  io,
  recovery,
  from,
  staff,
}: {
  staff?: StaffGrantOptions | undefined;
  initial: AccessState;
  io: AccessIO;
  recovery?: AccessRecovery;
  from?: string | undefined;
}) {
  // A loader's resource and complete acting authority own all controller and form state.
  const scope =
    initial.status === 'ready' ? JSON.stringify([initial.page.resource, initial.page.authority]) : initial.status;
  const [lifetime, setLifetime] = useState({ scope, io, recovery, version: 0 });
  if (lifetime.scope !== scope || lifetime.io !== io || lifetime.recovery !== recovery) {
    setLifetime({ scope, io, recovery, version: lifetime.version + 1 });
    return null;
  }
  return (
    <AuthoringDepartureBoundary
      navigationMessages={{
        title: m.access_leave_title(),
        unsaved: m.access_leave_unsaved(),
        pending: m.access_leave_pending(),
        discardTitle: m.access_leave_title(),
        discardUnsaved: m.access_leave_unsaved(),
        discardPending: m.access_leave_pending(),
        discardAction: m.thread_authoring_leave(),
      }}
    >
      <ResourceAccessEditor
        key={lifetime.version}
        from={from}
        staff={staff}
        initial={initial}
        io={io}
        {...(recovery ? { recovery } : {})}
      />
    </AuthoringDepartureBoundary>
  );
}

function ResourceAccessEditor({
  initial,
  io,
  recovery,
  from,
  staff,
}: {
  staff?: StaffGrantOptions | undefined;
  initial: AccessState;
  io: AccessIO;
  recovery?: AccessRecovery;
  from?: string | undefined;
}) {
  const [controller] = useState(() => recovery ?? new AccessRecovery(initial, io));
  useLayoutEffect(controller.activate, [controller]);
  const opener = useRef<HTMLButtonElement | null>(null);
  const currentHeading = useRef<HTMLHeadingElement>(null);
  const focusHandoff = useRef(0);
  const releaseFocusWatch = useRef<(() => void) | null>(null);
  useLayoutEffect(
    () => () => {
      focusHandoff.current++;
      releaseFocusWatch.current?.();
      releaseFocusWatch.current = null;
    },
    [controller],
  );
  const state = useSyncExternalStore(controller.subscribe, controller.snapshot, controller.snapshot);
  useLoadingFeedback(
    state.busy || state.page.status === 'loading',
    state.page.status === 'loading' ? 'cover' : 'activity',
  );
  const [drafts] = useState(() => new AccessDraftStore());
  useSyncExternalStore(drafts.subscribe, drafts.snapshot, drafts.snapshot);
  const [editorVisit, setEditorVisit] = useState(0);
  const [grantWindow, setGrantWindow] = useState(0);
  const [duty, setDuty] = useState<DutyTemplate | null>(null);
  const [form, setForm] = useState<Grant | 'new' | null>(null);
  const [revoke, setRevoke] = useState<{ grant: Grant; advice: string } | null>(null);
  const [transfer, setTransfer] = useState<Grant | null>(null);
  const [admittedScope, setAdmittedScope] = useState(initial.status === 'ready' ? accessAuthority(initial.page) : null);
  const page = state.page.status === 'ready' ? state.page.page : null;
  const advice = page ? JSON.stringify(page) : '';
  const editingGrant =
    page && form && form !== 'new'
      ? page.grants.find((item) => mayChangeGrant(page, item) && grantReference(item) === grantReference(form))
      : null;
  const transferringGrant =
    page && transfer
      ? page.grants.find((item) => transferableOwner(page, item) && grantReference(item) === grantReference(transfer))
      : null;
  const templates = page && staff ? staff.templates.filter((item) => canOffer(page, item)) : [];
  const editing = !!page && (form === 'new' ? canAdd(page) && (!duty || canOffer(page, duty)) : !!editingGrant);
  const sameScope = !!page && admittedScope === accessAuthority(page);
  const restoreFocus = () => {
    const target = opener.current;
    opener.current = null;
    if (target?.isConnected && !target.disabled) target.focus();
    else currentHeading.current?.focus();
  };
  const closeEditor = () => {
    drafts.clear();
    setForm(null);
    setTransfer(null);
    restoreFocus();
  };
  useLayoutEffect(() => {
    if (
      state.page.status === 'denied' ||
      (page && !sameScope) ||
      (page && form && !editing) ||
      (page && transfer && !transferringGrant)
    ) {
      drafts.clear();
      setForm(null);
      setTransfer(null);
      setRevoke(null);
      if (page) setAdmittedScope(accessAuthority(page));
    }
  }, [state.page, drafts, sameScope, editing, form, transfer, transferringGrant]);
  const removalReview = sameScope && !state.busy && !state.pending && revoke?.advice === advice ? revoke.grant : null;
  const notice =
    state.phase === 'saved'
      ? m.access_saved()
      : state.phase === 'conflict'
        ? m.access_conflict()
        : state.phase === 'refused'
          ? m.access_refused()
          : state.phase === 'uncertain'
            ? m.access_uncertain()
            : state.phase === 'preparing'
              ? m.access_preparing()
              : state.phase === 'denied'
                ? m.access_denied()
                : null;
  return (
    <AccessDeparture
      retainedDraft={(!page || state.busy) && drafts.changed}
      unresolved={state.page.status !== 'denied' && state.phase !== 'denied' && (!!state.pending || state.reconciling)}
      retire={controller.retire}
      abandon={controller.abandon}
    >
      {(move) => {
        const addGrant = (target: HTMLButtonElement, template: DutyTemplate | null) => {
          move(() => {
            const current = controller.snapshot();
            if (!controller.isCurrentLifetime() || current.page !== state.page || current.busy || current.pending)
              return;
            opener.current = target;
            drafts.clear();
            setTransfer(null);
            setDuty(template);
            setEditorVisit((value) => value + 1);
            setForm('new');
          });
        };
        const requestPageMove = (keyboard: boolean, initiatingControl: HTMLElement, read: () => Promise<boolean>) => {
          if (state.busy || state.pending) return;
          releaseFocusWatch.current?.();
          releaseFocusWatch.current = null;
          const ticket = ++focusHandoff.current;
          move(
            () => {
              if (!controller.isCurrentLifetime()) return;
              drafts.clear();
              setForm(null);
              setRevoke(null);
              setTransfer(null);
              let eligible = keyboard;
              const onFocusIn = (event: FocusEvent) => {
                if (event.target !== document.body && event.target !== initiatingControl) eligible = false;
              };
              const release = () => {
                document.removeEventListener('focusin', onFocusIn);
                if (releaseFocusWatch.current === release) releaseFocusWatch.current = null;
              };
              if (keyboard) {
                document.addEventListener('focusin', onFocusIn);
                releaseFocusWatch.current = release;
              }
              void read()
                .then((admitted) => {
                  if (!admitted || focusHandoff.current !== ticket || !controller.isCurrentLifetime()) return;
                  setGrantWindow((value) => value + 1);
                  if (!eligible) return;
                  const active = document.activeElement;
                  if (active === initiatingControl || active === document.body || !initiatingControl.isConnected)
                    currentHeading.current?.focus();
                })
                .finally(release);
            },
            { abandon: false, admit: controller.isCurrentLifetime },
          );
        };
        return (
          <article className="@container mx-auto min-w-0 w-full max-w-5xl space-y-4 pb-8 wrap-anywhere">
            <AccessScope page={page} from={from} embedded={!!staff} />
            {notice && !(state.phase === 'denied' && state.page.status === 'denied') ? (
              <p role="status" className="border-s-2 border-primary ps-3 text-sm font-medium">
                {notice}
              </p>
            ) : null}
            {state.pending && state.page.status !== 'denied' && (!state.busy || state.phase !== 'idle') ? (
              <section
                aria-labelledby="access-pending-intent-heading"
                className="min-w-0 space-y-3 border-t border-border py-4"
              >
                <div className="space-y-1">
                  <h2 id="access-pending-intent-heading" className="text-lg font-semibold">
                    {state.pending.kind === 'realm-owner-transfer'
                      ? m.access_transfer_owner()
                      : state.pending.operation === 'create'
                        ? m.access_add_grant()
                        : state.pending.operation === 'change'
                          ? m.access_edit_grant()
                          : m.access_revoke()}
                  </h2>
                  <p className="text-sm text-muted-foreground">{m.access_retry_help()}</p>
                </div>
                <PendingAccessIntent intent={state.pending} />
                <Button
                  type="button"
                  className={controlClass}
                  disabled={state.busy}
                  onClick={() => void controller.retry()}
                >
                  {m.access_retry_operation()}
                </Button>
              </section>
            ) : null}
            <section
              aria-labelledby="access-current-grants-heading"
              aria-busy={state.busy}
              className="min-w-0 space-y-5 border-t border-border pt-5"
            >
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <h2
                  ref={currentHeading}
                  id="access-current-grants-heading"
                  tabIndex={-1}
                  className="scroll-mt-24 text-xl font-semibold tracking-tight focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {m.access_current_grants()}
                </h2>
                {page && (
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      className={controlClass}
                      aria-disabled={state.busy}
                      onClick={() => {
                        if (state.busy) return;
                        setRevoke(null);
                        void controller.reload();
                      }}
                    >
                      <RefreshCw aria-hidden="true" />
                      {m.access_reload()}
                    </Button>
                    {canAdd(page) && (
                      <Button
                        type="button"
                        className={controlClass}
                        disabled={state.busy || !!state.pending}
                        onClick={(event) => addGrant(event.currentTarget, null)}
                      >
                        <Plus aria-hidden="true" />
                        {m.access_add_grant()}
                      </Button>
                    )}
                  </div>
                )}
              </div>
              {page && sameScope && !state.busy && !state.pending && (
                <>
                  {templates.length > 0 && !editing && !transferringGrant && (
                    <details className="min-w-0 space-y-2">
                      <NativeDisclosureSummary className="ui-control cursor-pointer content-center font-medium text-primary">
                        {m.staff_permissions_templates()}
                      </NativeDisclosureSummary>
                      <p className="max-w-prose text-sm text-muted-foreground">{m.staff_permissions_template_help()}</p>
                      <div className="flex flex-wrap gap-2">
                        {templates.map((template) => (
                          <Button
                            key={template.actions.join(',')}
                            type="button"
                            variant="outline"
                            className="ui-control h-auto whitespace-normal"
                            onClick={(event) => addGrant(event.currentTarget, template)}
                          >
                            {template.label}
                          </Button>
                        ))}
                      </div>
                    </details>
                  )}
                  {transferringGrant && (
                    <OwnerTransferForm
                      key={editorVisit}
                      page={page}
                      grant={transferringGrant}
                      drafts={drafts}
                      io={io}
                      onCancel={() => move(closeEditor)}
                      onConfirm={(input) => {
                        drafts.clear();
                        setTransfer(null);
                        currentHeading.current?.focus();
                        void controller.submitTransfer(input);
                      }}
                    />
                  )}
                  {editing && (
                    <GrantForm
                      key={editorVisit}
                      page={page}
                      drafts={drafts}
                      grant={editingGrant ?? null}
                      staff={staff}
                      template={form === 'new' ? duty : null}
                      io={io}
                      onCancel={() => move(closeEditor)}
                      onSubmit={(change) => {
                        drafts.clear();
                        setForm(null);
                        currentHeading.current?.focus();
                        void controller.submit(change);
                      }}
                    />
                  )}
                </>
              )}
              {!page ? (
                <section aria-busy={state.busy || state.page.status === 'loading'} className="space-y-4">
                  <p role={state.page.status === 'unavailable' ? 'alert' : 'status'}>
                    {state.page.status === 'denied'
                      ? m.access_denied()
                      : state.page.status === 'loading'
                        ? m.access_loading()
                        : state.page.status === 'preparing'
                          ? m.access_preparing()
                          : m.access_unavailable()}
                  </p>
                  {state.page.status === 'loading' && (
                    <div aria-hidden="true" className="grid gap-4">
                      <Skeleton className="h-5 w-2/5" />
                      <Skeleton className="h-10 w-full" />
                      <Skeleton className="h-10 w-4/5" />
                    </div>
                  )}
                  {state.page.status !== 'loading' ? (
                    <Button
                      type="button"
                      variant="outline"
                      className={controlClass}
                      disabled={state.busy}
                      onClick={() => void controller.retryPage()}
                    >
                      {m.access_retry_page()}
                    </Button>
                  ) : null}
                </section>
              ) : (
                <>
                  <GrantList
                    key={JSON.stringify([accessAuthority(page), grantWindow])}
                    page={page}
                    initialFilter={staff?.recipient}
                    locked={state.busy || !!state.pending}
                    transfers={!!io.transfer}
                    onAction={(grant, action, target) => {
                      const current = controller.snapshot();
                      if (
                        current.busy ||
                        current.pending ||
                        current.page !== state.page ||
                        !controller.isCurrentLifetime()
                      )
                        return;
                      move(() => {
                        drafts.clear();
                        opener.current = target;
                        setEditorVisit((value) => value + 1);
                        setForm(action === 'edit' ? grant : null);
                        setTransfer(action === 'transfer' ? grant : null);
                        setRevoke(action === 'revoke' ? { grant, advice } : null);
                      });
                    }}
                  />
                  {(state.canPrevious || state.canFirst || page.next !== null) && (
                    <nav aria-label={m.access_page_navigation()} className="flex flex-wrap gap-2 border-t pt-4">
                      {state.canPrevious ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11 min-w-0"
                          disabled={!!state.pending}
                          aria-disabled={state.busy || !!state.pending}
                          onClick={(event) =>
                            requestPageMove(
                              event.detail === 0 && document.activeElement === event.currentTarget,
                              event.currentTarget,
                              () => controller.previous(),
                            )
                          }
                        >
                          {m.access_previous_page()}
                        </Button>
                      ) : null}
                      {state.canFirst ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11 min-w-0"
                          disabled={!!state.pending}
                          aria-disabled={state.busy || !!state.pending}
                          onClick={(event) =>
                            requestPageMove(
                              event.detail === 0 && document.activeElement === event.currentTarget,
                              event.currentTarget,
                              () => controller.first(),
                            )
                          }
                        >
                          {m.access_first_page()}
                        </Button>
                      ) : null}
                      {page.next != null ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="min-h-11 min-w-0"
                          disabled={!!state.pending}
                          aria-disabled={state.busy || !!state.pending}
                          onClick={(event) =>
                            requestPageMove(
                              event.detail === 0 && document.activeElement === event.currentTarget,
                              event.currentTarget,
                              () => controller.next(),
                            )
                          }
                        >
                          {m.access_next_page()}
                        </Button>
                      ) : null}
                    </nav>
                  )}
                </>
              )}
            </section>
            <AccountConfirmationDialog
              open={removalReview !== null}
              finalFocus={() =>
                opener.current?.isConnected && !opener.current.disabled ? opener.current : currentHeading.current
              }
              title={m.access_revoke_title()}
              description={m.access_revoke_description()}
              cancelLabel={m.access_cancel()}
              confirmLabel={m.access_revoke()}
              onCancel={() => setRevoke(null)}
              onConfirm={() => {
                if (!removalReview || !page) return;
                const { kind, subject, role, actions, valid } = removalReview;
                if (subject.kind === 'realm') return;
                setRevoke(null);
                setForm(null);
                setTransfer(null);
                void controller.submit({
                  resourceId: page.resource.id,
                  operation: 'revoke',
                  kind,
                  subject,
                  role,
                  actions,
                  valid,
                });
              }}
            >
              {removalReview && page ? (
                <div className="space-y-3 [overflow-wrap:anywhere]">
                  <div className="space-y-1">
                    <p className="text-sm text-muted-foreground">{m.access_resource()}</p>
                    <p className="font-semibold">{resourceName(page)}</p>
                    <code className="select-all break-all text-xs">{page.resource.id}</code>
                    <p className="text-sm">
                      {m.access_acting_as({
                        name: identityLabel(page.identities.find((item) => item.id === page.authority.accountId)),
                      })}
                    </p>
                    <code className="block select-all break-all text-xs">{page.authority.accountId}</code>
                    {page.authority.principalId && (
                      <p className="text-sm">
                        {m.access_delegated_by({
                          name: identityLabel(page.identities.find((item) => item.id === page.authority.principalId)),
                        })}
                        <code className="block select-all break-all text-xs">{page.authority.principalId}</code>
                      </p>
                    )}
                  </div>
                  <div className="space-y-1 border-t border-border pt-3">
                    <p className="text-sm text-muted-foreground">{m.access_recipient()}</p>
                    <p className="font-semibold">
                      <SubjectName subject={removalReview.subject} page={page} />
                    </p>
                  </div>
                  {removalReview.subject.kind !== 'active_accounts' && (
                    <code className="block select-all break-all text-xs">{removalReview.subject.id}</code>
                  )}
                  {removalReview.role === realmOwnerRole &&
                    removalReview.subject.kind === 'account' &&
                    removalReview.state === 'active' && (
                      <p className="text-sm font-medium">{m.rw_access_last_owner()}</p>
                    )}
                  <GrantContents kind={removalReview.kind} role={removalReview.role} actions={removalReview.actions} />
                  <p className="text-sm text-muted-foreground">{grantInterval(removalReview)}</p>
                  <p className="text-xs text-muted-foreground">
                    {m.access_identity_valid()} <code className="select-all break-all">{removalReview.valid}</code>
                  </p>
                </div>
              ) : null}
            </AccountConfirmationDialog>
          </article>
        );
      }}
    </AccessDeparture>
  );
}
