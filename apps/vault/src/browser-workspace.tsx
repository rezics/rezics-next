import { workspaceId } from '@rezics/browser-contract/identity';
import { choiceLabels } from './references';
import { useLayoutEffect, useRef, useState } from 'react';
import type { Client, Entry, View } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { ChoiceField } from '@rezics/ui/choice-field';
import { browserClient, browserSync } from './browser';
import { startFollowing } from './browser-workspace-links';
import {
  additions,
  describe,
  noteSnapshot,
  received,
  requireGesture,
  reviewRequest,
  transferPage,
  trustedPage,
  validateSnapshot,
  type Direction,
  type Destination,
  type Snapshot,
} from '@rezics/browser-contract/workspace';
import { group, writable } from './model';
import { Failure, Field, useClient, useTask } from './ui';

export function workspaceDirection(): Direction | undefined {
  if (!browserClient) return;
  if (trustedPage(transferPage('save'))) return 'save';
  if (trustedPage(transferPage('update'))) return 'update';
  if (trustedPage(transferPage('import'))) return 'import';
  if (trustedPage(transferPage('follow'))) return 'follow';
}

type Candidate = Pick<Entry, 'id' | 'item'> & { title: string };
type Review = { snapshot: Snapshot; epoch: number; source?: Candidate; audience: ReturnType<typeof audience> };

function audience(view: View, item?: string) {
  function profiles(members: View['directory']['members']) {
    const applicable = members.filter((m) => m.item === null || m.item === item);
    return [...new Set(applicable.map((m) => m.id))].sort();
  }
  const readers = profiles(view.directory.members);
  const standby = profiles(view.directory.standby ?? []).filter((id) => !readers.includes(id));
  const writers = profiles(view.directory.members.filter((member) => member.write));
  return { readers, standby, writers };
}

export function SnapshotWriters({ writers, profile }: { writers: string[]; profile: string }) {
  return (
    <section className="grid min-w-0 gap-2">
      <h2 className="font-semibold">Who can change these destinations now</h2>
      {writers.length ? (
        <ul className="grid gap-1 font-mono text-xs break-all">
          {writers.map((id) => (
            <li key={id}>
              {id === profile ? 'You · ' : ''}
              <bdi>{id}</bdi>
            </li>
          ))}
        </ul>
      ) : (
        <p>The synced vault lists no profiles with write access to this note.</p>
      )}
      <p className="text-sm text-muted-foreground">
        Editors can change as access changes. For a one-time copy, cancel and choose{' '}
        <strong>Import snapshot from Vault</strong> in the workspace switcher.
      </p>
    </section>
  );
}

function Destinations({ title, resources }: { title: string; resources: Destination[] }) {
  if (!resources.length) return null;
  return (
    <section className="grid gap-2">
      <h2 className="font-semibold">{title}</h2>
      <ul className="grid gap-2 rounded-xl border p-4 font-mono text-sm break-all">
        {resources.map((resource) => (
          <li key={describe(resource)}>{describe(resource)}</li>
        ))}
      </ul>
    </section>
  );
}

function readable(rows: Entry[], view: View, profile: string) {
  const [row] = rows;
  if (!row || rows.length !== 1 || row.deleted || row.destroyed || row.invalid || row.redacted) return;
  if (row.value.kind !== 'note') return;
  const allowed = view.directory.members.some((m) => m.id === profile && (m.item === null || m.item === row.item));
  if (allowed) return row;
}

// Only the explicit Find snapshots action opens note bodies. Discard each
// page after validating it and retain just the titles and revision IDs.
async function candidates(client: Client, view: View, profile: string, current: () => View, direction: Direction) {
  const choices: Candidate[] = [];
  const notes: Entry[] = [];
  for (const rows of group(view.heads).values()) {
    const row = readable(rows, view, profile);
    if (row && (direction !== 'update' || writable(view, profile, row.item))) notes.push(row);
  }
  for (let i = 0; i < notes.length; i += 16) {
    const entries = await client.entries(
      view.directory.id,
      notes.slice(i, i + 16).map((e) => e.id),
    );
    if (view !== current()) throw Error('The vault changed. Find snapshots again.');
    for (const { id, item, value, redacted } of entries) {
      if (!redacted && noteSnapshot(value, direction !== 'import')) choices.push({ id, item, title: value.title });
    }
  }
  return choices;
}

// Only this unlocked manager page initiates messages. The Vault component never
// accepts external requests to list, decrypt or select items.
async function exchange(request: Snapshot | string): Promise<unknown> {
  try {
    const response = await chrome.runtime.sendMessage(workspaceId, request);
    if (response !== undefined) return response;
  } catch {
    // The originating workspace may have closed, changed collections or timed out.
  }
  throw Error('Open the workspace switcher and start a new snapshot request.');
}

