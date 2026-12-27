import { createHash } from 'node:crypto';
import type { Database } from 'bun:sqlite';
import searchImage from '../services/kernel/db/search/opensearch/image.json';

export const CHECK_RESULT_SCHEMA = 1;
export const CHECK_RESULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const CHECK_RESULT_ENV = ['CI', 'DATABASE_URL', 'NODE_ENV', 'PATH', 'PLAYWRIGHT_BROWSERS_PATH', 'TZ'] as const;
export type CheckResult = {
  key: string;
  unit: string;
  passed: true;
  producer: string;
  host: string;
  duration: number;
  logPath: string;
  time: number;
  schemaVersion: number;
};

export function checkResultsMigration() {
  return {
    module: 'check-results',
    version: 1,
    sql: `
CREATE TABLE check_results (
  key TEXT PRIMARY KEY, unit TEXT NOT NULL, passed INTEGER NOT NULL CHECK (passed = 1),
  producer TEXT NOT NULL, host TEXT NOT NULL, duration INTEGER NOT NULL, log_path TEXT NOT NULL,
  time INTEGER NOT NULL, schema_version INTEGER NOT NULL
);
CREATE INDEX check_results_expiry ON check_results(time);`,
  };
}

const GLOBAL =
  /^(?:bun\.lock|package\.json|bunfig\.toml|tsconfig[^/]*|patches\/|scripts\/|contracts\/|specs\/|\.github\/workflows\/|\.oxlintrc|\.oxfmtrc|\.prettier|\.editorconfig|\.gitattributes|\.gitignore|AGENTS\.md|services\/(?:kernel\/scripts\/database\.ts|auth\/scripts\/database\.ts|kernel\/db\/search\/opensearch\/))/;
export function sharedCheckInput(path: string): boolean {
  return GLOBAL.test(path);
}

export function checkWorkspaceClosure(
  start: string,
  workspaceByName: ReadonlyMap<unknown, string>,
  manifestAt: (directory: string) => unknown,
): string[] {
  const seen = new Set<string>();
  const visit = (dir: string) => {
    if (seen.has(dir)) return;
    seen.add(dir);
    const manifest = manifestAt(dir) as Record<string, Record<string, string>>;
    for (const field of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'])
      for (const [name, version] of Object.entries(manifest[field] ?? {}))
        if (version.startsWith('workspace:') && workspaceByName.has(name)) visit(workspaceByName.get(name)!);
  };
  visit(start);
  return [...seen].sort();
}
type CheckResultKeyInput = {
  command: readonly string[];
  env?: NodeJS.ProcessEnv;
  toolchain?: Partial<{
    bun: string;
    bunRevision: string;
    os: string;
    arch: string;
    postgres: string;
    opensearch: string;
    playwright: string;
  }>;
};

export function checkResultFingerprint(
  input: CheckResultKeyInput,
  here: string,
  trees: readonly (readonly [string, string])[],
  global: readonly (readonly [string, string])[],
): string {
  const env = Object.fromEntries(CHECK_RESULT_ENV.map((name) => [name, input.env?.[name] ?? '']));
  const toolchain = {
    bun: Bun.version,
    bunRevision: Bun.revision,
    os: process.platform,
    arch: process.arch,
    postgres: 'postgres:19.0@sha256:4ea94de574c17f0372722806c949757050fbb1cd7648410fe45d6bba275cc00e',
    opensearch: `opensearchproject/opensearch:${searchImage.version}@${searchImage.digest}`,
    playwright: 'playwright@1.66.1',
    ...input.toolchain,
  };
  const value = {
    schema: CHECK_RESULT_SCHEMA,
    command: [...input.command],
    env,
    trees,
    global,
    toolchain,
    workdir: here || '.',
  };
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
export function reusableCommand(command: readonly string[]): boolean {
  const text = command.join(' ').toLowerCase();
  return (
    !/\b(?:install|generate|codegen|capabilities)\b/.test(text) &&
    !/\b(?:live|mail|payment|clock|external)\b/.test(text)
  );
}

function reusableStoredTime(time: unknown, now: number, ttlMs: number): time is number {
  return typeof time === 'number' && Number.isFinite(time) && time <= now && time >= now - ttlMs;
}

export class CheckResults {
  constructor(readonly db: Database) {}

  lookup(key: string, now = Date.now()): CheckResult | undefined {
    this.db.query('DELETE FROM check_results WHERE time < ?').run(now - CHECK_RESULT_TTL_MS);
    const row = this.db
      .query(
        `SELECT key, unit, producer, host, duration, log_path AS logPath, time, schema_version AS schemaVersion FROM check_results WHERE key=? AND schema_version=? AND time>=? AND time<=?`,
      )
      .get(key, CHECK_RESULT_SCHEMA, now - CHECK_RESULT_TTL_MS, now) as Omit<CheckResult, 'passed'> | undefined;
    return row && reusableStoredTime(row.time, now, CHECK_RESULT_TTL_MS) ? { ...row, passed: true } : undefined;
  }
  record(result: CheckResult, now = Date.now()): void {
    if (
      !result.passed ||
      result.schemaVersion !== CHECK_RESULT_SCHEMA ||
      !reusableStoredTime(result.time, now, CHECK_RESULT_TTL_MS)
    )
      return;
    this.db
      .query(
        `INSERT OR REPLACE INTO check_results(key,unit,passed,producer,host,duration,log_path,time,schema_version) VALUES(?,?,1,?,?,?,?,?,?)`,
      )
      .run(
        result.key,
        result.unit,
        result.producer,
        result.host,
        result.duration,
        result.logPath,
        result.time,
        result.schemaVersion,
      );
  }
}
