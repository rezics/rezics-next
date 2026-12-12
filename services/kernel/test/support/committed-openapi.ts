import { readFileSync } from 'node:fs';
import type { openApiDocument } from '../../src/http/openapi.ts';

type Document = ReturnType<typeof openApiDocument>;
let contract: Document | undefined;

/** Read-only assertions share this artifact. The kernel OpenAPI suite checks it against live generation. */
export function committedOpenApi(): Document {
  return (contract ??= JSON.parse(
    readFileSync(new URL('../../../../contracts/openapi.json', import.meta.url), 'utf8'),
  ) as Document);
}