export function BrowserWorkspace({
  view,
  profile,
  direction,
  close,
}: {
  view: View;
  profile: string;
  direction: Direction;
  close: () => void;
}) {
  const client = useClient();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const { pending, error, run } = useTask();
  const [choices, setChoices] = useState<Candidate[]>();
  const [replacement, setReplacement] = useState<Snapshot>();
  const [review, setReview] = useState<Review>();
  const [title, setTitle] = useState('');
  const [done, setDone] = useState(false);
  const saving = direction === 'save';
  const updating = direction === 'update';
  const following = direction === 'follow';
  const canSave = writable(view, profile);
  const added = review && replacement ? additions(review.snapshot.resources, replacement.resources) : [];
  const removed = review && replacement ? additions(replacement.resources, review.snapshot.resources) : [];
  const unchanged = updating && !added.length && !removed.length;

  function current() {
    const state = client.snapshot();
    const live = state.vaults.find((v) => v.directory.id === view.directory.id);
    if (
      !mounted.current ||
      !live ||
      state.locked ||
      state.delegation ||
      profile !== state.profileId ||
      document.hidden ||
      workspaceDirection() !== direction ||
      document.documentElement.hasAttribute('data-vault-covered')
    )
      throw Error('Return to the unlocked Vault tab.');
    if (saving && !writable(live, profile)) throw Error('Choose a vault with permission to create items.');
    return live;
  }

  async function currentSnapshot(view: View, source: Candidate) {
    const row = readable(
      view.heads.filter((head) => head.item === source.item),
      view,
      profile,
    );
    if (row?.id !== source.id || (updating && !writable(view, profile, row.item)))
      throw Error('This snapshot or its access changed. Choose it again.');
    const [entry] = await client.entries(view.directory.id, [source.id]);
    const snapshot = entry && noteSnapshot(entry.value, updating || following);
    if (
      view !== current() ||
      !snapshot ||
      entry?.item !== source.item ||
      entry.id !== source.id ||
      entry.redacted ||
      entry.invalid ||
      entry.deleted ||
      entry.destroyed
    )
      throw Error('This snapshot changed. Choose it again.');
    return { snapshot, entry };
  }

  function begin(event: Event) {
    run(async () => {
      requireGesture(event, transferPage(direction));
      current();
      if (following) {
        const state = client.snapshot();
        if (!state.signedIn || !state.pairedAccount || state.server !== browserSync)
          throw Error('Pair this device with REZICS Account in Vault settings, then start again.');
        const started = Date.now();
        await client.sync();
        current();
        const synced = client.snapshot();
        if (synced.status !== 'synced' || !synced.lastSync || !(Date.parse(synced.lastSync) >= started))
          throw Error('Finish syncing with your browser account and try again.');
      }
      const response = await exchange(reviewRequest);
      const live = current();
      if (saving)
        setReview({ snapshot: validateSnapshot(response), epoch: live.directory.epoch, audience: audience(live) });
      else {
        if (updating) setReplacement(validateSnapshot(response));
        else if (response !== received) throw Error('Start a new request in your workspace.');
        setChoices(await candidates(client, live, profile, current, direction));
      }
    });
  }

  function confirm(event: Event) {
    run(async () => {
      requireGesture(event, transferPage(direction));
      const live = current();
      if (
        !review ||
        live.directory.epoch !== review.epoch ||
        JSON.stringify(review.audience) !== JSON.stringify(audience(live, review.source?.item))
      )
        throw Error('Vault access changed. Start a new snapshot request.');
      const snapshot = validateSnapshot(review.snapshot);
      if (saving) {
        if (!title.trim()) throw Error('Enter a title for this snapshot.');
        await client.save(live.directory.id, [
          {
            item: crypto.randomUUID(),
            parents: [],
            value: { kind: 'note', title: title.trim(), notes: JSON.stringify(snapshot) },
          },
        ]);
      } else {
        if (!review.source) throw Error('Choose a snapshot.');
        const { snapshot: latest, entry } = await currentSnapshot(live, review.source);
        if (live !== current()) throw Error('Vault changed. Choose the snapshot again.');
        if (JSON.stringify(snapshot) !== JSON.stringify(latest)) throw Error('This snapshot changed. Choose it again.');
        if (updating) {
          if (!replacement || unchanged) throw Error('No destination changes to save.');
          const notes = JSON.stringify(validateSnapshot(replacement));
          await client.save(live.directory.id, [
            { item: entry.item, parents: [entry.id], value: { kind: 'note', title: entry.value.title, notes } },
          ]);
        } else if (following) {
          await startFollowing(
            client,
            live.directory.id,
            entry.item,
            entry.id,
            latest,
            () => mounted.current && current() === live,
          );
        } else if ((await exchange(latest)) !== received) throw Error('Start a new import in your workspace.');
      }
      setDone(true);
      setReview(undefined);
      setReplacement(undefined);
      setChoices(undefined);
    });
  }

  const snapshotLabels = choiceLabels(
    choices ?? [],
    (candidate) => candidate.item,
    (candidate) => candidate.title,
  );
  return (
    <section className="mx-auto grid max-w-2xl gap-5 p-5">
      <header>
        <p className="text-sm text-muted-foreground">
          REZICS Browser · <bdi>{view.name}</bdi>
        </p>
        <h1 className="text-xl font-semibold">
          {following
            ? 'Follow a workspace snapshot'
            : updating
              ? 'Update a workspace snapshot'
              : saving
                ? 'Save a workspace snapshot'
                : 'Import into Workspace'}
        </h1>
      </header>
      {done ? (
        <p role="status">
          {following
            ? 'Following in Workspace. Choose Stop following on Home to remove the list and end updates.'
            : updating
              ? 'Saved a new revision of the same note. Existing grants still apply. Sync Vault to share the update.'
              : saving
                ? 'Saved as an encrypted note. Use Vault’s normal sync and access controls to share it.'
                : 'Sent for review. Return to the requesting workspace tab to create a local copy.'}
        </p>
      ) : saving && !canSave ? (
        <p>Choose a vault where you can create items.</p>
      ) : (
        <>
          <p>
            {following
              ? 'Only follow notes whose writers you trust. Workspace will keep current and future destinations in plain text on this device, even while Vault is locked. Updates require a visible, unlocked Vault synced to the same browser account. Nothing opens automatically.'
              : updating
                ? 'Choose a writable snapshot. Check its readers and the destinations being added or removed. This keeps the existing note and its history.'
                : saving
                  ? 'Check the selected vault. Anyone with access to the new note can read its destinations.'
                  : 'Only the listed destinations will leave Vault. A local copy stays available even if the note is revoked later.'}
          </p>
          {!choices && !review && (
            <Button className="justify-self-start" disabled={pending} onClick={(e) => begin(e.nativeEvent)}>
              {updating ? 'Find writable snapshots' : saving ? 'Review from Workspace' : 'Find snapshots in this vault'}
            </Button>
          )}
          {choices &&
            (choices.length ? (
              <ChoiceField
                aria-label="Saved snapshot"
                value={review?.source?.id ?? ''}
                disabled={pending}
                items={[
                  { value: '', label: 'Choose a snapshot' },
                  ...choices.map((candidate) => ({ value: candidate.id, label: snapshotLabels.get(candidate.item) })),
                ]}
                onValueChange={(id) => {
                  const source = choices.find((choice) => choice.id === id);
                  setReview(undefined);
                  run(async () => {
                    if (!source) return;
                    const live = current();
                    const { snapshot } = await currentSnapshot(live, source);
                    setReview({ source, snapshot, epoch: live.directory.epoch, audience: audience(live, source.item) });
                  });
                }}
              />
            ) : (
              <p>
                No {updating ? 'writable' : 'readable'} snapshots found. Check access, sync and any conflicts.
                {updating && ' Only snapshot notes without extra fields can be updated here.'}
                {following && ' Only snapshot notes without extra fields can be followed.'}
              </p>
            ))}
          {review && (
            <>
              {following && <SnapshotWriters writers={review.audience.writers} profile={profile} />}
              {(saving || updating) && (
                <section className="grid gap-2">
                  <h2 className="font-semibold">Profiles with access</h2>
                  <ul className="grid gap-1 font-mono text-xs break-all">
                    {review.audience.readers.map((id) => (
                      <li key={id}>
                        {id === profile ? 'You · ' : ''}
                        {id}
                      </li>
                    ))}
                  </ul>
                  {review.audience.standby.length > 0 && (
                    <>
                      <h3 className="font-semibold">Standby profiles without current access</h3>
                      <ul className="grid gap-1 font-mono text-xs break-all">
                        {review.audience.standby.map((id) => (
                          <li key={id}>{id}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </section>
              )}
              {updating && (
                <>
                  <p className="break-all">
                    Updating{' '}
                    <strong>
                      <bdi>{review.source?.title}</bdi>
                    </strong>
                  </p>
                  <Destinations title="Adding" resources={added} />
                  <Destinations title="Removing" resources={removed} />
                  {unchanged && <p role="status">The same destinations are already saved.</p>}
                </>
              )}
              <Destinations
                title={updating ? 'Destinations after update' : 'Destinations'}
                resources={(replacement ?? review.snapshot).resources}
              />
              {saving && (
                <Field label="Note title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
              )}
              <Button
                className="h-auto min-h-9 max-w-full justify-self-start whitespace-normal"
                disabled={pending || unchanged || (saving && !title.trim())}
                onClick={(event) => confirm(event.nativeEvent)}
              >
                {following
                  ? 'Follow current and future destinations'
                  : updating
                    ? 'Update this encrypted note'
                    : saving
                      ? 'Save as new encrypted note'
                      : 'Send destinations to Workspace'}
              </Button>
            </>
          )}
          <Failure message={error} />
        </>
      )}
      <Button variant="outline" className="justify-self-start" onClick={close} disabled={pending}>
        {done ? 'View vault' : 'Cancel'}
      </Button>
    </section>
  );
}
