import { readFile } from 'node:fs/promises';
import { mainOperation, mainOperationIds } from '../src/command/main-operations.ts';

// Examples of complete paths that cross module boundaries. These labels do not grant access.
const journeys = {
  reader: [
    'subject.search',
    'subject.get',
    'content_edition.get',
    'hosted_catalogue.for_subject',
    'hosted_catalogue.opening',
    'hosted_catalogue.occurrence_body',
    'library_entry.put',
    'library_entry.get',
    'collection_member.create',
    'collection_member.list',
    'hosted_reading.save',
    'hosted_reading.get',
  ],
  author: [
    'hosted_catalogue.revise',
    'hosted_catalogue.prepare_release',
    'hosted_catalogue.prepare_release_comparison',
    'hosted_catalogue.publish',
    'hosted_catalogue.history',
    'hosted_catalogue.occurrence_body',
  ],
  editor: ['subject.get', 'subject.propose', 'subject.list_candidates', 'subject.adopt', 'subject.read_revision'],
  withdrawal: ['publication.get', 'publication.withdraw', 'publication.get', 'subject.search'],
  identity: ['account.read_public_identity', 'account.read_erasure_status'],
  progress: mainOperationIds(),
};

type Operation = Record<string, unknown>;
type Document = { paths: Record<string, Record<string, Operation>> };
const methods = new Set(['get', 'put', 'patch', 'post', 'delete', 'head', 'options', 'trace']);

export function mainCoverage(document: Document, all = false) {
  const ids = new Set(mainOperationIds());
  const declared = new Set(Object.values(journeys).flat());
  const rows = new Map<
    string,
    {
      operationId: string;
      path: string;
      method: string;
      exposure: unknown;
      action: unknown;
      protocol: 'outside' | 'read' | 'write';
      command: string | null;
    }
  >();
  for (const [path, item] of Object.entries(document.paths)) {
    for (const [verb, detail] of Object.entries(item)) {
      if (!methods.has(verb)) continue;
      const method = verb.toUpperCase();
      const id = detail.operationId;
      if (typeof id !== 'string' || !id || rows.has(id))
        throw new Error(`Missing or duplicate operation at ${method} ${path}`);
      const route = mainOperation(method, detail);
      if (ids.has(id) && !route) throw new Error(`Main method, action or exposure changed for ${id}`);
      rows.set(id, {
        operationId: id,
        path,
        method,
        exposure: detail['x-exposure'] ?? null,
        action: detail['x-action'] ?? null,
        protocol: !route ? 'outside' : route.command ? 'write' : 'read',
        command: route?.command ?? null,
      });
    }
  }
  for (const id of declared) if (!rows.has(id)) throw new Error(`Missing reference operation ${id}`);
  return {
    scope: 'source-only',
    installed: 'unverified',
    total: rows.size,
    protocolOperations: ids.size,
    paths: Object.entries(journeys).map(([journey, steps]) => ({
      journey,
      steps,
      outside: [...new Set(steps.filter((id) => !ids.has(id)))],
    })),
    operations: [...rows.values()].filter((row) => all || declared.has(row.operationId)),
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--all')) throw new Error('Usage: main-coverage.ts [--all]');
  const contract = new URL('../../../contracts/openapi.json', import.meta.url);
  console.log(JSON.stringify(mainCoverage(JSON.parse(await readFile(contract, 'utf8')), args.length === 1), null, 2));
}
