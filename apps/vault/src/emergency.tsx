import { RecipientPicker } from './recipient-picker';
import { Reference, choiceLabels, VaultOptions } from './references';
import { useState } from 'react';
import type { Emergency, EmergencyAction, EmergencyEvent, EmergencyTerms, Recipient, State } from '@rezics/vault';
import { FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { recovery as help } from './messages';
import { Takeover } from './takeover';
import { date, Failure, Field, Prompt, useClient, useTask, Value } from './ui';
import { access, emergency as words, security, text } from './messages';

type Props = { state: State; openVault: (id: string) => void };

function termsLabel(state: State, terms: EmergencyTerms) {
  const name =
    terms.vault &&
    choiceLabels(
      state.vaults,
      (v) => v.directory.id,
      (v) => v.name,
    ).get(terms.vault);
  return [words[terms.role], name || (terms.vault && text.vault), words.days(terms.delay)].filter(Boolean).join(' · ');
}

function Verify({ peer }: { peer: Recipient }) {
  return (
    <>
      <p>{words.compare}</p>
      <Value label={text.profile} value={peer.id} />
      <Value label={text.key} value={peer.publicKey} />
      <Value label={security.key} value={peer.signingKey} />
      <Label className="ui-touch-target">
        <Checkbox required />
        {access.verified}
      </Label>
    </>
  );
}

function Invitation({ state, close }: { state: State; close: () => void }) {
  const client = useClient();
  const owned = state.vaults.filter((v) => v.directory.owner === state.profileId);
  const [profile, setProfile] = useState('');
  const [role, setRole] = useState<EmergencyTerms['role']>('read');
  const [review, setReview] = useState<{ contact: Recipient; terms: EmergencyTerms }>();
  const { run, error, pending } = useTask();
  return (
    <Prompt title={words.invite} description={words.introduction} close={close}>
      <form
        key={review ? 'confirm' : 'choose'}
        className="grid gap-4"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          run(async () => {
            if (review) {
              await client.inviteEmergency(review.contact, review.terms);
              close();
              return;
            }
            const id = String(data.get('contact') ?? '')
              .trim()
              .toLowerCase();
            if (!id) throw Error(access.mismatch);
            if (state.profileId === id) throw Error(words.self);
            const contact = await client.person(id);
            if (contact.id !== id) throw Error(access.mismatch);
            setReview({
              contact,
              terms: {
                role,
                vault: role === 'read' ? String(data.get('vault')) : null,
                delay: Number(data.get('delay')),
              },
            });
          });
        }}
      >
        {review ? (
          <>
            <strong>{termsLabel(state, review.terms)}</strong>
            {review.terms.vault && <Value label={text.vault} value={review.terms.vault} />}
            <p>{words.caution[review.terms.role]}</p>
            <Verify peer={review.contact} />
          </>
        ) : (
          <>
            <RecipientPicker
              views={owned}
              label={words.recipient}
              name="contact"
              selection={profile}
              onSelect={setProfile}
              disabled={pending}
            />
            <Label className="grid gap-2">
              {words.role}
              <NativeSelect
                className="w-full"
                aria-label={words.role}
                value={role}
                onChange={(e) => setRole(e.target.value as EmergencyTerms['role'])}
              >
                <option value="read">{words.read}</option>
                {!state.managed && <option value="takeover">{words.takeover}</option>}
              </NativeSelect>
            </Label>
            <p>{words.caution[role]}</p>
            {role === 'read' && (
              <Label className="grid gap-2">
                {text.vault}
                <NativeSelect name="vault" aria-label={text.vault} className="w-full" required defaultValue="">
                  <option value="" disabled>
                    {words.select}
                  </option>
                  <VaultOptions views={owned} />
                </NativeSelect>
              </Label>
            )}
            <Label className="grid gap-2">
              {words.delay}
              <NativeSelect name="delay" aria-label={words.delay} className="w-full">
                {[7, 14, 30].map((days) => (
                  <option key={days} value={days}>
                    {words.days(days)}
                  </option>
                ))}
              </NativeSelect>
            </Label>
          </>
        )}
        <Failure message={error} />
        <Button type="submit" disabled={pending}>
          {review ? words.send : words.review}
        </Button>
      </form>
    </Prompt>
  );
}

