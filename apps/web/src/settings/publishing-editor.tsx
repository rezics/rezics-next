import { ResourceIdentifier } from '../resource-identifier';
import type { PublishingGrantInput } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import {
  destinationId,
  publishingRecipient,
  type Destination,
  type GrantReview,
} from '../accounts/publishing/contract';
import { requestPublishing } from '../accounts/publishing/browser';
import type { Pairing } from '../accounts/publishing/pairing';
import { GrantScope, RecipientReview } from '../accounts/publishing/summary';
import { m } from '../paraglide/messages.js';
import { useSettingsAmbient } from './adapters/ambient-view';
import { useSettingsLiveness, type SettingsSessionOwner } from './settings-session-owner';

const day = 86_400_000;
function localTime(time: number) {
  return new Date(time - new Date(time).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function PublishingEditor({
  owner,
  pairing,
  locked,
  onGrant,
  onCancel,
}: {
  owner: SettingsSessionOwner;
  pairing: Pairing | null;
  locked: boolean;
  onGrant: (input: PublishingGrantInput) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const ambient = useSettingsAmbient();
  const current = useSettingsLiveness(owner.isCurrent);
  const [target, setTarget] = useState(pairing?.bot ?? '');
  const [kind, setKind] = useState<Destination['kind']>('global');
  const [address, setAddress] = useState('');
  const [threads, setThreads] = useState(false);
  const [replies, setReplies] = useState(false);
  const [expires, setExpires] = useState(() => localTime(ambient.now() + 7 * day));
  const [role, setRole] = useState<'owner' | 'member'>();
  const [review, setReview] = useState<GrantReview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const header = useRef<HTMLHeadingElement>(null);
  const controller = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => controller.current?.abort(), []);
  useLayoutEffect(() => {
    header.current?.focus();
  }, [review]);
  const destinations = [
    { value: 'global', label: m.publishing_global() },
    { value: 'realm', label: m.publishing_realm() },
    { value: 'thread', label: m.publishing_thread() },
  ];
  const roles = [
    { value: 'owner', label: m.access_org_owners() },
    { value: 'member', label: m.access_org_members() },
  ];
  const actions: PublishingGrantInput['actions'] = [];
  if (kind !== 'thread' && threads) actions.push('thread:create');
  if (kind === 'thread' || replies) actions.push('post:create');
  const expiry = new Date(expires).getTime();
  const valid = () => actions.length && expiry > ambient.now() && expiry <= ambient.now() + 366 * day;

  async function inspect(event: FormEvent) {
    event.preventDefault();
    const token = owner.credential();
    if (!token || !current() || controller.current || locked || !owner.subject) return;
    if (!valid()) return setError(m.publishing_limit());
    const recipient = publishingRecipient(target, window.location.origin);
    if (!recipient) return setError(m.access_lookup_failed());
    let destination: Destination = { kind: 'global' };
    if (kind !== 'global') {
      const destinationKey = destinationId(address, kind, window.location.origin);
      if (!destinationKey) return setError(m.publishing_place_error());
      destination = { kind, id: destinationKey };
    }
    setBusy(true);
    setError('');
    const active = new AbortController();
    controller.current = active;
    const result = await requestPublishing(
      owner.subject,
      token,
      { op: 'review', target: recipient, destination },
      active.signal,
    );
    if (!current() || active.signal.aborted) return;
    controller.current = null;
    setBusy(false);
    if (result.state === 'destination') return setError(m.publishing_place_error());
    if (result.state === 'unavailable') return setError(m.access_unavailable());
    if (
      pairing &&
      (result.state !== 'review' ||
        result.review.account.id !== pairing.bot ||
        !result.review.account.automated ||
        !result.review.operator)
    )
      return setError(m.publishing_bot_error());
    if (result.state !== 'review') return setError(m.access_lookup_failed());
    setRole(undefined);
    setReview(result.review);
  }

  if (review) {
    const account = review.account;
    const scope = {
      placeId: review.place.placeId,
      ...(review.place.threadId ? { threadId: review.place.threadId } : {}),
      actions,
      expiresAt: new Date(expiry).toISOString(),
    };
    return (
      <div className="space-y-4">
        <h3 tabIndex={-1} ref={header} className="scroll-mt-24 text-lg font-semibold">
          {m.publishing_review()}
        </h3>
        <RecipientReview review={review} />
        {account.kind === 'organization' && (
          <Field>
            <FieldLabel htmlFor={id + '-role'}>{m.access_group_membership()}</FieldLabel>
            <Select
              items={roles}
              disabled={locked}
              value={role ?? null}
              onValueChange={(value) => {
                if (value === 'member' || value === 'owner') setRole(value);
              }}
            >
              <SelectTrigger id={id + '-role'} className="w-full">
                <SelectValue placeholder={m.access_choose()} />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {roles.map((row) => (
                    <SelectItem key={row.value} value={row.value}>
                      {row.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <p className="text-sm">{m.publishing_membership()}</p>
          </Field>
        )}
        <GrantScope place={review.place} grant={scope} />
        {account.automated && (
          <p className="text-sm font-medium">
            {pairing ? m.publishing_pairing() : m.publishing_direct()} {m.publishing_automation()}
          </p>
        )}
        <p className="text-sm text-muted-foreground">{m.publishing_authority()}</p>
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            disabled={locked}
            onClick={() => {
              setReview(null);
              setError('');
            }}
          >
            {m.access_review_edit()}
          </Button>
          <Button
            type="button"
            className="ui-control"
            disabled={locked || (account.kind === 'organization' && !role)}
            onClick={() => {
              if (!current() || locked) return;
              if (!valid()) return setError(m.publishing_limit());
              if (account.kind === 'organization' && !role) return;
              onGrant({
                ...scope,
                recipient:
                  account.kind === 'organization'
                    ? { kind: 'organization', id: account.id, role: role! }
                    : { kind: 'account', id: account.id },
                ...(review.operator ? { expectedOperatorId: review.operator.id } : {}),
                ...(pairing ? { pairing: pairing.pairing } : {}),
              });
            }}
          >
            {m.publishing_confirm()}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form className="space-y-4" onSubmit={inspect}>
      <h3 tabIndex={-1} ref={header} className="scroll-mt-24 text-lg font-semibold">
        {pairing ? m.publishing_bot() : m.publishing_give()}
      </h3>
      {pairing && <p className="text-sm">{m.publishing_bot_check()}</p>}
      <fieldset disabled={busy || locked} className="grid min-w-0 gap-4">
        {pairing ? (
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            {m.publishing_bot_account()}
            <ResourceIdentifier value={pairing.bot} label={m.publishing_bot_account()} />
          </p>
        ) : (
          <Field>
            <FieldLabel htmlFor={id + '-target'}>{m.publishing_recipient()}</FieldLabel>
            <Input
              id={id + '-target'}
              autoComplete="off"
              maxLength={2048}
              required
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            />
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor={id + '-place'}>{m.composition_destination_heading()}</FieldLabel>
          <Select
            items={destinations}
            value={kind}
            disabled={busy || locked}
            onValueChange={(next) => {
              if (next !== 'global' && next !== 'thread' && next !== 'realm') return;
              setKind(next);
              setAddress('');
              setError('');
            }}
          >
            <SelectTrigger id={id + '-place'} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {destinations.map((row) => (
                  <SelectItem key={row.value} value={row.value}>
                    {row.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {kind !== 'global' && (
          <Field>
            <FieldLabel htmlFor={id + '-address'}>
              {kind === 'thread' ? m.publishing_thread_input() : m.publishing_realm_input()}
            </FieldLabel>
            <Input
              id={id + '-address'}
              required
              autoComplete="off"
              value={address}
              maxLength={2048}
              onChange={(event) => setAddress(event.target.value)}
            />
          </Field>
        )}
        <fieldset className="flex min-w-0 flex-wrap gap-x-5">
          <legend className="text-sm font-medium">{m.access_grant_actions()}</legend>
          {kind !== 'thread' && (
            <Field orientation="horizontal" className="w-auto">
              <Checkbox
                id={id + '-start'}
                checked={threads}
                disabled={busy}
                onCheckedChange={(value) => setThreads(!!value)}
              />
              <FieldLabel className="min-h-11 items-center" htmlFor={id + '-start'}>
                {m.publishing_start()}
              </FieldLabel>
            </Field>
          )}
          <Field orientation="horizontal" className="w-auto">
            <Checkbox
              id={id + '-reply'}
              checked={kind === 'thread' || replies}
              disabled={busy || kind === 'thread'}
              onCheckedChange={(value) => setReplies(!!value)}
            />
            <FieldLabel className="min-h-11 items-center" htmlFor={id + '-reply'}>
              {m.publishing_reply()}
            </FieldLabel>
          </Field>
        </fieldset>
        <Field>
          <FieldLabel htmlFor={id + '-expiry'}>{m.publishing_expiry()}</FieldLabel>
          <Input
            id={id + '-expiry'}
            required
            type="datetime-local"
            value={expires}
            min={localTime(ambient.now())}
            max={localTime(ambient.now() + 366 * day)}
            onChange={(event) => setExpires(event.target.value)}
          />
        </Field>
      </fieldset>
      {busy && <p role="status">{m.access_loading()}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button className="ui-control" type="button" variant="outline" onClick={onCancel}>
          {m.action_cancel()}
        </Button>
        <Button className="ui-control" type="submit" disabled={busy || locked}>
          {m.publishing_review()}
        </Button>
      </div>
    </form>
  );
}
