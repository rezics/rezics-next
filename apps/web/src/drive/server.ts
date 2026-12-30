import { DriveError, exchange, publicExchange } from '@rezics/client/drive';
import {
  DRIVE_CHUNK_BYTES,
  driveSchemas,
  type DriveOperation,
  type DriveRequest,
  type DriveResponse,
} from '@rezics/operations/drive';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient, type SessionEnv } from '../kernel/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../session/expected-reader';

type Call = {
  reader: ExpectedReader | null;
  operation: DriveOperation;
  input: DriveRequest[DriveOperation];
  key?: string;
};
type Reply = { ok: true; value: DriveResponse[DriveOperation] } | { ok: false; status: number };

// Only native operations have a proxy. Payload validation and all authorization belong to Kernel.
const operations = new Set(Object.keys(driveSchemas().requests));

export const driveOperation = createServerFn({ method: 'POST', strict: false })
  .validator((data: Call) => {
    if (
      !operations.has(data?.operation) ||
      (data.reader !== null && !validExpectedReader(data.reader)) ||
      (data.key !== undefined && (typeof data.key !== 'string' || !/^[a-zA-Z0-9-]{1,128}$/.test(data.key))) ||
      !data.input ||
      typeof data.input !== 'object' ||
      Array.isArray(data.input) ||
      JSON.stringify(data.input).length >
        (data.operation === 'append' ? 4 * Math.ceil(DRIVE_CHUNK_BYTES / 3) + 1024 : 65536)
    )
      throw new Error('Invalid Drive operation');
    return data;
  })
  .handler(async ({ data }): Promise<Reply> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { reader, operation, input, key } = data;
    try {
      if (reader === null) {
        if (operation !== 'resolve' && operation !== 'read') return { ok: false, status: 401 };
        return {
          ok: true,
          value: await publicExchange(kernelClient(), operation, input as DriveRequest[typeof operation]),
        };
      }
      const { env } = await import('cloudflare:workers');
      const token = await prepareExpectedReader(getRequest(), env as Partial<SessionEnv>, reader);
      if (!token) return { ok: false, status: 401 };
      return { ok: true, value: await exchange(kernelClient(undefined, token), operation, input, key) };
    } catch (error) {
      return {
        ok: false,
        status: isPlatformClosedError(error) ? 403 : error instanceof DriveError ? error.status : 503,
      };
    }
  });
