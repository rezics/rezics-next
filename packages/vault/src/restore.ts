import {
  restoreFields,
  type Entry,
  type Moment,
  type RestoreEffect,
  type RestorePreview,
  type RestoreRequest,
  type View,
} from './client';
import { at } from './history';
import { credentialOrigin, priorPassword, sameAccount } from './credentials';
import { audience, checksum, reviewFields, type Review } from './protocol';
import { writable } from './sync';

import type { Write } from './operations';
type Skip = RestorePreview['skipped'][number]['reason'];
export type RestoreSource = {
  at: (id: string) => Promise<Entry[]>;
  moment: (id: string) => Promise<Moment>;
  describe: (id: string) => Promise<Entry | undefined>;
  entry: (id: string) => Promise<Entry | undefined>;
};

function groups(entries: Entry[]) {
  const result = new Map<string, Entry[]>();
  for (const e of entries) {
    const set = result.get(e.item) ?? [];
    set.push(e);
    result.set(e.item, set);
  }
  return result;
}

const stale = () => Error('The preview changed. Check the differences and readers again.');
const blocked = (e: Entry) => e.invalid || e.destroyed || e.redacted;
const passkey = (e: Entry) => e.value.kind === 'passkey';

// Only children retired in the same atomic move belong to this undo. An
// earlier tombstone might be an intentionally retired password or OTP seed.
export function relatedMethods(view: View, root: Entry) {
  if (root.value.kind !== 'login') return [];
  return view.heads.filter(
    (row) =>
      row.value.account === root.item &&
      row.deleted === root.deleted &&
      (!root.deleted || (!!root.moment?.id && root.moment.id === row.moment?.id)),
  );
}

// Matching scope and operational state are never independently replayed.
// File equality ignores the revision that refers to the same immutable bytes.
export function selectableFields(prior: Entry, current: Entry) {
  if (
    prior.item !== current.item ||
    prior.id === current.id ||
    prior.deleted ||
    current.deleted ||
    blocked(prior) ||
    blocked(current) ||
    passkey(prior) ||
    prior.value.organization ||
    prior.value.kind !== current.value.kind ||
    prior.value.account !== current.value.account
  )
    return [];
  const a = prior.value,
    b = current.value;
  return restoreFields.filter((field) =>
    field === 'file'
      ? (a.kind !== 'attachment' || !!a.file) &&
        (a.file?.version !== b.file?.version || a.file?.name !== b.file?.name || a.file?.type !== b.file?.type)
      : JSON.stringify(a[field]) !== JSON.stringify(b[field]),
  );
}

export function restorable(view: View, profile: string, item: string, target?: Entry[], current?: Entry[]) {
  if (target?.some(blocked) || current?.some(blocked) || target?.some(passkey) || current?.some(passkey)) return false;
  // Only a reader with complete history can distinguish a later creation from hidden history.
  return (
    !!target?.length ||
    view.directory.owner === profile ||
    view.directory.members.some((m) => m.id === profile && m.history && (m.item === null || m.item === item))
  );
}

function effects(
  view: View,
  actor: string,
  item: string,
  versions: RestoreEffect['versions'],
  action: RestoreEffect['action'],
): RestoreEffect {
  const exposed = (members: View['directory']['members']) =>
    action === 'trash'
      ? []
      : [...new Set(members.filter((m) => m.id !== actor && (!m.item || m.item === item)).map((m) => m.id))].sort();
  return {
    item,
    versions,
    action,
    readers: exposed(view.directory.members),
    standby: exposed(view.directory.standby ?? []),
  };
}

export function discloses(preview: RestorePreview) {
  return preview.changes.some((row) => row.readers.length > 0 || row.standby.length > 0);
}

