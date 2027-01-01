import { minimumAccounts, observationStages, type GameInsights, type InsightsQuery } from './contract.ts';
import metricCounts from './metric-counts.sql';
import metricBuild from './metric-build.sql';
import activeChannel from './channel-current.sql';
import type { GameChannel } from './contract.ts';
import gameReviews from './game-review-history.sql';
import type { AccessCheck } from '../request/access.ts';
import extensionStatus from './extension-status.sql';
import extensionHistory from './extension-history.sql';
import reportList from './report-list.sql';
import type { Pool, PoolClient } from 'pg';
import { AccessUnavailableError, throwAccessUnavailable } from '../access/unavailable.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { readSubjectPublicStates } from '../semantic/index.ts';
import { seal, unseal, type KeyRing } from '../tokens/seal.ts';
import { LAUNCHER_PAGE_SIZE, LAUNCHER_TITLE_KEY_BYTES, type LauncherPackage } from './contract.ts';
import packageBrowse from './package-browse.sql';
import packageSubject from './package-subject.sql';
import packageRead from './package-read.sql';
import packageSearch from './package-search.sql';
import releaseBrowse from './release-browse.sql';
import { readLauncherRelease } from './published-release.ts';
import { releaseView, statusView } from './release-view.ts';

type Database = Pick<PoolClient, 'query'>;
type PackageRow = {
  id: string;
  kind: string;
  publisher: string;
  title: string;
  summary: string;
  subject_id: string | null;
};

type ReadConfig = { pool: Pool; tokens: KeyRing };

type SubjectState = Awaited<ReturnType<typeof readSubjectPublicStates>>[number];

export function isPublicGame(subject?: SubjectState) {
  return (
    subject?.visibility === 'visible' &&
    ['schema:VideoGame', 'wd:Q209163', 'wd:Q20631656'].includes(subject.type ?? '')
  );
}

function packageView(row: PackageRow, subject?: SubjectState): LauncherPackage {
  const { id, kind, publisher, title, summary, subject_id } = row;
  if (
    kind !== 'overlay-panel' &&
    kind !== 'minecraft-mod' &&
    kind !== 'native-game' &&
    kind !== 'workbench-extension'
  ) {
    throw new Error('Invalid stored Launcher package kind');
  }
  return {
    id,
    kind,
    publisher,
    title,
    summary,
    ...(subject_id && (kind === 'native-game' ? isPublicGame(subject) : subject?.visibility === 'visible')
      ? { subjectId: subject_id }
      : {}),
  };
}

export function launcherSearchKey(title: string): string {
  return title.normalize('NFKC').toLowerCase().trim();
}

/** First string above the prefix range, in PostgreSQL's UTF-8 C collation. */
function prefixUpperBound(prefix: string): string {
  const points = Array.from(prefix);
  while (points.length > 0) {
    const value = points.pop()!.codePointAt(0)!;
    if (value < 0x10ffff) return points.join('') + String.fromCodePoint(value === 0xd7ff ? 0xe000 : value + 1);
  }
  return '\u{10ffff}'.repeat(LAUNCHER_TITLE_KEY_BYTES / 4 + 1);
}

function cursorValues<T extends string[]>(
  tokens: KeyRing,
  scope: string,
  cursor: string | undefined,
  length: T['length'],
): T | undefined {
  if (cursor === undefined) return undefined;
  const decoded = unseal(tokens, scope, cursor);
  if (!Array.isArray(decoded) || decoded.length !== length || decoded.some((item) => typeof item !== 'string'))
    throw new ProblemError('invalid_cursor');
  return decoded as T;
}

function read<T>(config: ReadConfig, deadline: number, callback: (db: Database) => Promise<T>) {
  return withBoundedReadConnection(config.pool, deadline, callback, {
    deadlineError: () => new AccessUnavailableError('deadline'),
    mapError(error) {
      throwAccessUnavailable(error, deadline);
      return error;
    },
  });
}

function concealed() {
  return new ProblemError('not_found', { headers: { 'cache-control': 'no-store' } });
}

async function mapPackages(db: Database, rows: readonly PackageRow[]): Promise<LauncherPackage[]> {
  const ids = [
    ...new Set(rows.flatMap(({ subject_id }) => (subject_id && routeOf(subject_id) !== null ? [subject_id] : []))),
  ];
  const states = ids.length ? await readSubjectPublicStates(db, ids) : [];
  const subjects = new Map(states.map((state) => [state.id, state]));
  return rows.map((row) => packageView(row, row.subject_id ? subjects.get(row.subject_id) : undefined));
}

