import type { Client, Content, Edit, Entry, State, View } from '@rezics/vault';
import { checkOrigin, eligiblePasskeySite, registerPasskey, type PasskeyRequest } from '@rezics/vault/passkey';
import { group, itemAudience, writable } from './model';
import { blocked } from './site-exceptions';
import { logins, matchesLogin, type Login } from './site-logins';
import { origin } from './site-origin';

export type CredentialRequest =
  | PasskeyRequest
  | { kind: 'password'; origin: string; allowed?: string[] }
  | { kind: 'save'; origin: string; username: string; password: string };

export function requestUser(request: CredentialRequest) {
  if (request.kind === 'save') return request.username;
  if (request.kind === 'create') return request.user?.name;
}

export function verificationOptions(state: State, browserCheck: boolean) {
  return {
    system: state.deviceLock || (browserCheck && state.managed),
    password: state.managed ? !!state.archivePassword : state.passwordProtected,
  };
}

export type Choice = {
  key: string;
  vault: string;
  vaultName: string;
  title: string;
  username: string;
  revision?: string;
  item?: string;
  creating?: boolean;
  shared?: number;
  site?: string;
  update?: Login;
};

function readable(view: View, profile: string, row: Entry) {
  return (
    !row.invalid &&
    !row.redacted &&
    !row.deleted &&
    !row.destroyed &&
    view.directory.members.some((m) => m.id === profile && (!m.item || m.item === row.item))
  );
}

const expired = () => Error('This request changed. Return to the website and try again.');

function matchesExclusion(state: State, request: PasskeyRequest) {
  return (
    request.ids.length > 0 &&
    state.vaults.some((v) =>
      v.heads.some(
        (row) =>
          !row.deleted && row.credential?.rpId === request.rpId && request.ids.includes(row.credential.credentialId),
      ),
    )
  );
}

export function excluded(state: State, request: CredentialRequest) {
  return request.kind === 'create' && eligiblePasskeySite(request) && matchesExclusion(state, request);
}

export function choices(state: State, request: CredentialRequest): Choice[] {
  const { profileId: profile } = state;
  if (
    !profile ||
    state.locked ||
    state.delegation ||
    state.status === 'account-paused' ||
    blocked(state, request.origin)
  )
    return [];
  if (request.kind === 'create' || request.kind === 'get') {
    if (!eligiblePasskeySite(request) || (request.kind === 'create' && matchesExclusion(state, request))) return [];
  } else checkOrigin(request.origin);
  if (request.kind === 'password') {
    return logins(state, request.origin)
      .filter((l) => !request.allowed?.length || request.allowed.includes(l.username))
      .map((l) => ({
        key: l.id,
        vault: l.vaultId,
        vaultName: l.vault,
        item: l.item,
        title: l.title,
        username: l.username,
        revision: l.revision,
        shared: l.audience.readers,
      }));
  }
  const results: Choice[] = [];
  const updates = new Map<string, Login[]>();
  if (request.kind === 'save') {
    // Reuse the fill matcher. A website password save may replace only an
    // explicitly chosen, private credential for this exact account and origin.
    for (const login of logins(state, request.origin)) {
      if (login.username !== request.username || login.readOnly || login.audience.readers || login.audience.standby)
        continue;
      const list = updates.get(login.vaultId) ?? [];
      list.push(login);
      updates.set(login.vaultId, list);
    }
  }
  for (const view of state.vaults) {
    const d = view.directory;
    const create = request.kind !== 'get';
    if (
      create &&
      (d.owner !== profile ||
        !writable(view, profile) ||
        [...d.members, ...(d.standby ?? [])].some((m) => m.id !== profile && m.item === null))
    )
      continue;
    const replacing = new Set<string>();
    for (const login of updates.get(d.id) ?? []) {
      if (login.account) replacing.add(login.account);
      results.push({
        key: login.id,
        vault: login.vaultId,
        vaultName: login.vault,
        title: login.title,
        username: login.username,
        item: login.item,
        revision: login.revision,
        update: login,
      });
    }
    function option(title: string, username: string, row?: Entry) {
      const audience = row && itemAudience(view, profile!, row.item);
      results.push({
        key: JSON.stringify([profile, d.id, d.epoch, view.name, row?.item, row?.id, audience?.key]),
        vault: d.id,
        vaultName: view.name,
        title,
        username,
        site: origin(row?.value.url),
        item: row?.item,
        revision: row?.id,
        creating: !row,
        shared: audience?.readers,
      });
    }
    const name = requestUser(request);
    for (const rows of group(view.heads).values()) {
      const row = rows[0];
      if (!row || rows.length !== 1 || !readable(view, profile, row)) continue;
      const { kind, title, username, url } = row.value;
      if (request.kind === 'get') {
        if (
          kind !== 'passkey' ||
          row.credential?.rpId !== request.rpId ||
          !username ||
          (request.ids.length && !request.ids.includes(row.credential.credentialId))
        )
          continue;
        option(title, username, row);
      } else if (name && kind === 'login' && username === name && !replacing.has(row.item)) {
        const site = origin(url);
        if (!site || blocked(state, site)) continue;
        if (site !== request.origin) {
          if (request.kind !== 'create') continue;
          // A website can register a passkey at accounts.example.com for
          // the same relying party as mail.example.com. Never broaden a password.
          try {
            checkOrigin(site, request.rpId);
          } catch {
            continue;
          }
        }
        option(title, name, row);
      }
    }
    if (name) option('New login', name);
  }
  return results.sort((a, b) => Number(!!a.creating) - Number(!!b.creating));
}