// Work from authenticated summaries until the user has reviewed the exact
// recipients and changes. Only the final write needs to open secret values.
export async function prepareRestore(history: RestoreSource, view: View, profile: string, request: RestoreRequest) {
  const directory = view.directory;
  const current = groups(view.heads);
  const changes: RestoreEffect[] = [];
  const skipped: RestorePreview['skipped'] = [];
  const plan: Write[] = [];
  const selected = 'items' in request && request.items ? new Set(request.items) : undefined;

  function add(item: string, target: Entry[], mode: RestoreRequest['mode'], skip?: Skip) {
    if (selected && !selected.has(item)) return;
    const live = current.get(item) ?? [];
    const parents = live.map((e) => e.id).sort();
    const title = live[0]?.value.title ?? target[0]?.value.title ?? 'Unavailable item';
    if (mode === 'point' && target.length === parents.length && target.every((e) => parents.includes(e.id))) return;
    const retiringKey = mode === 'discard' && live.length === 1 && live[0]!.id === request.source;
    if (!retiringKey && (live.some(passkey) || target.some(passkey))) skip = 'passkey';
    else if (!writable(directory, profile, item)) skip = 'read-only';
    else if (mode === 'discard' ? live.some(blocked) : !restorable(view, profile, item, target, live))
      skip = 'unavailable';
    else if (mode === 'point' && !target.length && request.mode === 'point' && !request.removeLater) skip = 'later';
    if (skip) {
      skipped.push({ item, title, reason: skip });
      return;
    }
    if (target.length === 0) {
      if (!live.some((e) => !e.deleted)) return;
      plan.push({ item, parents, value: live[0]!.value, deleted: true });
    } else {
      for (const row of target) {
        const deleted = mode !== 'trash' && row.deleted;
        plan.push({
          item,
          parents,
          value: row.value,
          deleted,
          restoredFrom: row.id,
          restoredFields:
            request.mode === 'password' ? ['secret'] : request.mode === 'fields' ? [...request.fields] : undefined,
        });
      }
    }
    const action =
      mode === 'password' ? 'password' : mode !== 'trash' && target.every((e) => e.deleted) ? 'trash' : 'restore';
    // Show the identities that will actually be written. A full restore can
    // change the website or reinstate several branches. A partial restore
    // keeps the live account context. Never include secrets or URL paths.
    const partial = request.mode === 'fields' || request.mode === 'password';
    const versions = (partial || (action === 'trash' && live.length) ? live : target).map((row) => {
      const { title, kind, username, url } = row.value;
      return {
        title: request.mode === 'fields' && request.fields.includes('title') ? target[0]!.value.title : title,
        kind,
        username,
        url: credentialOrigin(url),
        deleted: action === 'trash' || (mode !== 'trash' && row.deleted),
      };
    });
    changes.push(effects(view, profile, item, versions, action));
  }

  if (request.mode === 'point') {
    const past = groups(await history.at(request.source));
    for (const item of new Set([...past.keys(), ...current.keys()])) add(item, past.get(item) ?? [], 'point');
  } else if (request.mode === 'undo') {
    const batch = await history.moment(request.source);
    for (const [item, edits] of groups(batch.entries)) {
      if (selected && !selected.has(item)) continue;
      const active = current.get(item) ?? [];
      const edit = edits[0]!;
      if (edits.length !== 1 || active.length > 1 || edit.parents.length > 1) {
        add(item, edits, 'undo', 'conflict');
      } else if (blocked(edit) || active[0]?.id !== edit.id) {
        add(item, edits, 'undo', blocked(edit) ? 'unavailable' : 'later');
      } else if (edit.parents.length) {
        const parent = await history.describe(edit.parents[0]!);
        if (!parent || parent.item !== item) add(item, edits, 'undo', 'unavailable');
        else add(item, [parent], 'undo');
      } else add(item, [], 'undo');
    }
  } else if (request.mode === 'fields') {
    const prior = await history.describe(request.source);
    const live = prior && current.get(prior.item);
    if (
      !prior ||
      live?.length !== 1 ||
      live[0]!.id !== request.current ||
      live[0]!.deleted ||
      prior.deleted ||
      prior.id === request.current ||
      prior.value.kind !== live[0]!.value.kind ||
      prior.value.organization ||
      prior.value.account !== live[0]!.value.account ||
      !request.fields.length ||
      new Set(request.fields).size !== request.fields.length ||
      request.fields.some((f) => !restoreFields.includes(f))
    )
      throw stale();
    add(prior.item, [prior], 'fields');
  } else if (request.mode === 'password') {
    const source = await priorPassword(view, request.current, request.source, (id) => history.describe(id));
    add(source.item, [source], 'password');
  } else {
    const source = view.heads.find((e) => e.id === request.source);
    const trashing = request.mode === 'discard';
    if (
      !source ||
      source.deleted === trashing ||
      current.get(source.item)?.length !== 1 ||
      source.value.organization ||
      blocked(source) ||
      !writable(directory, profile, source.item)
    )
      throw stale();
    add(source.item, trashing ? [] : [source], request.mode);
    if (request.includeMethods !== false) {
      for (const [item, methods] of groups(relatedMethods(view, source))) {
        const conflict = current.get(item)?.length !== 1;
        add(item, trashing ? [] : methods, request.mode, conflict ? 'conflict' : undefined);
      }
    }
  }

  const review: Review = {
    epoch: directory.epoch,
    audience: await audience(
      directory,
      plan.map((e) => e.item),
    ),
  };
  if (request.mode === 'point' && !selected) review.through = directory.head + (view.queued ?? 0);
  const token = await checksum(
    JSON.stringify([
      'rezics-restore-v1',
      profile,
      directory.id,
      request,
      reviewFields(review),
      plan.map((e) => [e.item, e.parents, e.restoredFrom, e.deleted]),
      changes,
      skipped,
    ]),
  );
  const preview: RestorePreview = { request, token, changes, skipped, epoch: directory.epoch };
  return { preview, plan, review };
}