export function listLauncherPackages(
  config: ReadConfig,
  query: { kind: LauncherPackage['kind']; subjectId?: string; q?: string; cursor?: string },
  deadline: number,
) {
  const { kind, cursor, subjectId } = query;
  if (subjectId !== undefined) {
    if (kind !== 'native-game' || query.q !== undefined) throw new ProblemError('invalid_request');
    const scope = JSON.stringify(['launcher-games', subjectId]);
    const values = cursorValues<[string]>(config.tokens, scope, cursor, 1);
    return read(config, deadline, async (db) => {
      const rows = await packageSubject.run(db, {
        subject_id: subjectId,
        after_id: values?.[0] ?? '',
        limit: LAUNCHER_PAGE_SIZE + 1,
      });
      // Never disclose a binding (even through a cursor) if its Subject is no longer public.
      const items = (await mapPackages(db, rows.slice(0, LAUNCHER_PAGE_SIZE))).filter(
        (pkg) => pkg.subjectId === subjectId,
      );
      const last = items.at(-1);
      return {
        items,
        nextCursor: rows.length > LAUNCHER_PAGE_SIZE && last ? seal(config.tokens, scope, [last.id]) : null,
      };
    });
  }
  const prefix = launcherSearchKey(query.q ?? '');
  const scope = JSON.stringify(['launcher-packages', kind, prefix]);
  const values = cursorValues<[string, string]>(config.tokens, scope, cursor, 2);
  if (Buffer.byteLength(prefix) > LAUNCHER_TITLE_KEY_BYTES) return Promise.resolve({ items: [], nextCursor: null });
  return read(config, deadline, async (db) => {
    const rows = prefix
      ? await packageSearch.run(db, {
          kind,
          after_title: values?.[0] ?? prefix,
          after_id: values?.[1] ?? '',
          upper: prefixUpperBound(prefix),
          limit: LAUNCHER_PAGE_SIZE + 1,
        })
      : await packageBrowse.run(db, { kind, after_id: values?.[1] ?? '', limit: LAUNCHER_PAGE_SIZE + 1 });
    const page = rows.slice(0, LAUNCHER_PAGE_SIZE);
    const last = page.at(-1);
    return {
      items: await mapPackages(db, page),
      nextCursor:
        rows.length > LAUNCHER_PAGE_SIZE && last
          ? seal(config.tokens, scope, ['title_key' in last ? last.title_key : '', last.id])
          : null,
    };
  });
}

export function getLauncherPackage(config: ReadConfig, id: string, deadline: number) {
  return read(config, deadline, async (db) => {
    const row = await packageRead.run(db, { id });
    if (!row) throw concealed();
    return (await mapPackages(db, [row]))[0]!;
  });
}

export function getLauncherRelease(config: ReadConfig, packageId: string, releaseId: string, deadline: number) {
  return read(config, deadline, async (db) => {
    const release = await readLauncherRelease(db, packageId, releaseId);
    if (!release) throw concealed();
    return release;
  });
}

export function readLauncherHandoffRelease(
  config: ReadConfig,
  {
    packageId,
    releaseId,
    subjectId,
    version,
  }: { packageId: string; releaseId: string; subjectId: string; version: string },
  deadline: number,
) {
  return read(config, deadline, async (db) => {
    const row = await packageRead.run(db, { id: packageId });
    if (!row || row.kind !== 'native-game' || row.subject_id !== subjectId) throw concealed();
    const [pkg] = await mapPackages(db, [row]);
    if (pkg?.subjectId !== subjectId) throw concealed();
    const release = await readLauncherRelease(db, packageId, releaseId);
    if (!release || !('artifacts' in release) || release.version !== version) throw concealed();
    return release;
  });
}

export function listLauncherReleases(
  config: ReadConfig,
  packageId: string,
  cursor: string | undefined,
  deadline: number,
) {
  const scope = JSON.stringify(['launcher-releases', packageId]);
  const values = cursorValues<[string, string]>(config.tokens, scope, cursor, 2);
  return read(config, deadline, async (db) => {
    const rows = await releaseBrowse.run(db, {
      package_id: packageId,
      after_time: values?.[0] ?? 'infinity',
      after_id: values?.[1] ?? '',
      limit: LAUNCHER_PAGE_SIZE + 1,
    });
    const page = rows.slice(0, LAUNCHER_PAGE_SIZE);
    const last = page.at(-1);
    return {
      items: page.map(releaseView),
      nextCursor:
        rows.length > LAUNCHER_PAGE_SIZE && last ? seal(config.tokens, scope, [last.published_at, last.id]) : null,
    };
  });
}

export function getExtensionStatus(config: ReadConfig, packageId: string, releaseId: string, deadline: number) {
  return read(config, deadline, async (db) => {
    const row = await extensionStatus.run(db, { package_id: packageId, release_id: releaseId });
    if (!row) throw concealed();
    return statusView(row);
  });
}

