import type { Pool } from 'pg';
import { Compile } from 'typebox/compile';
import { memoizedValue } from '../memoized.ts';
import { ProblemError } from '../http/problem-error.ts';
import { seal, unseal, type KeyRing } from '../tokens/seal.ts';
import { readLauncherHandoffRelease } from './catalogue.ts';
import { handoffProof, type LauncherHandoffProof, type LauncherHandoffResolveInput } from './contract.ts';

const scope = 'launcher.release-handoff.v1';
const lifetimeMs = 5 * 60_000;
function proofCheck() {
  return memoizedValue(proofCheck, () => Compile(handoffProof));
}

function validProof(value: unknown): value is LauncherHandoffProof {
  return (
    proofCheck().Check(value) &&
    Number.isSafeInteger(value.expiresAt) &&
    new Set(value.artifacts.map(({ platform, arch }) => `${platform}/${arch}`)).size === value.artifacts.length
  );
}

export async function createLauncherHandoff(
  config: { pool: Pool; tokens: KeyRing; clock: () => Date },
  input: Pick<LauncherHandoffProof, 'packageId' | 'releaseId' | 'subjectId' | 'version'>,
  deadline: number,
) {
  const release = await readLauncherHandoffRelease(config, input, deadline);
  const proof = {
    ...input,
    artifacts: release.artifacts.map(({ platform, arch, size, sha256, payload }) => ({
      platform,
      arch,
      size,
      sha256,
      ...(payload && { payload: { size: payload.size, sha256: payload.sha256 } }),
    })),
    expiresAt: config.clock().getTime() + lifetimeMs,
  };
  if (!validProof(proof)) throw new Error('Invalid Launcher handoff selection');
  return { ticket: seal(config.tokens, scope, proof) };
}

export function resolveLauncherHandoff(
  config: { tokens: KeyRing; clock: () => Date },
  { packageId, releaseId, subjectId, ticket }: LauncherHandoffResolveInput,
) {
  const proof = unseal(config.tokens, scope, ticket);
  const now = config.clock().getTime();
  if (
    !validProof(proof) ||
    !Number.isFinite(now) ||
    proof.expiresAt <= now ||
    proof.packageId !== packageId ||
    proof.releaseId !== releaseId ||
    proof.subjectId !== subjectId
  ) {
    throw new ProblemError('not_found');
  }
  return { version: proof.version, artifacts: proof.artifacts };
}