function actions(row: Emergency, owner: boolean): EmergencyAction[] {
  if (owner) {
    if (row.status === 'accepted') return ['confirm', 'revoke'];
    if (row.status === 'requested') return ['deny', 'revoke'];
    return ['revoke'];
  }
  switch (row.status) {
    case 'invited':
      return ['accept', 'decline'];
    case 'accepted':
      return ['decline'];
    case 'confirmed':
      return ['request', 'decline'];
    case 'requested':
      return row.ready ? ['claim', 'cancel'] : ['cancel'];
    case 'granted':
      return [];
  }
}

function Arrangement({ row, state, openVault }: Props & { row: Emergency }) {
  const owner = state.profileId === row.owner;
  const client = useClient();
  const { run, error, pending } = useTask();
  const [action, setAction] = useState<EmergencyAction>();
  const label = (name: EmergencyAction) =>
    name === 'decline' && row.status !== 'invited' ? words.leave : words.action[name];
  const summary = termsLabel(state, row);
  const contactAccess = !owner && row.status === 'granted';
  return (
    <div className="grid min-w-0 gap-2 rounded-xl border p-4">
      <strong>{row.ready && !owner ? words.ready : words.status[row.status]}</strong>
      <p>{summary}</p>
      <p className="text-sm text-muted-foreground">
        {owner ? 'Contact' : 'Owner'}{' '}
        <Reference
          label={owner ? words.recipient : words.owner}
          value={row.peer.id}
          peers={state.emergency?.map((entry) => entry.peer.id)}
        />
      </p>
      {row.requested && (
        <p>
          {words.requested} · {date(row.requested)}
        </p>
      )}
      {row.deadline && (
        <p>
          {words.available} · {date(row.deadline)}
        </p>
      )}
      {row.status === 'granted' && <p>{words.caution[row.role]}</p>}
      {state.signedIn && (
        <div className="flex flex-wrap gap-2">
          {actions(row, owner).map((name, index) => (
            <Button
              key={name}
              disabled={owner && (name === 'confirm' || name === 'revoke') && !state.recovery?.canEnroll}
              variant={index || name === 'revoke' ? 'outline' : 'default'}
              onClick={() => setAction(name)}
            >
              {label(name)}
            </Button>
          ))}
          {contactAccess && row.role === 'takeover' && (
            <Takeover id={row.id} owner={row.owner} completed={row.completed} />
          )}
          {contactAccess && row.vault && state.vaults.some((v) => v.directory.id === row.vault) && (
            <Button onClick={() => openVault(row.vault!)}>{words.open}</Button>
          )}
        </div>
      )}
      {action && state.signedIn && (
        <Prompt title={label(action)} description={words.help[action]} close={() => setAction(undefined)}>
          <form
            autoComplete="off"
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              const password = new FormData(event.currentTarget).get('password');
              run(async () => {
                await client.emergency(row, action, password ? String(password) : undefined);
                setAction(undefined);
              });
            }}
          >
            <strong>{summary}</strong>
            {row.vault && <Value label={text.vault} value={row.vault} />}
            <p>{words.caution[row.role]}</p>
            {action === 'confirm' || action === 'accept' ? (
              <Verify peer={row.peer} />
            ) : (
              <Value label={owner ? words.recipient : words.owner} value={row.peer.id} />
            )}
            {action === 'confirm' &&
              (state.passwordProtected ? (
                <Field type="password" name="password" label={text.password} required />
              ) : (
                <p>
                  {state.managed && !state.deviceLock
                    ? 'Confirm with your current REZICS Account session.'
                    : text.verifyDevice}
                </p>
              ))}
            <Failure message={error} />
            <Button type="submit" variant={action === 'revoke' ? 'destructive' : 'default'} disabled={pending}>
              {label(action)}
            </Button>
          </form>
        </Prompt>
      )}
    </div>
  );
}

