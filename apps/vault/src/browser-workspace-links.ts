import { workspaceId } from '@rezics/browser-contract/identity';
import { useEffect, useRef, useState } from 'react';
import type { Client, State } from '@rezics/vault';
import { browserClient, browserSync, readBrowserAccount } from './browser';
import {
  disconnected,
  managerPages,
  noteSnapshot,
  received,
  subscription,
  transferPage,
  trustedPage,
  validHandle,
  type Delivery,
  type Snapshot,
} from '@rezics/browser-contract/workspace';

// Private, device-local consent. Keep identifiers in Vault. The workspace
// sees only a random handle. No decrypted note or account name is persisted here.
const prefix = 'rezics.workspace.link.';
type Link = { device: string; vault: string; item: string; binding: string; revision: string | null; head: number };

function links() {
  return Object.keys(localStorage).filter((key) => key.startsWith(prefix) && validHandle(key.slice(prefix.length)));
}

export function forgetWorkspaceLinks(device: string) {
  if (browserClient) for (const key of links()) if (read(key)?.device === device) localStorage.removeItem(key);
}

function read(key: string) {
  try {
    const value: Link = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (
      value &&
      typeof value.vault === 'string' &&
      typeof value.item === 'string' &&
      typeof value.binding === 'string' &&
      Number.isSafeInteger(value.head) &&
      (value.revision === null || typeof value.revision === 'string')
    )
      return value;
  } catch {
    // Malformed consent never permits an export.
  }
}

async function binding(state: State, link: string, vault: string, item: string) {
  const bytes = new TextEncoder().encode(
    JSON.stringify([subscription, state.device, state.profileId, state.pairedAccount, state.server, link, vault, item]),
  );
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function available(state: State) {
  return (
    browserClient &&
    state.server === browserSync &&
    !!state.profileId &&
    !!state.pairedAccount &&
    state.signedIn &&
    !state.locked &&
    !state.delegation &&
    state.status === 'synced' &&
    !!state.lastSync &&
    !state.pending &&
    !state.passwordChange &&
    !document.hidden &&
    !document.documentElement.hasAttribute('data-vault-covered')
  );
}

async function send(update: Delivery) {
  const result: unknown = await chrome.runtime.sendMessage(workspaceId, update);
  if (result !== received && result !== disconnected) throw Error('Workspace did not confirm the update.');
  return result;
}

export async function startFollowing(
  client: Client,
  vault: string,
  item: string,
  revision: string,
  snapshot: Snapshot,
  active: () => boolean,
) {
  const state = client.snapshot();
  const view = state.vaults.find((v) => v.directory.id === vault);
  if (!view || !available(state)) throw Error('Pair this profile with REZICS Account and finish syncing first.');
  const link = crypto.randomUUID();
  const key = prefix + link;
  const consent: Link = {
    device: state.device,
    vault,
    item,
    revision,
    binding: await binding(state, link, vault, item),
    head: view.directory.head,
  };
  await navigator.locks.request(prefix, async () => {
    if (
      (await readBrowserAccount()) !== state.pairedAccount ||
      state !== client.snapshot() ||
      !available(state) ||
      !trustedPage(transferPage('follow')) ||
      !active()
    )
      throw Error('The account or snapshot changed. Review it again.');
    localStorage.setItem(key, JSON.stringify(consent));
    try {
      if ((await send({ type: subscription, link, action: 'start', snapshot })) !== received)
        throw Error('The workspace no longer accepts this list.');
    } catch {
      localStorage.removeItem(key);
      throw Error('Return to Workspace and start a new request.');
    }
  });
}

async function refresh(client: Client, state: State, signal: AbortSignal) {
  function current() {
    return !signal.aborted && managerPages.some(trustedPage) && available(state) && state === client.snapshot();
  }
  if (!current() || !links().length) return;
  await navigator.locks.request(prefix, { signal }, async () => {
    if (!current() || (await readBrowserAccount(signal)) !== state.pairedAccount) return;
    for (const key of links()) {
      if (!current()) return;
      const rule = read(key);
      if (!rule) continue;
      const { vault, item, revision } = rule;
      const link = key.slice(prefix.length);
      if ((await binding(state, link, vault, item)) !== rule.binding || !current()) continue;
      // An unfollowed list must never cause another note read.
      const accepted = await send({ type: subscription, link, action: 'check' });
      if (accepted === disconnected) {
        localStorage.removeItem(key);
        continue;
      }
      if (!current() || !localStorage.getItem(key)) return;
      const view = state.vaults.find((v) => v.directory.id === vault);
      const member = view?.directory.members.some(
        (m) => m.id === state.profileId && (m.item === null || m.item === item),
      );
      const rows = view?.heads.filter((row) => row.item === item) ?? [];
      const row = rows[0];
      if (view && view.directory.head < rule.head) continue;
      if (!view || !member || !row || (rows.length === 1 && (row.deleted || row.destroyed))) {
        await send({ type: subscription, link, action: 'stop' });
        localStorage.removeItem(key);
        continue;
      }
      let snapshot: Snapshot | undefined;
      if (rows.length === 1 && !row.invalid && !row.redacted && row.value.kind === 'note') {
        if (revision === row.id) continue;
        const [entry] = await client.entries(vault, [row.id]);
        if (
          entry?.id === row.id &&
          entry.item === item &&
          !entry.redacted &&
          !entry.deleted &&
          !entry.destroyed &&
          !entry.invalid
        )
          snapshot = noteSnapshot(entry.value, true);
      }
      if (!current() || !localStorage.getItem(key)) return;
      if (!snapshot && revision === null) continue;
      const result = await send(
        snapshot
          ? { type: subscription, link, action: 'replace', snapshot }
          : { type: subscription, link, action: 'pause' },
      );
      if (result === disconnected) localStorage.removeItem(key);
      else if (localStorage.getItem(key))
        localStorage.setItem(
          key,
          JSON.stringify({
            ...rule,
            revision: snapshot ? row.id : null,
            head: view.directory.head,
          }),
        );
    }
  });
}

// Follow only while the unlocked manager is visible and after a fresh sync.
// A content script, worker or incoming request can never trigger note reads.
export function useWorkspaceLinks(client: Client, state: State) {
  const [failure, setFailure] = useState('');
  const latest = useRef(state.lastSync);
  useEffect(() => {
    if (!browserClient || state.status !== 'synced' || !state.lastSync || latest.current === state.lastSync) return;
    latest.current = state.lastSync;
    if (!available(state) || !managerPages.some(trustedPage)) return;
    const controller = new AbortController();
    const { signal } = controller;
    document.addEventListener('visibilitychange', () => controller.abort(), { signal });
    void refresh(client, state, signal).then(
      () => {
        if (!signal.aborted) setFailure('');
      },
      () => {
        if (!signal.aborted) setFailure('Could not refresh shared workspace lists. Sync again with Vault open.');
      },
    );
    return () => controller.abort();
  }, [client, state]);
  return failure;
}
