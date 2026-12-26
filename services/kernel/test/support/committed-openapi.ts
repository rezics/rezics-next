import { readFileSync } from 'node:fs';
import type { openApiDocument } from '../../src/http/openapi.ts';

type Document = ReturnType<typeof openApiDocument>;
let contract: Document | undefined;

export function readOpenApi(text: string): Document {
  const document = JSON.parse(text) as Document;
  for (const operations of Object.values(document.paths)) {
    for (const operation of Object.values(operations)) {
      if (!operation.responses) continue;
      for (const [status, response] of Object.entries(operation.responses)) {
        if (typeof response.$ref !== 'string') continue;
        const name = response.$ref.match(/^#\/components\/responses\/([^/]+)$/)?.[1];
        const component = name && document.components.responses?.[name];
        if (!component) throw new Error(`Missing response ${response.$ref}`);
        operation.responses[status] = component;
      }
    }
  }
  return document;
}

/** Read-only assertions share this artifact. The kernel OpenAPI suite checks it against live generation. */
export function committedOpenApi(): Document {
  return (contract ??= readOpenApi(
    readFileSync(new URL('../../../../contracts/openapi.json', import.meta.url), 'utf8'),
  ));
}
