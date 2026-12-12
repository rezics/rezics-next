import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BatchCommand } from '@rezics/definitions/bulk';
import {
  CrossMediaDumpFiles,
  planCrossMediaSeed,
  type CrossMediaPort,
  type CrossMediaTables,
} from '../../src/dev-fixtures/seed/cross-media-seed.ts';
import { sourceRecordMetadataFixture } from '../transport-driver.ts';
import { acceptedValue } from './batch-transport.ts';

export function authoredPort(commands: BatchCommand[], subjects: Record<string, object>): CrossMediaPort {
  const metadata = sourceRecordMetadataFixture();
  return {
    async batch(request) {
      commands.push(...request.commands);
      return {
        results: request.commands.map((command) => ({
          key: command.key,
          status: 201 as const,
          value: acceptedValue(command),
        })),
      };
    },
    setSourceRecordMetadata: metadata.setSourceRecordMetadata,
    async fence() {
      return { fenced: false, securityRevision: null };
    },
    async writeSourceStatistic() {
      throw new Error('No statistic in this authored fixture');
    },
    async clearSourceStatistic() {},
    async readReviewedSubject(id) {
      const known = subjects[id];
      if (!known) return { subject: { id } } as Awaited<ReturnType<CrossMediaPort['readReviewedSubject']>>;
      return known as Awaited<ReturnType<CrossMediaPort['readReviewedSubject']>>;
    },
  };
}

export async function planBangumiSubjects(directory: string, subjects: readonly object[]) {
  await writeFile(join(directory, 'subject.jsonlines'), subjects.map((row) => JSON.stringify(row)).join('\n') + '\n');
  const dump = new CrossMediaDumpFiles(directory, directory);
  const vnIds = ['v101', 'v102', 'v103'];
  const titles = ['STEINS;GATE', 'CLANNAD', 'Fate/stay night'];
  const tables: CrossMediaTables = {
    async *rows(provider, table) {
      if (provider === 'bangumi' && table === 'subject') yield* dump.rows(provider, table);
      if (provider === 'vndb' && table === 'vn_titles')
        yield* vnIds.map((id, index) => ({ id, lang: 'ja', official: 't', title: titles[index]!, latin: null }));
      if (provider === 'vndb' && table === 'vn') yield* vnIds.map((id) => ({ id, olang: 'ja', alias: null }));
      if (provider === 'vndb' && table === 'entry_meta')
        yield* vnIds.map((id) => ({ id, revision: '1', lastmod: '2026-10-25 00:00:00+00' }));
    },
  };
  return planCrossMediaSeed(tables);
}

export function bangumiSubjectPort(
  sent: BatchCommand[],
  identities: Map<string, string>,
  created: string[],
): CrossMediaPort {
  function valueFor(command: BatchCommand) {
    if (command.op !== 'create') return acceptedValue(command);
    const externalId = command.source.external_id;
    created.push(externalId);
    const id = identities.get(externalId) ?? randomUUID();
    identities.set(externalId, id);
    return { id, revision: 1 };
  }
  return {
    ...authoredPort(sent, {}),
    async batch(request) {
      sent.push(...structuredClone(request.commands));
      return {
        results: request.commands.map((command) => ({
          key: command.key,
          status: 201 as const,
          value: valueFor(command),
        })),
      };
    },
    async writeSourceStatistic() {},
  };
}

export function nameCommands(externalId: string, commands: readonly BatchCommand[]) {
  return commands
    .filter(
      (command) =>
        command.op === 'propose' &&
        command.source.external_id === externalId &&
        ['schema:name', 'schema:alternateName'].includes(command.statement.property.id),
    )
    .sort((left, right) => {
      if (left.op !== 'propose' || right.op !== 'propose') return 0;
      const tuple = (command: typeof left) => {
        if (command.op !== 'propose' || command.statement.value.type !== 'value') return '';
        const content = command.statement.value.content as { language?: string; text?: string };
        return `${command.statement.property.id}\u0000${content.language ?? ''}\u0000${content.text ?? ''}`;
      };
      return tuple(left) < tuple(right) ? -1 : tuple(left) > tuple(right) ? 1 : 0;
    });
}
