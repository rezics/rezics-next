import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import authority from './hosted-title-lifecycle-authority.sql';
import languageFacts from './hosted-language-lifecycle-facts.sql';
import languageSnapshots from './hosted-language-lifecycle-snapshots.sql';

/** Internal native-work receiving seam. No scheduler, HTTP or erasure initiation.
 * An exact author/anchor pair is required even when the account home differs.
 * A late authored item uses the same pages before its locator is acknowledged.
 */
export type HostedLifecycleAnchor = Readonly<{ catalogueId: string; authorAccountId: string }>;
export type HostedLifecycleContext = Readonly<{ deadline: number; idempotencyKey: string }>;
export type HostedLifecycleLanguageFactCursor = Readonly<{
  afterOccurrence: string | null;
  afterLanguage: string | null;
  afterVersion: string | null;
}>;
export type HostedLifecycleLanguageSnapshotCursor = Readonly<{
  afterNamespace: string | null;
  afterOccurrence: string | null;
  afterLanguage: string | null;
}>;

export type HostedLifecyclePage<T, C> = Readonly<{
  items: readonly T[];
  /** A full page requires another range, including an empty exhaustion proof. */
  next: C | null;
}>;

type PageRequest =
  | { kind: 'language-facts'; cursor: HostedLifecycleLanguageFactCursor }
  | { kind: 'language-snapshots'; cursor: HostedLifecycleLanguageSnapshotCursor }
  | { kind: 'ordered-generations' | 'ordered-titles'; cursor: unknown };

/** Each call owns one catalogue-home command and releases its connection before
 * returning. Native partition epoch, deadline, retry and receipt semantics apply.
 * Authorization precedes even receipt replay; a caller cannot invent eligibility
 * with an account-erasure boolean or a changed hosted head. No title is returned.
 */
export function executeHostedLifecyclePage<T>(
  pool: Pool,
  anchor: HostedLifecycleAnchor,
  request: PageRequest,
  context: HostedLifecycleContext,
  body: (tx: CommandTransaction, route: number) => Promise<{ value: T; changed: boolean }>,
) {
  // Freeze the exact request before asynchronous admission/receipt lookup.
  const selected = structuredClone({ anchor, request });
  const route = routeOf(selected.anchor.catalogueId)!;
  let threadId: string | null;
  const denied = () => new Error('Hosted title disposition requires terminal native authority');
  return runCommand<T>(
    pool,
    {
      maintenance: true,
      principal: { kind: 'account', id: selected.anchor.authorAccountId },
      partition: partitionOf(route),
      deadline: context.deadline,
      receipt: {
        kind: 'content.hosted-catalogue.private-title-disposition',
        key: context.idempotencyKey,
        digest: createHash('sha256').update(JSON.stringify(selected)).digest(),
      },
      authorization: {
        action: 'content.hosted-catalogue.private-title-disposition',
        resource: { route, id: selected.anchor.catalogueId },
        denied,
        async authorize(tx) {
          const parameters = {
            route,
            catalogue_id: selected.anchor.catalogueId,
            author_account_id: selected.anchor.authorAccountId,
          };
          const row = (
            await tx.query<{ thread_id: string | null }>(
              authority.sql,
              authority.params.map((name) => parameters[name as keyof typeof parameters]),
            )
          ).rows[0];
          if (!row) throw denied();
          threadId = row.thread_id;
          return 'execute';
        },
      },
    },
    async (tx) => {
      const result = await body(tx, route);
      return result.changed
        ? {
            value: result.value,
            events: [
              threadId === null
                ? {
                    type: 'com.rezics.content.manuscript.erased.v1',
                    subject: selected.anchor.catalogueId,
                    data: { catalogueId: selected.anchor.catalogueId, documentId: selected.anchor.catalogueId },
                  }
                : {
                    type: 'com.rezics.content.moderation.erasure.v1',
                    data: { threadId, postIds: [], mediaIds: [] },
                  },
            ],
          }
        : noEffect(result.value);
    },
  );
}

/** Published language snapshots own their copied labels; all temporal draft facts may be redacted. */
export function redactHostedLifecycleLanguageFacts(
  pool: Pool,
  anchor: HostedLifecycleAnchor,
  cursor: HostedLifecycleLanguageFactCursor,
  context: HostedLifecycleContext,
) {
  anchor = structuredClone(anchor);
  cursor = structuredClone(cursor);
  return executeHostedLifecyclePage<
    HostedLifecyclePage<
      Readonly<{ occurrenceId: string; language: string; version: string; changed: boolean }>,
      HostedLifecycleLanguageFactCursor
    >
  >(pool, anchor, { kind: 'language-facts', cursor }, context, async (tx, route) => {
    const parameters = {
      route,
      catalogue_id: anchor.catalogueId,
      after_occurrence: cursor.afterOccurrence,
      after_language: cursor.afterLanguage,
      after_version: cursor.afterVersion,
    };
    const rows = (
      await tx.query<{ occurrence_id: string; language: string; version: string; changed: boolean }>(
        languageFacts.sql,
        languageFacts.params.map((name) => parameters[name as keyof typeof parameters]),
      )
    ).rows;
    const last = rows.at(-1);
    return {
      changed: rows.some((row) => row.changed),
      value: {
        items: rows.map((row) => ({
          occurrenceId: row.occurrence_id,
          language: row.language,
          version: row.version,
          changed: row.changed,
        })),
        next:
          rows.length === 100 && last
            ? { afterOccurrence: last.occurrence_id, afterLanguage: last.language, afterVersion: last.version }
            : null,
      },
    };
  });
}

/** Raw pages also include public rows, so eligibility filtering never restarts a namespace scan. */
export function redactHostedLifecycleLanguageSnapshots(
  pool: Pool,
  anchor: HostedLifecycleAnchor,
  cursor: HostedLifecycleLanguageSnapshotCursor,
  context: HostedLifecycleContext,
) {
  anchor = structuredClone(anchor);
  cursor = structuredClone(cursor);
  return executeHostedLifecyclePage<
    HostedLifecyclePage<
      Readonly<{ namespaceId: string; occurrenceId: string; language: string; changed: boolean }>,
      HostedLifecycleLanguageSnapshotCursor
    >
  >(pool, anchor, { kind: 'language-snapshots', cursor }, context, async (tx, route) => {
    const parameters = {
      route,
      catalogue_id: anchor.catalogueId,
      after_namespace: cursor.afterNamespace,
      after_occurrence: cursor.afterOccurrence,
      after_language: cursor.afterLanguage,
    };
    const rows = (
      await tx.query<{ namespace_id: string; occurrence_id: string; language: string; changed: boolean }>(
        languageSnapshots.sql,
        languageSnapshots.params.map((name) => parameters[name as keyof typeof parameters]),
      )
    ).rows;
    const last = rows.at(-1);
    return {
      changed: rows.some((row) => row.changed),
      value: {
        items: rows.map((row) => ({
          namespaceId: row.namespace_id,
          occurrenceId: row.occurrence_id,
          language: row.language,
          changed: row.changed,
        })),
        next:
          rows.length === 100 && last
            ? { afterNamespace: last.namespace_id, afterOccurrence: last.occurrence_id, afterLanguage: last.language }
            : null,
      },
    };
  });
}
