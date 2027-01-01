import type { OpenSourceArtifact, PackageInstallSpace } from '@rezics/launcher-contract';
import { statfs } from 'node:fs/promises';
import { volumeDirectory } from '../installed.ts';
import { instanceFolder } from '../instance-files.ts';
import { gameAllocation } from './game-files.ts';

type Volume = { device: number; unit: bigint; available: bigint };

async function volume(path: string): Promise<Volume> {
  const { device, path: directory } = await volumeDirectory(path);
  const { bsize, bavail } = await statfs(directory, { bigint: true });
  if (bsize <= 0n) throw new Error('Storage allocation size is unavailable.');
  return { device, unit: bsize, available: bavail > 0n ? bavail * bsize : 0n };
}

function allocation(bytes: number, unit: bigint) {
  return ((BigInt(bytes) + unit - 1n) / unit) * unit;
}

function estimate(available: bigint, required: bigint): PackageInstallSpace {
  return {
    status: available < required ? 'insufficient' : 'ready',
    requiredBytes: String(required),
    availableBytes: String(available),
  };
}

type SpaceRequest = {
  download: string;
  target: string;
  artifact: OpenSourceArtifact;
  retained: bigint;
  retainedIndex: bigint;
  repair?: boolean;
  restoreDirectory?: string;
  verifiedIndex?: string;
  signal?: AbortSignal;
};

// A normal publication moves the ZIP into the stage. A relocated repair must also
// copy the recovery file onto the game's volume before it can replace anything.
export async function gameSpace(request: SpaceRequest): Promise<PackageInstallSpace> {
  const { download, target, artifact, retained, retainedIndex, verifiedIndex, signal } = request;
  const pair = await Promise.all([volume(download), volume(target)]).catch(() => undefined);
  if (!pair) return { status: 'unavailable' };
  const [from, to] = pair;
  const shared = from.device === to.device;
  if (!shared && !request.repair) return { status: 'different-volume' };
  const remaining = (size: number, have: bigint) =>
    allocation(size, from.unit) - (have <= BigInt(size) ? (have / from.unit) * from.unit : 0n);
  const transfer = remaining(artifact.size, retained) + remaining(artifact.payload?.size ?? 0, retainedIndex);
  const archive = allocation(artifact.size, to.unit);
  const playable = verifiedIndex ? await gameAllocation(verifiedIndex, artifact, to.unit, signal) : archive;
  const staging = playable + (request.repair ? allocation(artifact.payload?.size ?? 0, to.unit) : 0n);
  if (request.restoreDirectory) {
    // Restore retained files in place. The full unpublished stage must survive
    // until the last destination member has been checked and the receipt is saved.
    if (!(await instanceFolder(request.restoreDirectory))) return { status: 'disconnected' };
    const destination = await volume(request.restoreDirectory).catch(() => undefined);
    if (!destination) return { status: 'unavailable' };
    const destinationTree =
      destination.unit === to.unit
        ? playable
        : verifiedIndex
          ? await gameAllocation(verifiedIndex, artifact, destination.unit, signal)
          : allocation(artifact.size, destination.unit);
    const restore =
      destinationTree +
      allocation(artifact.size, destination.unit) +
      allocation(artifact.payload?.size ?? 0, destination.unit);
    if (destination.device === from.device) return estimate(from.available, transfer + staging + restore);
    return {
      status: from.available < transfer + staging || destination.available < restore ? 'insufficient' : 'ready',
      requiredBytes: String(transfer + staging),
      availableBytes: String(from.available),
      destination: { requiredBytes: String(restore), availableBytes: String(destination.available) },
    };
  }
  if (shared) return estimate(from.available, transfer + staging);
  if (from.available < transfer) return estimate(from.available, transfer);
  return estimate(to.available, archive + staging);
}

export function requireGameSpace(space: PackageInstallSpace) {
  if (space.status === 'disconnected')
    throw new Error('Reconnect the drive that contains the original game folder before reinstalling.');
  if (space.status === 'different-volume') throw new Error('The game and its download must be on the same volume.');
  if (space.status === 'insufficient')
    throw new Error('Free more space for the game and its recovery copy, then resume the download.');
}

export async function requireRepairSpace(
  target: string,
  artifact: OpenSourceArtifact,
  verifiedIndex: string,
  signal?: AbortSignal,
) {
  const destination = await volume(target).catch(() => undefined);
  if (!destination) return;
  const { unit, available } = destination;
  const required = artifact.payload
    ? (await gameAllocation(verifiedIndex, artifact, unit, signal)) + allocation(artifact.payload.size, unit)
    : allocation(artifact.size, unit);
  requireGameSpace(estimate(available, required));
}