export function listExtensionHistory(
  config: ReadConfig,
  packageId: string,
  cursor: string | undefined,
  deadline: number,
) {
  const scope = JSON.stringify(['launcher-extension-history', packageId]);
  const values = cursorValues<[string, string]>(config.tokens, scope, cursor, 2);
  return read(config, deadline, async (db) => {
    const rows = await extensionHistory.run(db, {
      package_id: packageId,
      after_time: values?.[0] ?? 'infinity',
      after_id: values?.[1] ?? '',
      limit: LAUNCHER_PAGE_SIZE + 1,
    });
    const page = rows.slice(0, LAUNCHER_PAGE_SIZE);
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        ...statusView(row),
        publishedAt: row.published_at,
        ...(row.withdrawn_at ? { withdrawnAt: row.withdrawn_at } : {}),
        ...(row.revoked_at ? { revokedAt: row.revoked_at } : {}),
      })),
      nextCursor:
        rows.length > LAUNCHER_PAGE_SIZE && last ? seal(config.tokens, scope, [last.published_at, last.id]) : null,
    };
  });
}

export function listExtensionReports(
  config: ReadConfig,
  check: AccessCheck,
  cursor: string | undefined,
  deadline: number,
) {
  const scope = 'launcher-extension-reports';
  const values = cursorValues<[string]>(config.tokens, scope, cursor, 1);
  return read(config, deadline, async (db) => {
    if (!(await check(db))) throw new ProblemError('forbidden');
    const rows = await reportList.run(db, {
      after_id: values?.[0] ?? '00000000-0000-0000-0000-000000000000',
      limit: LAUNCHER_PAGE_SIZE + 1,
    });
    const page = rows.slice(0, LAUNCHER_PAGE_SIZE);
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        reportId: row.report_id,
        packageId: row.package_id,
        releaseId: row.release_id,
        reason: row.reason,
        createdAt: row.created_at,
      })),
      nextCursor: rows.length > LAUNCHER_PAGE_SIZE && last ? seal(config.tokens, scope, [last.report_id]) : null,
    };
  });
}

export function listGameReviews(
  config: ReadConfig,
  check: AccessCheck,
  packageId: string,
  releaseId: string,
  cursor: string | undefined,
  deadline: number,
) {
  const scope = JSON.stringify(['launcher-reviews', packageId, releaseId]);
  const values = cursorValues<[string, string]>(config.tokens, scope, cursor, 2);
  return read(config, deadline, async (db) => {
    if (!(await check(db))) throw new ProblemError('forbidden');
    const rows = await gameReviews.run(db, {
      package_id: packageId,
      release_id: releaseId,
      after_time: values?.[0] ?? 'infinity',
      after_id: values?.[1] ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
      limit: LAUNCHER_PAGE_SIZE + 1,
    });
    const page = rows.slice(0, LAUNCHER_PAGE_SIZE);
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        id: row.id,
        decision: row.decision as 'curated' | 'bound' | 'approved',
        subjectId: row.subject_id,
        previousSubjectId: row.previous_subject_id,
        reviewedAt: row.reviewed_at,
      })),
      nextCursor:
        rows.length > LAUNCHER_PAGE_SIZE && last ? seal(config.tokens, scope, [last.reviewed_at, last.id]) : null,
    };
  });
}

export function getGameChannel(
  config: ReadConfig,
  packageId: string,
  channel: GameChannel['channel'],
  deadline: number,
): Promise<GameChannel> {
  return read(config, deadline, async (db) => {
    const row = await activeChannel.run(db, { package_id: packageId, channel });
    if (!row) throw concealed();
    return {
      packageId,
      channel,
      revision: row.revision,
      releaseId: row.release_id,
      compatibilityNotes: row.compatibility_notes,
      paused: row.paused || row.retired,
      rollout: row.rollout,
      ...(row.previous_live && row.previous_release_id && row.previous_notes
        ? { previousReleaseId: row.previous_release_id, previousCompatibilityNotes: row.previous_notes }
        : {}),
    };
  });
}

export function getGameInsights(
  config: ReadConfig,
  check: AccessCheck,
  accountId: string,
  query: InsightsQuery,
  deadline: number,
): Promise<GameInsights> {
  return read<GameInsights>(config, deadline, async (db) => {
    if (!(await check(db))) throw new ProblemError('forbidden');
    const { day, packageId, releaseId, platform, arch } = query;
    const date = new Date(day + 'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day || day.startsWith('0000'))
      throw new ProblemError('invalid_request');
    const target = { package_id: packageId, release_id: releaseId, platform, arch };
    const build = await metricBuild.run(db, target);
    if (!build?.subject_id || routeOf(build.subject_id) === null) throw new ProblemError('forbidden');
    const subjectId = build.subject_id;
    const [subject] = await readSubjectPublicStates(db, [subjectId]);
    if (!isPublicGame(subject)) throw new ProblemError('forbidden');
    const rows = await metricCounts.run(db, { ...target, day, account_id: accountId, subject_id: subjectId });
    if (!rows.length) throw new ProblemError('forbidden');
    const counts = new Map(rows.map((row) => [row.stage, Number(row.accounts)] as const));
    return {
      ...query,
      subjectId,
      unit: 'consenting-account-day' as const,
      minimumAccounts,
      stages: (['participants', ...observationStages] as const).map((stage) => {
        const count = counts.get(stage);
        return {
          stage,
          accounts: count !== undefined && Number.isSafeInteger(count) && count >= minimumAccounts ? count : null,
        };
      }),
    };
  });
}
