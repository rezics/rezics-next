import { LIBRARY_OPERATION_MARKERS } from '@rezics/operations/protocol';
import { ACTION_CONTRACT, actionManifest } from './action-manifest.ts';
import { composeRatingDependencies } from '../src/composition/rating.ts';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createPool } from '../src/database/pool.ts';
import { createAccess } from '../src/access/index.ts';
import { createKernel } from '../src/http/kernel.ts';
import { composeCommunityDomainPorts } from '../src/composition/community-domain-ports.ts';
import { formatDocument, openApiDocument } from '../src/http/openapi.ts';
import { testReceiptKeys } from '../test/support/receipt-keys.ts';

export const CONTRACT = resolve(import.meta.dir, '../../../contracts/openapi.json');

export async function kernelDocument() {
  composeRatingDependencies();
  composeCommunityDomainPorts();
  const pool = createPool('postgres://kernel.invalid/openapi');
  try {
    const document = openApiDocument(
      createKernel({
        pool,
        routeKey: new Uint8Array(32),
        receiptKeys: testReceiptKeys(),
        // Contract construction mounts routes but never authorizes a request.
        access: createAccess({ actions: new Map() }),
        describeEconomyAuction: true,
        describeEconomyInventory: true,
        describeEconomyInference: true,
        describeGiveaways: true,
        describeAssetShop: true,
        describeAssetWorkspace: true,
        describeHostedInference: true,
      }),
    );
    const ids = new Set<string>();
    for (const [path, operations] of Object.entries(document.paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        const id = operation.operationId;
        if (typeof id !== 'string' || ids.has(id)) throw new Error(`${method} ${path} needs a unique operation ID`);
        ids.add(id);
        if (!Object.keys(operation.responses ?? {}).some((status) => /^2\d\d$/.test(status)))
          throw new Error(`${id} must expose a success response`);
        for (const [status, response] of Object.entries(operation.responses ?? {})) {
          const json = response.content?.['application/json'];
          if (status.startsWith('2') && json && (!json.schema || Object.keys(json.schema).length === 0))
            throw new Error(`${id} must publish its ${status} JSON response schema`);
        }
        const json = operation.requestBody?.content?.['application/json'];
        if (json && (!json.schema || Object.keys(json.schema).length === 0))
          throw new Error(`${id} must publish its JSON request schema`);
        const rate = operation['x-rate-limit'] as { family: string } | undefined;
        if (rate && operation['x-read-only'] === true && rate.family !== 'preview')
          throw new Error(`${id} cannot declare both a read and a write budget`);
      }
    }
    for (const id of LIBRARY_OPERATION_MARKERS) {
      if (!ids.has(id)) throw new Error(`Unbound Library operation marker ${id}`);
    }
    return document;
  } finally {
    await pool.end();
  }
}

export async function kernelContract(): Promise<string> {
  return formatDocument(await kernelDocument());
}

if (import.meta.main) {
  const contract = await kernelContract();
  await mkdir(dirname(CONTRACT), { recursive: true });
  await writeFile(CONTRACT, contract);
  await writeFile(ACTION_CONTRACT, actionManifest(contract));
}
