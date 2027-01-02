import { gameFootprintsPlugin, type CompletedGameSession, type GameSessionObserver } from '@rezics/launcher-contract';
import { opendir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { exportFootprintVolumes } from './footprint-volumes.ts';
import { isMissing, readJson, writeJson } from '../storage.ts';

const day = 86_400_000;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

class LocalFootprints {
  private readonly settings: string;
  private readonly directory: string;
  private failure: string | null = null;
  private readonly pending = new Set<Promise<void>>();

  constructor(root: string) {
    this.settings = join(root, 'footprints-settings.json');
    this.directory = join(root, 'footprints');
  }

  async status() {
    const settings = await readJson<{ enabled?: boolean }>(this.settings);
    return { enabled: settings?.enabled === true, error: this.failure };
  }

  async enable(enabled: boolean) {
    await writeJson(this.settings, { enabled });
    return this.status();
  }

  async record(targetId: string, { sessionId: originId, startedAt, elapsedMs }: CompletedGameSession) {
    if (!uuid.test(targetId) || !uuid.test(originId)) return undefined;
    const elapsed = Math.floor(elapsedMs);
    if (elapsed < 1) return;
    if (elapsed > 31 * day) {
      this.failure = 'An activity exceeded the maximum 31-day process interval.';
      return;
    }
    const writing = writeJson(join(this.directory, `${originId}.json`), {
      originId,
      targetId,
      startedAt: new Date(startedAt).toISOString(),
      endedAt: new Date(startedAt + elapsed).toISOString(),
      durationSeconds: Math.floor(elapsed / 1000),
    });
    this.pending.add(writing);
    try {
      await writing;
    } catch {
      this.failure = 'A completed game could not be saved to the local footprint history.';
    } finally {
      this.pending.delete(writing);
    }
  }

  async export(destination: string, replace: boolean) {
    await Promise.allSettled(this.pending);
    const directory = this.directory;
    const lines = async function* () {
      const entries = await opendir(directory).catch((error: unknown) => {
        if (!isMissing(error)) throw error;
        return undefined;
      });
      if (!entries) return;
      for await (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.json') || !uuid.test(entry.name.slice(0, -5))) continue;
        yield await readFile(join(directory, entry.name), 'utf8');
      }
    };
    return exportFootprintVolumes(destination, replace, lines());
  }
}

export function createGameFootprints(root: string) {
  const store = new LocalFootprints(root);
  const prepareGameSession: GameSessionObserver = async (subjectId) => {
    if (subjectId && (await store.status()).enabled) return (session) => store.record(subjectId, session);
  };
  return {
    manifest: gameFootprintsPlugin,
    prepareGameSession,
    status: () => store.status(),
    enable: (enabled: boolean) => store.enable(enabled),
    export: (destination: string, replace = true) => store.export(destination, replace),
  };
}
