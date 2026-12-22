import { useLayoutEffect, useRef, useState } from 'react';
import type { Client, Entry, View } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { browserClient } from './browser';
import {
  describe,
  readSnapshot,
  received,
  requireGesture,
  reviewRequest,
  transferPage,
  trustedPage,
  validateSnapshot,
  workspaceId,
  type Direction,
  type Snapshot,
} from './browser-workspace-snapshot';
import { group, writable } from './model';
import { Failure, Field, useClient, useTask } from './ui';

export function workspaceDirection(): Direction | undefined {
  if (!browserClient) return;
  if (trustedPage(transferPage('save'))) return 'save';
  if (trustedPage(transferPage('import'))) return 'import';
}

type Candidate = Pick<Entry, 'id' | 'item'> & { title: string };
type Review = { snapshot: Snapshot; epoch: number; source?: Candidate };

function readable(rows: Entry[], view: View, profile: string) {
  const [row] = rows;
  if (!row || rows.length !== 1 || row.deleted || row.destroyed || row.invalid || row.redacted) return;
  if (row.value.kind !== 'note') return;
  const allowed = view.directory.members.some((m) => m.id === profile && (m.item === null || m.item === row.item));
  if (allowed) return row;
}

// Only the explicit Find snapshots action opens note bodies. Discard each
// page after validating it and retain just the titles and revision IDs.
async function candidates(client: Client, view: View, profile: string, current: () => View) {
  const choices: Candidate[] = [];
  const notes: Entry[] = [];
  for (const rows of group(view.heads).values()) {
    const row = readable(rows, view, profile);
    if (row) notes.push(row);
  }
  for (let i = 0; i < notes.length; i += 16) {
    const entries = await client.entries(
      view.directory.id,
      notes.slice(i, i + 16).map((e) => e.id),
    );
    if (view !== current()) throw Error('The vault changed. Find snapshots again.');
    for (const { id, item, value, redacted } of entries) {
      if (!redacted && value.notes && readSnapshot(value.notes)) choices.push({ id, item, title: value.title });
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
  const [review, setReview] = useState<Review>();
  const [title, setTitle] = useState('');
  const [done, setDone] = useState(false);
  const saving = direction === 'save';
  const canSave = writable(view, profile);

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
    if (row?.id !== source.id) throw Error('This snapshot changed. Choose it again.');
    const [entry] = await client.entries(view.directory.id, [source.id]);
    const snapshot = entry?.value.notes && readSnapshot(entry.value.notes);
    if (view !== current() || !snapshot || entry?.item !== source.item || entry.id !== source.id || entry.redacted)
      throw Error('This snapshot changed. Choose it again.');
    return snapshot;
  }

  function begin(event: Event) {
    run(async () => {
      requireGesture(event, transferPage(direction));
      current();
      const response = await exchange(reviewRequest);
      const live = current();
      if (saving) setReview({ snapshot: validateSnapshot(response), epoch: live.directory.epoch });
      else {
        if (response !== received) throw Error('Start a new import in your workspace.');
        setChoices(await candidates(client, live, profile, current));
      }
    });
  }

  function confirm(event: Event) {
    run(async () => {
      requireGesture(event, transferPage(direction));
      const live = current();
      if (!review || live.directory.epoch !== review.epoch)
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
        const latest = await currentSnapshot(live, review.source);
        if (JSON.stringify(snapshot) !== JSON.stringify(latest)) throw Error('This snapshot changed. Choose it again.');
        if ((await exchange(latest)) !== received) throw Error('Start a new import in your workspace.');
      }
      setDone(true);
      setReview(undefined);
      setChoices(undefined);
    });
  }

  return (
    <section className="mx-auto grid max-w-2xl gap-5 p-5">
      <header>
        <p className="text-sm text-muted-foreground">
          REZICS Browser · <bdi>{view.name}</bdi>
        </p>
        <h1 className="text-xl font-semibold">{saving ? 'Save a workspace snapshot' : 'Import into Workspace'}</h1>
      </header>
      {done ? (
        <p role="status">
          {saving
            ? 'Saved as an encrypted note. Use Vault’s normal sync and access controls to share it.'
            : 'Sent for review. Return to the requesting workspace tab to create a local copy.'}
        </p>
      ) : saving && !canSave ? (
        <p>Choose a vault where you can create items.</p>
      ) : (
        <>
          <p>
            {saving
              ? 'Check the selected vault. Anyone with access to the new note can read its destinations.'
              : 'Only the listed destinations will leave Vault. A local copy stays available even if the note is revoked later.'}
          </p>
          {!choices && !review && (
            <Button className="justify-self-start" disabled={pending} onClick={(e) => begin(e.nativeEvent)}>
              {saving ? 'Review from Workspace' : 'Find snapshots in this vault'}
            </Button>
          )}
          {choices &&
            (choices.length ? (
              <NativeSelect
                aria-label="Saved snapshot"
                value={review?.source?.id ?? ''}
                disabled={pending}
                onChange={(event) => {
                  const source = choices.find((choice) => choice.id === event.target.value);
                  setReview(undefined);
                  run(async () => {
                    if (!source) return;
                    const live = current();
                    setReview({ source, snapshot: await currentSnapshot(live, source), epoch: live.directory.epoch });
                  });
                }}
              >
                <option value="">Choose a snapshot</option>
                {choices.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.title}
                  </option>
                ))}
              </NativeSelect>
            ) : (
              <p>No readable snapshots found. Check sync and resolve any conflicts first.</p>
            ))}
          {review && (
            <>
              <ul className="grid gap-2 rounded-xl border p-4 font-mono text-sm break-all">
                {review.snapshot.resources.map((resource) => (
                  <li key={describe(resource)}>{describe(resource)}</li>
                ))}
              </ul>
              {saving && (
                <Field label="Note title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
              )}
              <Button
                className="justify-self-start"
                disabled={pending || (saving && !title.trim())}
                onClick={(event) => confirm(event.nativeEvent)}
              >
                {saving ? 'Save as new encrypted note' : 'Send destinations to Workspace'}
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
