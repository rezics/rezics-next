import { Check, ChevronRight, TriangleAlert, LockKeyhole } from 'lucide-react';
import { useId } from 'react';
import { isDeveloperClientId } from '@rezics/auth-contract';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Item } from '@rezics/ui/shadcn/item';
import { m } from './paraglide/messages.js';
import { permissionDescription } from './permission-description';
import { ClientIdentifier } from './permission-identity';
import { ConnectedPermissions } from './connected-permissions';
import { PermissionLimits } from './permission-view';
import { sharingMessages } from './sharing-messages';
import type { GrantedConsent } from './security-inventory';

// Locally generated marks distinguish registrations without loading third-party images.
const inks = [
  ['#23416f', '#9ecfff'],
  ['#853554', '#fecaca'],
  ['#ad4521', '#ffce96'],
  ['#6232a2', '#debfff'],
  ['#9b3a1c', '#ffe18f'],
  ['#08635f', '#b2f6c7'],
  ['#3445b4', '#9fe9ff'],
  ['#0d6381', '#b1f0f8'],
] as const;

export function AppMark({ id }: { id: string }) {
  let seed = 0;
  for (let i = 0; i < id.length; i++) seed = (Math.imul(seed, 31) + id.charCodeAt(i)) >>> 0;
  const [ink, tint] = inks[(seed >>> 4) % inks.length]!;
  const motif = (seed >>> 8) % 6;
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="size-11 shrink-0 rounded-xl" fill={tint}>
      <rect width="48" height="48" fill={ink} />
      <g transform={`rotate(${((seed >>> 16) % 4) * 90} 24 24)`}>
        {motif === 0 ? (
          <>
            <path d="M9 24a15 15 0 0130 0z" />
            <path fill="white" d="M9 27h30L24 40z" />
          </>
        ) : motif === 1 ? (
          <>
            <path d="m8 29 16-9 16 9-16 10z" />
            <path fill="white" d="m8 18 16-9 16 9-16 10z" />
          </>
        ) : motif === 2 ? (
          <>
            <circle cx="19" cy="19" r="11" />
            <circle cx="29" cy="29" r="11" fill="none" stroke="white" strokeWidth="5" />
          </>
        ) : motif === 4 ? (
          <>
            <path d="M8 9q16 0 16 16v14Q8 39 8 23z" />
            <path fill="white" d="M40 9q-16 0-16 16v14q16 0 16-16z" />
          </>
        ) : motif === 5 ? (
          <>
            <path d="M8 34 22 9l14 25z" />
            <path d="M17 37 30 15l11 22Z" fill="white" />
          </>
        ) : (
          <>
            <path d="M10 25Q10 10 25 10v15H10zm13 13V23h15Q38 38 23 38" />
            <path fill="white" d="M10 23Q10 38 25 38V23zm13 2V10q15 0 15 15z" />
          </>
        )}
      </g>
    </svg>
  );
}

function AccessSummary({ row }: { row: GrantedConsent }) {
  if (row.pending_reduction) return m.auth_inventory_consent_pending();
  if (row.status === 'unavailable') return m.auth_inventory_consent_unavailable();
  if (row.status === 'inactive') return m.auth_inventory_consent_inactive();
  let first: string | undefined;
  let capability: string | undefined;
  let known = 0;
  let unknown = 0;
  for (const scope of row.granted) {
    const description = permissionDescription(scope);
    if (description.unknown) unknown++;
    else {
      first ??= description.label;
      if (scope !== 'openid' && scope !== 'offline_access') capability ??= description.label;
      known++;
    }
  }
  const signIn = isDeveloperClientId(row.client_id) && row.granted.length === 1 && row.granted[0] === 'openid';
  return (
    <>
      {signIn ? (
        m.auth_connected_sign_in()
      ) : known ? (
        <span>
          {capability ?? first}
          {known > 1 ? (
            <span className="ms-2 font-medium text-foreground">{m.auth_connected_more({ count: known - 1 })}</span>
          ) : null}
        </span>
      ) : null}
      {unknown ? (
        <span className="inline-flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-300">
          <TriangleAlert aria-hidden="true" size={15} className="shrink-0" />
          {unknown === 1 ? m.auth_permission_description_unknown() : m.auth_connected_unrecognized({ count: unknown })}
        </span>
      ) : null}
    </>
  );
}

export function ConnectedAppRow({
  row,
  name,
  peers,
  restricted,
  disconnected,
  onSelect,
}: {
  row: GrantedConsent;
  name: string;
  peers: string[];
  restricted: boolean;
  disconnected?: boolean;
  onSelect?: (row: GrantedConsent) => void;
}) {
  const description = useId();
  const title = row.display_name?.trim();
  const short = shortenIdentifier(row.client_id, peers);
  const label = m.auth_inventory_review_named({ name });
  const summary = (
    <>
      <AppMark id={row.client_id} />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex flex-wrap items-baseline gap-x-2 font-semibold text-base">
          {title ? <bdi>{title}</bdi> : null}
          {name !== title ? (
            <bdi
              dir="ltr"
              className={title ? 'font-mono text-sm font-normal text-muted-foreground' : 'font-mono text-[0.9375rem]'}
            >
              {short}
            </bdi>
          ) : null}
        </span>
        <span id={description} className="grid gap-0.5 text-sm text-muted-foreground">
          {disconnected ? (
            <span role="status" className="flex items-center gap-1 font-medium text-foreground">
              <Check size={16} aria-hidden="true" />
              {sharingMessages().disconnected}
            </span>
          ) : (
            <AccessSummary row={row} />
          )}
          {restricted ? (
            <span className="flex items-center gap-1.5">
              <LockKeyhole aria-hidden="true" size={14} />
              {m.auth_connected_cannot_change()}
            </span>
          ) : null}
        </span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-5 shrink-0 text-muted-foreground group-open/connection:rotate-90"
      />
    </>
  );
  const style =
    'flex w-full cursor-pointer items-center gap-3 rounded-lg py-4 text-start wrap-anywhere no-underline hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring sm:gap-4';
  return (
    <Item render={<li />} className="py-0">
      {onSelect ? (
        <button
          type="button"
          aria-label={label}
          aria-describedby={description}
          className={style}
          data-review-client={row.client_id}
          onClick={() => onSelect(row)}
        >
          {summary}
        </button>
      ) : (
        <details className="group/connection w-full min-w-0">
          <NativeDisclosureSummary
            data-read-client={row.client_id}
            aria-label={label}
            aria-describedby={description}
            className={style}
          >
            {summary}
          </NativeDisclosureSummary>
          <div className="grid gap-3 pb-5 wrap-anywhere">
            <p>
              <ClientIdentifier id={row.client_id} peers={peers} />
            </p>
            {row.granted.length ? (
              <>
                {isDeveloperClientId(row.client_id) ? <p>{sharingMessages().connection}</p> : null}
                <ConnectedPermissions granted scopes={row.granted} label={label} />
                <PermissionLimits />
              </>
            ) : null}
          </div>
        </details>
      )}
    </Item>
  );
}
