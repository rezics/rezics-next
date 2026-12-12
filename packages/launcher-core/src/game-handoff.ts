import type { Session } from '@rezics/launcher-contract';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { ProtectedGamePlan } from './protected-game/contract.ts';
import type { ProtectedGameReview } from './protected-game/review.ts';
import { humanText, isMissing, pathnameId, writeJson } from './storage.ts';

type Target = { executable: string; cwd: string; args: readonly string[] };
type Result = { state: 'drained' | 'confirm' | 'lost'; code: number | null };
export type GameObservation = {
  lifetime: 'job' | 'manual' | 'sandbox';
  pid: number;
  ended: Promise<Result>;
  sandbox?: { review: ProtectedGameReview; network: boolean; cleanup?: () => Promise<void> };
};
const lost: Result = { state: 'lost', code: null };

function observe(
  { executable, cwd, args }: Target,
  protectedRun?: { plan: ProtectedGamePlan; review: ProtectedGameReview; network: boolean },
): Promise<GameObservation> {
  const child = spawn(executable, args, {
    cwd,
    shell: false,
    stdio: 'ignore',
    ...(protectedRun && { env: protectedRun.plan.env }),
  });
  return new Promise((resolve, reject) => {
    const ended = new Promise<Result>((done) => {
      child.once('exit', (code) => {
        // A .wsb client can exit while the VM is still running. Only the Linux wrapper owns the guest tree.
        const finished = protectedRun?.review.platform === 'linux' && code === 0;
        done({ state: finished ? 'drained' : 'confirm', code });
      });
    });
    child.once('error', reject);
    const ready = () => {
      if (!protectedRun) return resolve({ lifetime: 'manual', pid: child.pid!, ended });
      const { review, network, plan } = protectedRun;
      resolve({
        lifetime: 'sandbox',
        pid: child.pid!,
        ended,
        sandbox: { review, network, ...(plan.cleanup && { cleanup: plan.cleanup }) },
      });
    };
    if (child.pid) ready();
    else child.once('spawn', ready);
  });
}

// The helper's stdout is a private control pipe. The game inherits none of its streams.
// Only a definite pre-spawn failure permits another attempt. Ambiguous failures
// retain the instance lock until the player confirms closure.
function observeJob(child: ChildProcess): Promise<GameObservation | 'unavailable'> {
  const start = Promise.withResolvers<GameObservation | 'unavailable'>();
  const end = Promise.withResolvers<Result>();
  let transcript = '';
  let started = false;
  const unknown = () => {
    start.resolve({ lifetime: 'job', pid: 0, ended: end.promise });
    end.resolve(lost);
  };
  const deadline = setTimeout(() => {
    // This process is our own observer. No job member is killed on handle close.
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }, 15_000);
  child.stdin?.on('error', () => {});
  child.stdout?.on('error', () => {});
  child.stdout?.on('data', (bytes: Buffer) => {
    if (transcript.length > 80) return;
    transcript += bytes.subarray(0, 81).toString('latin1');
    if (!started && transcript.startsWith('started\n') && child.pid) {
      clearTimeout(deadline);
      started = true;
      start.resolve({ lifetime: 'job', pid: child.pid, ended: end.promise });
    }
  });
  child.once('error', () => {
    if (!child.pid && !started) {
      clearTimeout(deadline);
      start.resolve('unavailable');
    }
  });
  let drain: ReturnType<typeof setTimeout> | undefined;
  child.once('exit', () => {
    clearTimeout(deadline);
    drain = setTimeout(() => {
      unknown();
      child.stdin?.destroy();
      child.stdout?.destroy();
    }, 1000);
  });
  child.once('close', (code, signal) => {
    clearTimeout(drain);
    clearTimeout(deadline);
    if (code !== 0 || signal !== null) return unknown();
    if (transcript === 'unavailable\n') return start.resolve('unavailable');
    if (transcript === 'rejected\n') return start.reject(new Error('Game launch rejected.'));
    const match = /^started\n(drained|confirm) (-?\d{1,10})\n$/u.exec(transcript);
    if (!started || !match || Number(match[2]) < -2147483648 || Number(match[2]) > 2147483647) return unknown();
    end.resolve({ state: match[1] === 'drained' ? 'drained' : 'confirm', code: Number(match[2]) });
  });
  return start.promise;
}

export class GameHandoff {
  private readonly file: string;

  constructor(root: string) {
    this.file = join(root, 'pending-game.json');
  }

  // Load before exposing any host command. A previous process identity is never reused.
  interrupted(): Session | null {
    let title = 'Interrupted game';
    let instanceId = 'unknown';
    let protection: Session['protection'];
    try {
      const info = lstatSync(this.file);
      if (info.isFile() && info.size <= 2048) {
        const saved = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, unknown>;
        if (saved.sandbox === 'win32' || saved.sandbox === 'linux') protection = { platform: saved.sandbox };
        if (typeof saved.instanceId === 'string') instanceId = pathnameId(saved.instanceId);
        if (typeof saved.title === 'string') title = humanText(saved.title, 160, 'game title');
      }
    } catch (error) {
      if (isMissing(error)) return null;
    }
    return {
      sessionId: randomUUID(),
      instanceId,
      title,
      startedAt: Date.now(),
      pid: 0,
      lifetime: 'interrupted',
      ...(protection && { protection }),
      destinations: [],
    };
  }

  async start(
    instance: { id: string; name: string },
    sessionId: string,
    target: Target,
    observer?: string,
  ): Promise<GameObservation> {
    await writeJson(this.file, { instanceId: instance.id, title: instance.name });
    try {
      if (observer) {
        const child = spawn(observer, ['--track-game'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
        const result = observeJob(child);
        child.stdin?.end(JSON.stringify({ sessionId, ...target }));
        const job = await result;
        if (job !== 'unavailable') return job;
      }
      return await observe(target);
    } catch (error) {
      await this.clear();
      throw error;
    }
  }

  async startProtected(
    instance: { id: string; name: string },
    review: ProtectedGameReview,
    network: boolean,
    plan: ProtectedGamePlan,
  ): Promise<GameObservation> {
    await writeJson(this.file, { instanceId: instance.id, title: instance.name, sandbox: review.platform });
    try {
      return await observe({ executable: plan.command, args: plan.args, cwd: plan.cwd }, { review, network, plan });
    } catch (error) {
      await this.clear();
      throw error;
    }
  }

  async clear() {
    try {
      await unlink(this.file);
    } catch (error) {
      if (!isMissing(error)) {
        throw new Error('Could not clear the interrupted game record. Check profile access and retry.');
      }
    }
  }
}