// Recheck the actual stored head, not a cached picker record, after every
// asynchronous boundary that can race lock, cancellation or synchronization.
export async function approve(client: Client, request: CredentialRequest, selected: Choice, active: () => boolean) {
  async function current() {
    if (!active() || !(await client.siteAllowed(request.origin)) || !active()) throw expired();
    const choice = choices(client.snapshot(), request).find((c) => c.key === selected.key);
    if (!choice) throw expired();
    return choice;
  }
  const choice = await current();
  if (request.kind === 'get') {
    const response = await client.signPasskey(choice.vault, choice.revision!, request);
    await current();
    return response;
  }
  if (request.kind === 'password') {
    const [entry] = await client.entries(choice.vault, [choice.revision!]);
    if (
      !entry ||
      entry.id !== choice.revision ||
      entry.item !== choice.item ||
      entry.deleted ||
      entry.invalid ||
      entry.redacted ||
      entry.destroyed
    )
      throw expired();
    await current();
    const match = logins(client.snapshot(), request.origin).find((l) => l.id === choice.key);
    if (!match || !matchesLogin(entry, match, request.origin)) throw expired();
    return { username: match.username, password: entry.value.secret };
  }
  const user = requestUser(request);
  if (!user?.trim()) throw expired();
  const base = { username: user, url: request.origin, title: new URL(request.origin).host };
  const account = choice.item ?? crypto.randomUUID();
  const edits: Edit[] = [];
  if (!choice.item) edits.push({ item: account, parents: [], value: { ...base, kind: 'login' } });
  let response: object;
  if (request.kind === 'save') {
    if (!request.password) throw expired();
    if (choice.update) {
      const login = choice.update;
      const [entry] = await client.entries(login.vaultId, [login.revision]);
      if (!matchesLogin(entry, login, request.origin)) throw expired();
      await current();
      if (entry.value.secret === request.password) return { saved: true };
      edits.push({
        item: entry.item,
        parents: [entry.id],
        value: { ...entry.value, secret: request.password },
      });
    } else {
      edits.push({
        item: crypto.randomUUID(),
        parents: [],
        value: { ...base, kind: 'password', secret: request.password, account },
      });
    }
    response = { saved: true };
  } else {
    const registration = await registerPasskey(request);
    const credential: Content = { ...base, kind: 'passkey', account, passkey: registration.key };
    edits.push({ item: crypto.randomUUID(), parents: [], value: credential });
    response = registration.response;
  }
  await current();
  await client.save(choice.vault, edits);
  if (!active()) throw expired();
  if (client.snapshot().signedIn) {
    // A failed or slow network leaves the same durable local queue for the app.
    await Promise.race([client.sync().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 2500))]);
  }
  if (!active() || !(await client.siteAllowed(request.origin)) || !active()) throw expired();
  const saved = client.snapshot().vaults.find((v) => v.directory.id === choice.vault);
  if (
    !saved ||
    !edits.every((edit) => {
      const rows = saved.heads.filter((e) => e.item === edit.item);
      const e = rows[0];
      return (
        rows.length === 1 &&
        e &&
        e.parents.length === edit.parents.length &&
        e.parents.every((id, i) => id === edit.parents[i]) &&
        readable(saved, client.snapshot().profileId!, e) &&
        e.value.kind === edit.value.kind &&
        e.value.account === edit.value.account &&
        (e.value.kind !== 'passkey' || e.credential?.credentialId === edit.value.passkey?.credentialId)
      );
    })
  )
    throw expired();
  return response;
}
