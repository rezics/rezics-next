import {
  minecraftOfflineId,
  minecraftOfflineName,
  type MinecraftAccount,
  type MinecraftMicrosoftAccount,
  type MinecraftOfflinePatch,
  type MinecraftOfflineProfile,
} from '@rezics/launcher-contract';
import type { LaunchOption } from '@xmcl/core';
import { createHash, randomUUID } from 'node:crypto';
import * as v from 'valibot';
import { fileInfo, readJson, writeJson } from './storage.ts';

export class MinecraftOfflineError extends Error {}

export type MinecraftLaunchIdentity =
  | { profile: MinecraftAccount; token: string; offline?: never }
  | { profile: MinecraftAccount; token: ''; offline: true };

export function minecraftLaunchOptions(
  identity: MinecraftLaunchIdentity,
): Pick<LaunchOption, 'gameProfile' | 'accessToken' | 'userType' | 'extraMCArgs'> {
  if (!identity.offline) return { gameProfile: identity.profile, accessToken: identity.token };
  // XMCL creates a random token when passed an empty value. Offline play has no credential.
  return {
    gameProfile: { name: identity.profile.name, id: playerUuid(identity.profile.id) },
    accessToken: '0',
    userType: 'legacy',
    extraMCArgs: ['--disableMultiplayer'],
  };
}

const idShape = v.pipe(v.string(), v.regex(minecraftOfflineId));
const profileRecord = v.strictObject({
  id: idShape,
  name: v.pipe(v.string(), v.regex(minecraftOfflineName)),
  owner: v.exactOptional(v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/u))),
});
const document = v.strictObject({
  // Absent follows the protected default. Null explicitly clears it after a removal.
  selected: v.exactOptional(v.nullable(idShape)),
  profiles: v.array(profileRecord),
});
type OfflineRecord = v.InferOutput<typeof profileRecord>;
type Document = v.InferOutput<typeof document>;

function ownerKey(id: string) {
  return createHash('sha256')
    .update('rezics:minecraft:owner:' + id)
    .digest('hex');
}

// A caller cannot supply a game UUID. Even an edited local record cannot assign an arbitrary Microsoft UUID.
function playerUuid(id: string) {
  const bytes = createHash('sha256')
    .update('rezics:minecraft:player:' + id)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 15) | 0x80;
  bytes[8] = (bytes[8]! & 63) | 0x80;
  return bytes.toString('hex');
}

function describe(item: OfflineRecord, owners: MinecraftMicrosoftAccount[]): MinecraftOfflineProfile {
  const owner = item.owner ? owners.find(({ id }) => ownerKey(id) === item.owner) : undefined;
  const uuid = playerUuid(item.id);
  const conflict = owners.some(
    ({ name, id }) => name.toLowerCase() === item.name.toLowerCase() || id.replaceAll('-', '').toLowerCase() === uuid,
  );
  const valid = owner?.state === 'ready' && owner.validUntil && owner.validUntil > Date.now();
  return {
    kind: 'offline',
    id: item.id,
    name: item.name,
    ...(owner && { ownerId: owner.id }),
    ...(valid && { validUntil: owner.validUntil }),
    state: conflict ? 'name-conflict' : !owner ? 'link-required' : valid ? 'ready' : 'needs-sign-in',
  };
}

function offlineIdentity(profile: MinecraftOfflineProfile | undefined): MinecraftLaunchIdentity {
  if (!profile) throw new MinecraftOfflineError('This offline profile was removed. Choose another player in Settings.');
  if (profile.state === 'name-conflict')
    throw new MinecraftOfflineError('Choose a different offline name in Minecraft accounts.');
  if (profile.state === 'link-required') {
    throw new MinecraftOfflineError('Edit this offline profile and link a Microsoft account that owns Minecraft Java.');
  }
  if (profile.state !== 'ready' || !profile.validUntil || profile.validUntil <= Date.now()) {
    throw new MinecraftOfflineError('Reconnect the linked Microsoft owner online before playing offline again.');
  }
  return { profile: { id: profile.id, name: profile.name }, token: '', offline: true };
}

// All access runs under MinecraftAuth's credentials lock. This file never stores an authorization or a token.
export class MinecraftOfflineProfiles {
  constructor(private readonly file: string) {}

