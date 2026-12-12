import { isAbsolute } from 'node:path';
import type { ProtectedGameInput, ProtectedGamePlan } from './contract.ts';
import { prepareLinux } from './linux.ts';
import { prepareWindows } from './windows.ts';
import { protectedFailure, type ProtectedGameReview } from './review.ts';

export async function prepareProtectedGame(
  { platform, executable, directory, saves }: ProtectedGameReview,
  network: boolean,
  sessionId: string,
): Promise<ProtectedGamePlan> {
  const input: ProtectedGameInput = { executable, directory, saves, network, sessionId };
  const prepare = platform === 'linux' ? prepareLinux : prepareWindows;
  const plan = await prepare(input).catch((error: unknown) => {
    // Platform refusals are display text. Never forward system errors with paths or command lines.
    const message =
      error instanceof Error && !('code' in error) && !/[\\/\x00-\x1f]/u.test(error.message)
        ? error.message.trim().slice(0, 300)
        : undefined;
    throw protectedFailure(message || 'The sandbox could not be prepared. Check system support and try again.');
  });
  if (!isAbsolute(plan.command) || !isAbsolute(plan.cwd) || !plan.env || plan.env === process.env) {
    await plan.cleanup?.().catch(() => {});
    throw protectedFailure('The protected runtime did not provide a safe launch configuration.');
  }
  return plan;
}