export async function restoreWrites(
  history: RestoreSource,
  view: View,
  profile: string,
  approval: RestorePreview,
  publishToReaders = false,
) {
  const { plan, review, preview } = await prepareRestore(history, view, profile, approval.request);
  if (!plan.length || preview.token !== approval.token) throw stale();
  if (discloses(preview) && !publishToReaders) throw Error('Confirm who will receive these saved values.');
  for (const edit of plan) {
    if (!edit.restoredFrom || edit.deleted) continue;
    const prior = await history.entry(edit.restoredFrom);
    if (!prior || blocked(prior) || passkey(prior) || prior.item !== edit.item) throw stale();
    if (approval.request.mode === 'fields') {
      const latest = await history.entry(approval.request.current);
      if (!latest) throw stale();
      const allowed = selectableFields(prior, latest);
      const next = { ...latest.value };
      for (const field of approval.request.fields) {
        if (!allowed.includes(field)) throw stale();
        if (prior.value[field] === undefined) delete next[field];
        else Object.assign(next, { [field]: prior.value[field] });
      }
      edit.value = next;
    } else if (approval.request.mode === 'password') {
      const latest = await history.entry(edit.parents[0]!);
      if (
        !latest ||
        blocked(latest) ||
        latest.deleted ||
        !prior.value.secret ||
        !sameAccount(latest.value, prior.value)
      )
        throw stale();
      edit.value = { ...latest.value, secret: prior.value.secret };
    } else edit.value = prior.value;
  }
  return { plan, review };
}

// The preview catalogue supplies synthetic, already decrypted history. Keep
// its decisions and source validation on the same path as the indexed store.
export function previewSource(view: View & { history: Moment[] }): RestoreSource {
  const records = new Map(view.history.flatMap((m) => m.entries.map((row) => [row.id, row] as const)));
  return {
    async moment(id) {
      const moment = view.history.find((m) => m.id === id);
      if (!moment) throw stale();
      return moment;
    },
    async describe(id) {
      return records.get(id);
    },
    async entry(id) {
      return records.get(id);
    },
    async at(id) {
      return at(view, id);
    },
  };
}
