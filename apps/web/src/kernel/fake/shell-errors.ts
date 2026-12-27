import type { KernelRecording } from '../fake';

export const shellErrorOfferId = '0192f3a0-6c1e-7b2a-a001-000000000099';
type Outcome = 'unavailable' | 'still-unavailable' | 'closed' | 'missing';
let outcome: Outcome = 'unavailable';
let reads = 0;

export function selectShellErrorStory(value: Outcome) {
  outcome = value;
  reads = 0;
}
export function shellErrorReads() {
  return reads;
}

// A successful retry falls through to the ordinary public offer fixture.
export function shellOfferFailure(): KernelRecording | undefined {
  reads++;
  if (outcome === 'closed')
    return {
      status: 403,
      headers: { 'content-type': 'application/problem+json' },
      __responseBody: {
        type: 'https://rezics.com/problems/platform_closed',
        title: 'Platform Closed',
        status: 403,
        code: 'platform_closed',
        retryable: false,
        effect_status: 'not_applicable',
        request_id: 'story-shell-closed',
      },
    };
  if (outcome === 'missing') return { status: 404, code: 'not_found' };
  if (reads === 1 || outcome === 'still-unavailable')
    return { status: 503, headers: { 'retry-after': '1' }, code: 'dependency_unavailable' };
}
