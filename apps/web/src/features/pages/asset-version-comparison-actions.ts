import { subjectIdPattern } from '@rezics/distribution/kernel';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { candidateAuthorization } from '../../subject/candidate-admission';
import { isRecord } from './shared';
import { readVersionComparison, type ComparisonAddress } from './asset-version-comparison-read';

const uuid = (value: unknown): value is string => typeof value === 'string' && subjectIdPattern.test(value);
function address(value: unknown): ComparisonAddress {
  if (
    !isRecord(value) ||
    Object.keys(value).some(
      (k) => !['id', 'revision', 'context', 'release', 'viewer', 'realm', 'locale', 'selection', 'cursor'].includes(k),
    ) ||
    !uuid(value.id) ||
    !uuid(value.context) ||
    (value.viewer !== undefined && !uuid(value.viewer)) ||
    (value.realm !== undefined && !uuid(value.realm)) ||
    typeof value.revision !== 'number' ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 0 ||
    typeof value.locale !== 'string' ||
    !locales.includes(value.locale as never) ||
    typeof value.release !== 'string' ||
    !/^sha256:[0-9a-f]{64}$/u.test(value.release) ||
    (value.cursor !== undefined &&
      (typeof value.cursor !== 'string' || !value.cursor || value.cursor.length > 32768)) ||
    (value.selection !== undefined &&
      (!Array.isArray(value.selection) ||
        value.selection.length > 2 ||
        !value.selection.every(uuid) ||
        new Set(value.selection).size !== value.selection.length))
  )
    throw new Error('Invalid version comparison request');
  return value as ComparisonAddress;
}

export const loadVersionComparison = createServerFn({ method: 'POST', strict: false })
  .validator(address)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const signal = AbortSignal.any([getRequest().signal, AbortSignal.timeout(25_000)]);
    try {
      const authorization = data.viewer ? ((await candidateAuthorization(data.viewer)) ?? undefined) : undefined;
      if (data.viewer && !authorization) return null;
      return await readVersionComparison(kernelClient(data.locale), data, authorization, signal);
    } catch {
      return null;
    }
  });
