import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { BatchCommand, BatchWriteRequest, BatchWriteResult } from '@rezics/definitions/bulk';
import { sourceRecordMetadataFixture } from '../transport-driver.ts';

export function acceptedValue(command: BatchCommand, subjects?: Map<string, string>) {
  if (command.op === 'create') {
    const id = randomUUID();
    subjects?.set(command.source.external_id, id);
    return { id, revision: 1 };
  }
  if (command.op === 'propose') return { candidate: randomUUID(), revision: 1 };
  return { revision: 1 };
}

function replayableWrite(status: 200 | 201, subjects?: Map<string, string>) {
  const receipts = new Map<string, { body: string; result: BatchWriteResult['results'][number] }>();
  return (command: BatchCommand) => {
    const prior = receipts.get(command.key);
    const body = JSON.stringify(command);
    if (prior) {
      expect(body).toBe(prior.body);
      return structuredClone(prior.result);
    }
    const result = { key: command.key, status, value: acceptedValue(command, subjects) };
    receipts.set(command.key, { body, result });
    return result;
  };
}

export function sessionTransport() {
  const write = replayableWrite(200);
  const requests: BatchWriteRequest[] = [];
  let fenceCalls = 0;
  const transport = {
    setSourceRecordMetadata: sourceRecordMetadataFixture().setSourceRecordMetadata,
    async batchWrite(request: BatchWriteRequest): Promise<BatchWriteResult> {
      requests.push(structuredClone(request));
      return { results: request.commands.map(write) };
    },
    async readFence() {
      fenceCalls++;
      return { fenced: false, securityRevision: null };
    },
  };
  return {
    transport,
    requests,
    get fenceCalls() {
      return fenceCalls;
    },
  };
}

export function bangumiTransport(commands: BatchCommand[]) {
  const subjects = new Map<string, string>();
  const write = replayableWrite(201, subjects);
  return {
    subjects,
    setSourceRecordMetadata: sourceRecordMetadataFixture().setSourceRecordMetadata,
    async readFence() {
      return { fenced: false, securityRevision: null };
    },
    async batchWrite(request: BatchWriteRequest): Promise<BatchWriteResult> {
      return {
        results: request.commands.map((command) => {
          commands.push(structuredClone(command));
          return write(command);
        }),
      };
    },
  };
}

export function stagingTransport() {
  const requests: BatchWriteRequest[] = [];
  const transport = {
    setSourceRecordMetadata: sourceRecordMetadataFixture().setSourceRecordMetadata,
    async batchWrite(request: BatchWriteRequest): Promise<BatchWriteResult> {
      requests.push(structuredClone(request));
      return {
        results: request.commands.map((command) => ({
          key: command.key,
          status: 200 as const,
          value: acceptedValue(command),
        })),
      };
    },
    async readFence() {
      return { fenced: false, securityRevision: null };
    },
  };
  return { transport, requests };
}