function Activity({ profile }: { profile: string }) {
  const client = useClient();
  const [events, setEvents] = useState<EmergencyEvent[]>();
  const [end, setEnd] = useState(false);
  const { pending, run, error } = useTask();
  return (
    <NativeDisclosure label={words.log}>
      <ol className="grid gap-3">
        {events?.map((event) => (
          <li key={event.seq}>
            <strong>
              #{event.seq} · {event.action} · {date(event.recorded)}
            </strong>
            <p>
              {event.vault ? words.read : words.takeover} · {words.days(event.delay)}
            </p>
            <p>
              {event.owner === profile ? 'Contact' : 'Owner'}{' '}
              <Reference
                label={event.owner === profile ? words.recipient : words.owner}
                value={event.owner === profile ? event.contact : event.owner}
                full
              />
            </p>
            <p>
              {words.invitation} <Reference label={words.invitation} value={event.emergency} full />
            </p>
            {event.vault && (
              <p>
                {text.vault} <Reference label={text.vault} value={event.vault} full />
              </p>
            )}
            {event.actor && (
              <p>
                {access.actor} <Reference label={access.actor} value={event.actor} full />
              </p>
            )}
            {event.device && (
              <p>
                {access.device} <Reference label={access.device} value={event.device} full />
              </p>
            )}
          </li>
        ))}
      </ol>
      {end && <p role="status">{access.end}</p>}
      <Failure message={error} />
      <Button
        className="mt-2"
        variant="outline"
        disabled={pending}
        onClick={() =>
          run(async () => {
            const previous = end ? [] : (events ?? []);
            const next = await client.emergencyAudit(previous.at(-1)?.seq);
            setEvents([...previous, ...next]);
            setEnd(next.length < 50);
          })
        }
      >
        {!events ? words.load : end ? access.reload : access.more}
      </Button>
    </NativeDisclosure>
  );
}

export function EmergencySection({ state, openVault }: Props) {
  const [invite, setInvite] = useState(false);
  const rows = state.emergency ?? [];
  return (
    <FormSection
      id="vault-emergency"
      tabIndex={-1}
      title={words.title}
      description={state.signedIn ? words.introduction : words.offline}
    >
      {state.signedIn && !rows.length && <p>{words.inactive}</p>}
      {(state.signedIn || rows.length > 0) && <p>{words.notice}</p>}
      {rows.map((row) => (
        <Arrangement key={row.id + '/' + row.version} state={state} row={row} openVault={openVault} />
      ))}
      {state.signedIn && (
        <>
          {state.recovery && !state.recovery.canEnroll && (
            <p className="text-sm text-muted-foreground">
              Manage emergency access from an approval device or verify your Vault recovery code in Trusted devices.
            </p>
          )}
          <Button
            className="justify-self-start"
            variant="outline"
            disabled={!state.recovery?.canEnroll}
            onClick={() => setInvite(true)}
          >
            {words.invite}
          </Button>
          <Activity profile={state.profileId!} />
          {invite && <Invitation state={state} close={() => setInvite(false)} />}
        </>
      )}
    </FormSection>
  );
}

export function EmergencyNotice({ state, settings }: { state: State; settings: () => void }) {
  const notices = (state.emergency ?? []).flatMap((row) => {
    if (row.owner === state.profileId) {
      if (row.status === 'requested')
        return [words.pending + ' · ' + words[row.role] + ' · ' + words.available + ' ' + date(row.deadline!)];
      if (row.completed) return [help.completed];
      if (row.status === 'granted') return [row.role === 'takeover' ? words.takeoverGranted : words.granted];
      if (row.status === 'accepted') return [words.accepted];
    } else {
      if (row.status === 'invited') return [words.invitation];
      if (row.status === 'granted' && row.role === 'takeover' && !row.completed) return [words.granted];
      if (row.ready) return [words.ready];
    }
    return [];
  });
  if (!notices.length) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/50 px-3 py-2 text-sm">
      <div role="alert" className="max-h-24 min-w-0 overflow-auto">
        {notices.map((message, i) => (
          <p key={i}>{message}</p>
        ))}
      </div>
      <Button
        variant="outline"
        className="ui-touch-target"
        onClick={() => {
          settings();
          requestAnimationFrame(() => {
            const section = document.getElementById('vault-emergency');
            section?.focus({ preventScroll: true });
            section?.scrollIntoView({ block: 'start' });
          });
        }}
      >
        {words.manage}
      </Button>
    </div>
  );
}
