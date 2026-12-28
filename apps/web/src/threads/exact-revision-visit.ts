import type { QueryClient } from '@tanstack/react-query';
import type { ReadCredentialMode } from '../reader/lifetime/contract';
import { isPlatformClosedError } from '../kernel/platform-closed';
import type { ExactRevisionIdentity, ExactRevisionState } from './exact-revision';
import {
  createHistoricalReadBinding,
  historicalActualMatches,
  historicalBindingCurrent,
  historicalReaderSource,
  historicalSessionReaderReady,
  sameHistoricalReadBinding,
  type HistoricalReadBinding,
  type HistoricalReadEnvelope,
  type HistoricalReadProvenance,
} from './historical-reader-provenance';

export type ExactRevisionVisit = {
  admission: {
    id: string;
    identity: ExactRevisionIdentity;
    locale: string;
    credentialMode: ReadCredentialMode;
    binding: HistoricalReadBinding;
  };
  page: ExactRevisionState;
  provenance: HistoricalReadProvenance;
};

let visitSequence = 0;

function validProvenance(value: unknown): value is HistoricalReadProvenance {
  if (!value || typeof value !== 'object') return false;
  const provenance = value as Partial<HistoricalReadProvenance>;
  const actual = provenance.actualReader;
  return (
    !!provenance.binding &&
    !!actual &&
    (actual.credentialMode === 'anonymous' || actual.credentialMode === 'session') &&
    (actual.subject === null || typeof actual.subject === 'string') &&
    typeof actual.complete === 'boolean' &&
    Number.isSafeInteger(provenance.responseGeneration) &&
    (provenance.responseGeneration ?? 0) > 0
  );
}

export function unavailableForProvenance(): ExactRevisionState {
  return { state: 'unavailable', status: 404 };
}

/** Capture the browser/server observation before the one original exact read and keep it on the wire. */
export async function readExactRevisionVisit(
  client: QueryClient,
  identity: ExactRevisionIdentity,
  locale: string,
  credentialMode: ReadCredentialMode,
  read: (binding: HistoricalReadBinding) => Promise<HistoricalReadEnvelope<ExactRevisionState>>,
): Promise<ExactRevisionVisit> {
  const source = historicalReaderSource(client);
  const sourceAtStart = source.read();
  const binding = createHistoricalReadBinding(
    source,
    { kind: 'exact-revision', ...identity, locale, credentialMode },
    ++visitSequence,
    0,
    1,
  );
  const admission = {
    id: binding.id,
    identity: { ...identity },
    locale,
    credentialMode,
    binding,
  };

  // Let the queued route read observe replacement/removal before it can reach the BFF.
  await Promise.resolve();
  if (
    !historicalBindingCurrent(source, binding) ||
    (credentialMode === 'session' && !historicalSessionReaderReady(sourceAtStart))
  ) {
    return {
      admission,
      page: { state: 'loading' },
      provenance: {
        binding,
        actualReader: { credentialMode: 'anonymous', subject: null, complete: false },
        responseGeneration: 0,
      },
    };
  }

  let result: HistoricalReadEnvelope<ExactRevisionState>;
  try {
    result = await read(binding);
  } catch (error) {
    if (isPlatformClosedError(error)) throw error;
    return {
      admission,
      page: { state: 'problem', status: 503, code: null },
      provenance: {
        binding,
        actualReader: { credentialMode: 'anonymous', subject: null, complete: false },
        responseGeneration: 0,
      },
    };
  }

  const provenance = validProvenance(result?.provenance) ? result.provenance : undefined;
  const bindingMatches = provenance !== undefined && sameHistoricalReadBinding(binding, provenance.binding);
  const actualMatches = bindingMatches && historicalActualMatches(binding, provenance.actualReader);
  const observationMatches = actualMatches && historicalBindingCurrent(source, binding, provenance.actualReader);
  return {
    admission,
    page: observationMatches
      ? result.data
      : bindingMatches && actualMatches
        ? { state: 'loading' }
        : unavailableForProvenance(),
    provenance: provenance ?? {
      binding,
      actualReader: { credentialMode: 'anonymous', subject: null, complete: false },
      responseGeneration: 0,
    },
  };
}