  // Read again under the credentials lock. A cached valid document must never mask a later damaged file.
  async load(): Promise<Document> {
    const error = new MinecraftOfflineError(
      'Could not read offline Minecraft profiles. Restore minecraft-offline-profiles.json or choose a Microsoft account in instance Settings.',
    );
    const info = await fileInfo(this.file).catch(() => {
      throw error;
    });
    if (!info) return { profiles: [] };
    if (!info.isFile() || info.nlink !== 1) throw error;
    const input = await readJson<unknown>(this.file).catch(() => {
      throw error;
    });
    const parsed = v.safeParse(document, input);
    if (!parsed.success) throw error;
    const { profiles, selected } = parsed.output;
    if (
      new Set(profiles.map((row) => row.id)).size !== profiles.length ||
      new Set(profiles.map((row) => row.name.toLowerCase())).size !== profiles.length ||
      (selected && !profiles.some((row) => row.id === selected))
    )
      throw error;
    return parsed.output;
  }

  private async save(data: Document) {
    await writeJson(this.file, data).catch(() => {
      throw new MinecraftOfflineError(
        'Could not save offline Minecraft profiles. Check the profile folder and try again.',
      );
    });
  }

  async overview(owners: MinecraftMicrosoftAccount[]) {
    try {
      const data = await this.load();
      return { selected: data.selected, profiles: data.profiles.map((row) => describe(row, owners)) };
    } catch (error) {
      if (!(error instanceof MinecraftOfflineError)) throw error;
      // Undefined means "use the protected default". A damaged file must never imply that choice.
      return { selected: null, profiles: [], error: error.message };
    }
  }

  async followAfterSignIn() {
    // The protected update may have waited for the OS. Do not clear a changed or unreadable selection.
    const current = await this.load().catch((error: unknown) => {
      if (!(error instanceof MinecraftOfflineError)) throw error;
    });
    if (current?.selected === null) await this.save({ profiles: current.profiles });
  }

  async launch(id: string, owners: MinecraftMicrosoftAccount[]) {
    const row = (await this.load()).profiles.find((item) => item.id === id);
    return offlineIdentity(row && describe(row, owners));
  }

  async update(
    id: string | undefined,
    patch: MinecraftOfflinePatch,
    owners: MinecraftMicrosoftAccount[],
    makeDefault: boolean,
  ) {
    const data = await this.load();
    const saved = data.profiles.find((row) => row.id === id);
    if (id !== undefined && !saved) throw new Error('Select a saved offline profile.');
    const name = patch.name ?? saved?.name;
    if (!name) throw new Error('Enter an offline name.');
    const matches = (row: MinecraftAccount) => row.id !== id && row.name.toLowerCase() === name.toLowerCase();
    if (owners.some(matches) || data.profiles.some(matches))
      throw new Error('Choose a different player name. This one is already saved.');
    if (patch.ownerId && !owners.some((owner) => owner.id === patch.ownerId))
      throw new Error('Select a saved Microsoft owner.');
    const owner = patch.ownerId === undefined ? saved?.owner : patch.ownerId && ownerKey(patch.ownerId);
    const player: OfflineRecord = {
      id: saved?.id ?? 'offline:' + randomUUID().replaceAll('-', ''),
      name,
      ...(owner && { owner }),
    };
    const profiles = saved ? data.profiles.map((row) => (row === saved ? player : row)) : [...data.profiles, player];
    await this.save({ ...data, profiles, ...(makeDefault && { selected: player.id }) });
    return describe(player, owners);
  }

  async select(selected: string | null | undefined) {
    const data = await this.load();
    if (selected && !data.profiles.some((row) => row.id === selected))
      throw new Error('Select a saved offline profile.');
    if (selected !== data.selected)
      await this.save({ profiles: data.profiles, ...(selected !== undefined && { selected }) });
  }

  async forget(id: string) {
    const data = await this.load();
    const profiles = data.profiles.filter((row) => row.id !== id);
    if (profiles.length !== data.profiles.length)
      await this.save({ ...data, profiles, ...(data.selected === id && { selected: null }) });
  }
}
