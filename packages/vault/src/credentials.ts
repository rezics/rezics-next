import type { Content, Edit, Entry, PasswordPage, View } from './client';

export function credentialOrigin(value?: string) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || value.includes('\\')) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.origin;
  } catch {
    // A free-form host or path is not a verified HTTPS origin.
  }
}

export const passwordItem = (value: Content) => value.kind === 'password' && !!value.account;

// A single create form is one atomic action. Each method has its own parents,
// grant and disclosure boundary. Keep paths, notes and files on the account.
export function splitLogin(edit: Edit): Edit[] {
  if (!edit.deleted && edit.value.account && (edit.value.kind === 'password' || edit.value.kind === 'totp')) {
    // The same disclosure boundary applies when editing an existing method
    // or linking a formerly standalone credential from its editor.
    const url = credentialOrigin(edit.value.url?.trim());
    if (edit.value.url?.trim() && !url) throw Error('Enter an HTTPS address or leave the website blank.');
    return [{ ...edit, value: { ...edit.value, url } }];
  }
  if (edit.value.kind !== 'login' || edit.deleted) return [edit];
  const { secret, otp, otpSecret, localOtp, ...account } = edit.value;
  if (edit.parents.length && (secret || otp || otpSecret || localOtp))
    throw Error('Add a sign-in method to this login separately.');
  if (!otp && (otpSecret || localOtp)) throw Error('Review the authenticator settings.');
  const result: Edit[] = [{ ...edit, value: account }];
  const common = {
    title: account.title,
    username: account.username,
    url: credentialOrigin(account.url),
    account: edit.item,
  };
  if (secret) result.push({ item: crypto.randomUUID(), parents: [], value: { ...common, kind: 'password', secret } });
  if (otp)
    result.push({
      item: crypto.randomUUID(),
      parents: [],
      value: { ...common, kind: 'totp', otp, secret: otpSecret, localOtp },
    });
  return result;
}

export const available = (row: Entry) => !row.deleted && !row.invalid && !row.destroyed && !row.redacted;

export function accountRoot(view: View, row: Entry) {
  if (!row.value.account) return;
  const parents = view.heads.filter((e) => e.item === row.value.account);
  const parent = parents[0];
  if (parents.length === 1 && parent && available(parent) && parent.value.kind === 'login') return parent;
}

export function credentialsFor(view: View, item: string) {
  return view.heads.filter((e) => available(e) && e.value.account === item);
}

export function matchesAccount(method: Content, root: Content) {
  return method.username === root.username && credentialOrigin(method.url) === credentialOrigin(root.url);
}

// Only a local association is created. A credential never inherits the
// account's readers or an updated website from an unrelated writer.
export function validateLinks(view: View, edits: Edit[]) {
  const groups = new Map<string, Entry[]>();
  for (const row of view.heads) {
    const group = groups.get(row.item) ?? [];
    group.push(row);
    groups.set(row.item, group);
  }
  const changed = new Map<string, Edit[]>();
  for (const edit of edits) {
    const group = changed.get(edit.item) ?? [];
    group.push(edit);
    changed.set(edit.item, group);
  }
  for (const edit of edits) {
    const { account } = edit.value;
    if (edit.deleted || !account) continue;
    if (account === edit.item || account === view.directory.id) throw Error('Invalid login reference.');
    const existing = groups.get(edit.item);
    if (existing?.every((e) => e.value.account === account)) continue;
    const roots = changed.get(account) ?? groups.get(account);
    if (
      roots?.length !== 1 ||
      roots[0]!.deleted ||
      roots[0]!.value.kind !== 'login' ||
      ('id' in roots[0]! && !available(roots[0]! as Entry))
    )
      throw Error('Choose an available login in this vault.');
    if (passwordItem(edit.value) && !matchesAccount(edit.value, roots[0]!.value))
      throw Error('The password must match the username and website of the selected login.');
  }
}

export function sameAccount(a: Content, b: Content) {
  const site = credentialOrigin(a.url);
  return (
    a.kind === b.kind &&
    a.account === b.account &&
    a.username === b.username &&
    (site ? site === credentialOrigin(b.url) : a.url === b.url)
  );
}

// A version is an opaque signed identifier. No digest of a guessable password
// leaves the encrypted content, even in a local search index.
export function credentialVersion(id: string, value: Content, prior?: Entry) {
  if (!value.secret && !value.otpSecret && !value.localOtp && value.kind !== 'passkey') return;
  if (
    prior?.credentialVersion &&
    available(prior) &&
    sameAccount(prior.value, value) &&
    value.kind !== 'passkey' &&
    prior.value.secret === value.secret &&
    prior.value.otpSecret === value.otpSecret &&
    prior.value.localOtp?.id === value.localOtp?.id &&
    JSON.stringify(prior.value.otp) === JSON.stringify(value.otp)
  )
    return prior.credentialVersion;
  return id;
}

function password(row: Entry | undefined): row is Entry {
  return (
    !!row &&
    available(row) &&
    row.value.kind === 'password' &&
    !!(row.hasSecret ?? row.value.secret) &&
    row.parents.length <= 1
  );
}

// Called while projecting verified summaries. A missing, erased, conflicting
// or differently scoped parent stops the chain, including after a rescan.
export function indexVersion(row: Entry, parent?: Entry): Entry {
  if (!password(row)) return row;
  const start = { ...row, versionStart: row.id };
  if (
    !password(parent) ||
    parent.item !== row.item ||
    !sameAccount(row.value, parent.value) ||
    row.moment?.actor !== parent.moment?.actor
  )
    return start;
  const earlier = parent.versionStart ?? parent.id;
  return row.credentialVersion && row.credentialVersion === parent.credentialVersion
    ? { ...start, versionStart: earlier, previousVersion: parent.previousVersion }
    : { ...start, previousVersion: earlier };
}

type Describe = (revision: string) => Promise<Entry | undefined>;
const changed = () => Error('This password changed. Review its history again.');

async function* passwords(view: View, current: string, describe: Describe) {
  const head = view.heads.find((entry) => entry.id === current);
  if (!password(head) || view.heads.some((e) => e.item === head.item && e.id !== head.id)) throw changed();
  const seen = new Set([head.id, head.versionStart ?? head.id]);
  let next = head.previousVersion;
  let distance = 0;
  while (next && !seen.has(next)) {
    seen.add(next);
    const previous = await describe(next);
    if (
      !password(previous) ||
      previous.item !== head.item ||
      !sameAccount(previous.value, head.value) ||
      previous.moment?.actor !== head.moment?.actor ||
      !previous.moment
    )
      break;
    yield { revision: previous.id, recorded: previous.moment.recorded, distance: ++distance };
    next = previous.previousVersion;
  }
}

export async function passwordPage(view: View, current: string, describe: Describe, cursor?: PasswordPage['next']) {
  const page: PasswordPage = { versions: [] };
  let found = !cursor;
  for await (const candidate of passwords(view, current, describe)) {
    if (!found) found = candidate.revision === cursor!.revision && candidate.distance === cursor!.distance;
    if (!found) continue;
    if (page.versions.length === 25) {
      page.next = { revision: candidate.revision, distance: candidate.distance };
      break;
    }
    page.versions.push(candidate);
  }
  if (!found) throw changed();
  return page;
}

export async function priorPassword(view: View, current: string, source: string, describe: Describe) {
  for await (const candidate of passwords(view, current, describe)) {
    if (candidate.revision === source) return (await describe(source))!;
  }
  throw changed();
}
