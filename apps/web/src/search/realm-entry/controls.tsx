import { FollowAction } from '../../library/follow-action';
import type { RecordAudience } from '../../library/record-audience';
import { realmRulesAnchor } from '../../community/realm-destination';
import { discoveryRealmHref } from '../discovery-public-links';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import type { RealmEntryRow } from './contract';
import type { RealmEntryCommands } from './commands';

const control = 'ui-touch-target relative z-10 h-auto min-h-8 max-w-full whitespace-normal';
export function RealmEntryControls({
  id,
  title,
  row,
  locale,
  returnTo,
  commands,
  signedOut = false,
}: {
  id: string;
  title?: string;
  row: RealmEntryRow | undefined;
  locale: string;
  returnTo: string;
  commands?: RealmEntryCommands | undefined;
  signedOut?: boolean;
}) {
  const options = { locale: locales.find((value) => value === locale) ?? 'en' };
  const origin = useRef({ active: true, row, commands, locale, generation: 0 });
  if (origin.current.row !== row || origin.current.commands !== commands || origin.current.locale !== locale) {
    origin.current.active = false;
    origin.current = { active: true, row, commands, locale, generation: origin.current.generation + 1 };
  }
  const owner = origin.current;
  useEffect(() => {
    owner.active = true;
    return () => {
      owner.active = false;
    };
  }, [owner]);
  const [result, setResult] = useState<{
    owner: typeof owner;
    audience: RecordAudience;
    state: 'pending' | 'failed' | 'uncertain' | 'successful';
  } | null>(null);
  const state = result?.owner === owner ? result.state : null;
  const follow = row?.follow;
  const ready = follow?.state === 'current' && follow.action === 'allowed' && commands?.current();
  const signIn =
    signedOut || follow?.state === 'sign-in' || (follow?.state === 'current' && follow.action === 'sign-in');
  const followLabel =
    follow?.state === 'current' && follow.following
      ? m.library_follow_unfollow({}, options)
      : m.library_follow({}, options);
  async function change(audience: RecordAudience) {
    if (!ready || !commands?.current() || follow?.state !== 'current' || (state && state !== 'failed') || !owner.active)
      return;
    setResult({ owner, audience, state: 'pending' });
    const reply = await commands.execute({
      targetId: id,
      following: !follow.following,
      ...(!follow.following ? { audience } : {}),
      idempotencyKey: crypto.randomUUID(),
    });
    if (!owner.active || !commands.current()) return;
    setResult({
      owner,
      audience,
      state: !reply ? 'failed' : reply.ok ? 'successful' : reply.reason === 'unavailable' ? 'uncertain' : 'failed',
    });
  }
  if (!row && !signIn) return null;
  const destination = row?.destination;
  const href =
    destination?.kind === 'realm' ? discoveryRealmHref(destination.realmId, destination.address, locale) : undefined;
  return (
    <div className="flex flex-wrap items-center gap-2" data-search-realm-actions={id}>
      {signIn ? (
        <a
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), control)}
          href={`/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`}
        >
          {m.search_realm_sign_in({}, options)}
        </a>
      ) : follow?.state === 'current' ? (
        <FollowAction
          key={owner.generation}
          targetId={id}
          isCurrent={() => owner.active && !!commands?.current()}
          locale={options.locale}
          panelTarget={title}
          label={state === 'pending' ? m.search_realm_pending({}, options) : followLabel}
          creating={!follow.following}
          following={follow.following}
          captured={state && state !== 'failed' ? result?.audience : undefined}
          pending={state === 'pending'}
          disabled={!ready || state === 'pending' || state === 'uncertain' || state === 'successful'}
          submit={change}
        />
      ) : null}
      {!signIn &&
      (!follow || follow.state === 'unavailable' || (follow.state === 'current' && follow.action !== 'allowed')) ? (
        <span role="status" className="text-sm text-muted-foreground">
          {follow?.state === 'current' && follow.action === 'disabled'
            ? m.search_realm_follow_disabled({}, options)
            : m.search_realm_follow_unavailable({}, options)}
        </span>
      ) : null}
      {href && row?.entry === 'allowed' ? (
        <a
          className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), control)}
          href={`${href}?view=about#${realmRulesAnchor}`}
          onClick={(event) => {
            if (commands && !commands.current()) event.preventDefault();
          }}
        >
          {m.search_realm_enter_realm({}, options)}
        </a>
      ) : row?.entry === 'disabled' ? (
        <span className="text-sm text-muted-foreground">{m.search_realm_entry_disabled({}, options)}</span>
      ) : null}
      {state === 'failed' || state === 'uncertain' ? (
        <span role="alert">
          {state === 'uncertain' ? m.discovery_personal_uncertain({}, options) : m.search_realm_failed({}, options)}
        </span>
      ) : null}
      {state === 'successful' ? <span role="status">{m.discovery_personal_successful({}, options)}</span> : null}
    </div>
  );
}
