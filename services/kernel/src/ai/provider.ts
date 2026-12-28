import { parseStrictJson } from '../http/strict-json.ts';

type Invocation = {
  model: string;
  prompt: string;
  maxInputTokens: number;
  maxOutputTokens: number;
  signal: AbortSignal;
  requestId: string;
};

type Outcome =
  | { kind: 'verified'; inputTokens: number; outputTokens: number; text: string | null }
  | { kind: 'failed' }
  | { kind: 'uncertain' };

export type InferenceProvider = (input: Invocation) => Promise<Outcome>;

const endpoint = 'https://api.openai.com/v1/responses';
const requestBytes = 1024 * 1024;
const responseBytes = 512 * 1024;
const rejectionTypes = new Set([
  'invalid_request_error',
  'authentication_error',
  'permission_error',
  'rate_limit_error',
  'rate_limit_exceeded',
  'insufficient_quota',
]);

// Reserve one token per byte of the escaped input plus room for our fixed JSON fields
// and provider framing. This is an admission bound. Only provider usage settles it.
export function inputTokenCeiling(prompt: string): number {
  return Buffer.byteLength(JSON.stringify(prompt)) + 512;
}

export function supportsInferenceModel(model: string, maxOutputTokens: number) {
  return (
    model.length <= 80 &&
    /^[a-zA-Z0-9][a-zA-Z0-9.-]*-\d{4}-\d{2}-\d{2}$/.test(model) &&
    Number.isSafeInteger(maxOutputTokens) &&
    maxOutputTokens >= 16 &&
    maxOutputTokens <= 32_768
  );
}

export function validProviderKey(apiKey: string) {
  return /^[\x21-\x7e]{1,4096}$/.test(apiKey);
}

function requestBody({ model, prompt, maxInputTokens, maxOutputTokens, requestId }: Invocation) {
  if (
    !supportsInferenceModel(model, maxOutputTokens) ||
    !/^[\x21-\x7e]{1,512}$/.test(requestId) ||
    prompt.length > requestBytes ||
    !prompt.isWellFormed() ||
    !/json/i.test(prompt) ||
    !Number.isSafeInteger(maxInputTokens) ||
    maxInputTokens < inputTokenCeiling(prompt)
  )
    return null;
  const body = JSON.stringify({
    model,
    input: prompt,
    max_output_tokens: maxOutputTokens,
    text: { format: { type: 'json_object' } },
    service_tier: 'default',
    store: false,
    stream: false,
    truncation: 'disabled',
    tools: [],
  });
  return Buffer.byteLength(body) <= requestBytes ? body : null;
}

async function readPayload(response: Response, signal: AbortSignal): Promise<unknown> {
  const length = response.headers.get('content-length');
  if (
    response.redirected ||
    (response.url && response.url !== endpoint) ||
    !response.body ||
    response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json' ||
    (length !== null && (!/^\d+$/.test(length) || Number(length) > responseBytes))
  ) {
    void response.body?.cancel().catch(() => {});
    return null;
  }

  const reader = response.body.getReader();
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener('abort', cancel, { once: true });
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (!value.byteLength || size > responseBytes) return null;
      text += decoder.decode(value, { stream: true });
    }
    if (signal.aborted || (length !== null && !response.headers.has('content-encoding') && Number(length) !== size))
      return null;
    return parseStrictJson(text + decoder.decode());
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function completedText(payload: Record<string, unknown>, apiKey: string): string | null {
  if (
    payload.status !== 'completed' ||
    payload.error != null ||
    payload.incomplete_details != null ||
    !Array.isArray(payload.output)
  )
    return null;
  let text: string | null = null;
  for (const item of payload.output) {
    if (!record(item)) return null;
    if (item.type === 'reasoning') continue;
    if (
      item.type !== 'message' ||
      item.role !== 'assistant' ||
      item.status !== 'completed' ||
      !Array.isArray(item.content) ||
      item.content.length !== 1 ||
      text !== null
    )
      return null;
    const part: unknown = item.content[0];
    if (!record(part) || part.type !== 'output_text' || typeof part.text !== 'string') return null;
    text = part.text;
  }
  if (!text || !text.isWellFormed() || text.includes(apiKey)) return null;
  try {
    return record(parseStrictJson(text)) ? text : null;
  } catch {
    return null;
  }
}

function count(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= limit;
}

function outcome(status: number, payload: unknown, input: Invocation, apiKey: string): Outcome {
  if (!record(payload)) return { kind: 'uncertain' };
  if (status !== 200) {
    // A rejection before inference can release the reservation. A gateway failure cannot.
    if (
      [400, 401, 403, 404, 429].includes(status) &&
      record(payload.error) &&
      typeof payload.error.type === 'string' &&
      rejectionTypes.has(payload.error.type) &&
      !('usage' in payload || 'output' in payload || 'status' in payload)
    )
      return { kind: 'failed' };
    return { kind: 'uncertain' };
  }
  if (
    payload.object !== 'response' ||
    payload.model !== input.model ||
    (payload.service_tier != null && payload.service_tier !== 'default') ||
    typeof payload.status !== 'string' ||
    !['completed', 'incomplete', 'cancelled', 'failed'].includes(payload.status) ||
    !record(payload.usage)
  )
    return { kind: 'uncertain' };

  const {
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    total_tokens: total,
    input_tokens_details: inputDetails,
    output_tokens_details: outputDetails,
  } = payload.usage;
  if (
    !count(inputTokens, input.maxInputTokens) ||
    !count(outputTokens, input.maxOutputTokens) ||
    (inputDetails != null && (!record(inputDetails) || !count(inputDetails.cached_tokens, inputTokens))) ||
    (outputDetails != null && (!record(outputDetails) || !count(outputDetails.reasoning_tokens, outputTokens))) ||
    total !== inputTokens + outputTokens
  )
    return { kind: 'uncertain' };
  if (
    total === 0 &&
    (payload.status === 'failed' || payload.status === 'cancelled') &&
    Array.isArray(payload.output) &&
    payload.output.length === 0
  )
    return { kind: 'failed' };
  if (!inputTokens) return { kind: 'uncertain' };
  return { kind: 'verified', inputTokens, outputTokens, text: outputTokens ? completedText(payload, apiKey) : null };
}

export function openAIProvider(apiKey: string, transport: typeof fetch = fetch): InferenceProvider {
  return async (input) => {
    if (input.signal.aborted || !validProviderKey(apiKey)) return { kind: 'failed' };
    const body = requestBody(input);
    if (!body) return { kind: 'failed' };
    const signal = AbortSignal.any([input.signal, AbortSignal.timeout(30_000)]);
    try {
      const response = await transport(endpoint, {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + apiKey,
          'content-type': 'application/json',
          'x-client-request-id': input.requestId,
        },
        redirect: 'error',
        credentials: 'omit',
        body,
        signal,
      });
      return outcome(response.status, await readPayload(response, signal), input, apiKey);
    } catch {
      // A timeout, disconnect or unreadable receipt after dispatch may still have incurred usage.
      return { kind: 'uncertain' };
    }
  };
}
