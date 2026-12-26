import { useState } from 'react';
import { ChevronRight, Clock3, Fingerprint, KeyRound, Plus, ShieldCheck } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import type { Entry, View } from '@rezics/vault';
import { accountRoot, credentialOrigin, credentialsFor, matchesAccount, passwordItem } from '@rezics/vault/view';
import { defaultOtp } from './authenticator';
import type { Draft } from './editor';
import { ReadStatus, useEntries } from './entries';
import { ManagePassword, type PasswordAction } from './login-password';
import { access, items, kinds } from './messages';
import { itemAudience, writable, type Groups } from './model';
import { date, useClient, Value } from './ui';
import { searchPrefixes } from './references';

const methods = ['password', 'totp', 'recovery', 'api', 'ssh', 'certificate', 'key'] as const;
type Method = (typeof methods)[number];

function AddMethod({ root, edit }: { root: Entry; edit: (draft: Draft) => void }) {
  const [kind, set] = useState<Method>('password');
  const { title, username, url } = root.value;
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      <NativeSelect aria-label="Sign-in method" value={kind} onChange={(e) => set(e.target.value as Method)}>
        {methods.map((key) => (
          <option value={key} key={key}>
            {kinds[key]}
          </option>
        ))}
      </NativeSelect>
      <Button
        variant="outline"
        className="ui-control"
        onClick={() =>
          edit({
            item: crypto.randomUUID(),
            parents: [],
            value: {
              kind,
              account: root.item,
              title,
              username,
              url: credentialOrigin(url),
              otp: kind === 'totp' ? defaultOtp : undefined,
            },
          })
        }
      >
        <Plus />
        Add method
      </Button>
    </div>
  );
}

function PrimaryPassword({
  view,
  row,
  manage,
  follow,
}: {
  view: View;
  row: Entry;
  manage: (action: PasswordAction) => void;
  follow: (id: string) => void;
}) {
  const client = useClient();
  const { rows, failed, retry } = useEntries(view.directory.id, [row.id], view.heads);
  const entry = rows?.get(row.id);
  if (!entry?.value.secret || entry.deleted || entry.redacted || entry.item !== row.item)
    return <ReadStatus retry={failed || rows ? retry : undefined} />;
  const audience = itemAudience(view, client.snapshot().profileId!, row.item);
  return (
    <div className="grid min-w-0 gap-2">
      <div className="grid min-w-0 grid-cols-[1fr_auto] items-center gap-2">
        <Value secret label="Password" value={entry.value.secret} />
        <Button
          variant="ghost"
          size="icon"
          className="ui-touch-target"
          aria-label="Password details and history"
          title="Password details and history"
          onClick={() => follow(row.item)}
        >
          <ChevronRight />
        </Button>
      </div>
      {(audience.readers > 0 || audience.standby > 0) && (
        <span className="text-sm text-muted-foreground">
          {access.readers(audience.readers)} {audience.standby > 0 && access.standby(audience.standby)}
        </span>
      )}
      {writable(view, client.snapshot().profileId!, row.item) && (
        <ManagePassword view={view} row={entry} manage={manage} />
      )}
    </div>
  );
}

export function SignInMethods({
  view,
  root,
  groups,
  follow,
  edit,
  manage,
}: {
  view: View;
  root: Entry;
  groups: Groups;
  follow: (id: string) => void;
  edit: (draft: Draft) => void;
  manage: (action: PasswordAction) => void;
}) {
  const state = useClient().snapshot();
  const profile = state.profileId!;
  const allowed = !state.delegation && writable(view, profile);
  const children = [...new Map(credentialsFor(view, root.item).map((row) => [row.item, row])).values()];
  const passwords = children.filter((e) => passwordItem(e.value));
  const only = passwords.length === 1 ? passwords[0] : undefined;
  const primary =
    only && groups.get(only.item)?.length === 1 && only.hasSecret && matchesAccount(only.value, root.value)
      ? only
      : undefined;
  if (!children.length && !allowed) return null;
  const others = children.filter((row) => row !== primary);
  const hints = searchPrefixes(others.map((row) => row.item));
  return (
    <section className="grid min-w-0 gap-3">
      <h3 className="font-semibold">Sign-in methods</h3>

      {primary && <PrimaryPassword key={primary.id} view={view} row={primary} manage={manage} follow={follow} />}
      {others.length > 0 && (
        <ul className="divide-y border-y">
          {others.map((row) => {
            const { kind, title, username } = row.value;
            const Icon =
              kind === 'passkey'
                ? Fingerprint
                : kind === 'totp'
                  ? Clock3
                  : kind === 'password'
                    ? KeyRound
                    : ShieldCheck;
            const audience = itemAudience(view, profile, row.item);
            const conflict = groups.get(row.item)?.length !== 1;
            const duplicate = children.some((e) => e !== row && e.value.kind === kind);
            const mismatch = passwordItem(row.value) && !matchesAccount(row.value, root.value);
            return (
              <li key={row.item}>
                <Button
                  variant="ghost"
                  className="h-auto w-full justify-start gap-3 rounded-none px-1 py-3 text-left whitespace-normal"
                  onClick={() => follow(row.item)}
                >
                  <Icon className="text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <span className="block">
                      {kinds[kind]}
                      {title !== root.value.title && ' · ' + title}
                    </span>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {[
                        row.credential?.rpId,
                        username !== root.value.username && username,
                        conflict && items.conflicts,
                        mismatch && 'Check username and website',
                        !writable(view, profile, row.item) && 'Read-only',
                        access.readers(audience.readers),
                        audience.standby > 0 && access.standby(audience.standby),
                        duplicate && row.moment && date(row.moment.recorded),
                        duplicate && hints.get(row.item),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="text-muted-foreground" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {allowed && (
        <>
          <AddMethod root={root} edit={edit} />
          <p className="text-sm text-muted-foreground">To add a passkey, start on the website and choose Vault.</p>
        </>
      )}
    </section>
  );
}

export function LinkedAccount({ view, row, follow }: { view: View; row: Entry; follow: (id: string) => void }) {
  const account = accountRoot(view, row);
  if (!account)
    return (
      <p className="text-sm text-muted-foreground">The linked login is unavailable. This method has its own access.</p>
    );
  return (
    <Button
      variant="link"
      className="h-auto justify-self-start px-0 text-left whitespace-normal"
      onClick={() => follow(account.item)}
    >
      Login · <bdi className="wrap-anywhere">{account.value.title}</bdi>
      <ChevronRight />
    </Button>
  );
}
