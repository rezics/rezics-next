import { createHash } from 'node:crypto';

export const PUBLICATION_ASSESSMENT_POLICY = 'public-post-v1';
export const MAX_ASSESSMENT_TEXT_CHARS = 4_000;
const MAX_RESPONSE_BYTES = 1_024;
const CLASSIFIER_TIMEOUT_MS = 5_000;

export const PUBLICATION_ASSESSMENT_CATEGORIES = ['none', 'spam', 'harassment', 'threat', 'other'] as const;
export const PUBLICATION_ASSESSMENT_DISPOSITIONS = ['no_change', 'review', 'prioritize'] as const;
type Category = (typeof PUBLICATION_ASSESSMENT_CATEGORIES)[number];
type Disposition = (typeof PUBLICATION_ASSESSMENT_DISPOSITIONS)[number];

export type PublicationAssessment = Readonly<{
  category: Category;
  confidence: number;
  disposition: Disposition;
  model: string;
  policy: typeof PUBLICATION_ASSESSMENT_POLICY;
  assessedAt: string;
}>;

export type PublicationAssessmentSignal = Readonly<{
  id: string;
  boardId: string;
  postId: string;
  threadId: string;
  revisionId: string;
}>;

type ClassifierInput = Readonly<{ text: string; requestKey: string }>;
type ClassifierOutput = Readonly<{ category: Category; confidence: number }>;
type ClassifierFetch = (request: Request) => Promise<Response>;
type ClassifierConfig = Readonly<{ endpoint: string; token: string; model: string }>;

export function readPublicationClassifierConfig(
  env: Readonly<Record<string, string | undefined>>,
): ClassifierConfig | null {
  const endpoint = env.CONTENT_MODERATION_CLASSIFIER_URL;
  const token = env.CONTENT_MODERATION_CLASSIFIER_TOKEN;
  const model = env.CONTENT_MODERATION_CLASSIFIER_MODEL;
  if (endpoint === undefined && token === undefined && model === undefined) return null;
  const url = URL.parse(endpoint ?? '');
  if (
    !url ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hash ||
    !token ||
    !/^[!-~]{1,4096}$/.test(token) ||
    !model ||
    !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(model)
  ) {
    throw new Error('Invalid Content moderation classifier configuration');
  }
  return { endpoint: url.href, token, model };
}

function parseClassification(value: unknown): ClassifierOutput | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value) || Object.keys(value).length !== 2)
    return null;
  const { category, confidence } = value as Record<string, unknown>;
  if (
    !PUBLICATION_ASSESSMENT_CATEGORIES.some((allowed) => allowed === category) ||
    typeof confidence !== 'number' ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 1
  )
    return null;
  return { category: category as Category, confidence };
}

async function readClassification(response: Response): Promise<ClassifierOutput | null> {
  if (response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json') {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(MAX_RESPONSE_BYTES);
  let length = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      if (next.value.length > bytes.length - length) {
        await reader.cancel();
        return null;
      }
      bytes.set(next.value, length);
      length += next.value.length;
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return parseClassification(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length))));
  } catch {
    return null;
  }
}

export function createPublicationClassifier(config: ClassifierConfig, fetch: ClassifierFetch) {
  return async ({ text, requestKey }: ClassifierInput): Promise<ClassifierOutput | null> => {
    try {
      const response = await fetch(
        new Request(config.endpoint, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(CLASSIFIER_TIMEOUT_MS),
          headers: {
            authorization: `Bearer ${config.token}`,
            'content-type': 'application/json',
            'idempotency-key': requestKey,
          },
          body: JSON.stringify({ policy: PUBLICATION_ASSESSMENT_POLICY, model: config.model, text }),
        }),
      );
      if (response.ok) return await readClassification(response);
      await response.body?.cancel();
      if (response.status !== 408 && response.status !== 429 && response.status < 500) return null;
    } catch {
      // Keep provider URLs, credentials and returned content out of durable errors.
    }
    throw new Error('Content moderation classifier temporarily unavailable');
  };
}

type AssessmentPorts = Readonly<{
  readText: (signal: PublicationAssessmentSignal) => Promise<string | null>;
  stillCurrent: (signal: PublicationAssessmentSignal) => Promise<boolean>;
  save: (signal: PublicationAssessmentSignal, assessment: PublicationAssessment) => Promise<void>;
  classify: (input: ClassifierInput) => Promise<ClassifierOutput | null>;
  model: string;
  clock: () => Date;
}>;

function dispositionOf({ category, confidence }: ClassifierOutput): Disposition {
  if (category === 'none' || confidence < 0.6) return 'no_change';
  if (category !== 'other' && confidence >= 0.9) return 'prioritize';
  return 'review';
}

export async function assessPublicationSignal(
  ports: AssessmentPorts,
  signal: PublicationAssessmentSignal,
): Promise<void> {
  const text = (await ports.readText(signal))?.trim();
  if (!text) return;
  const requestKey = createHash('sha256')
    .update(JSON.stringify([PUBLICATION_ASSESSMENT_POLICY, ports.model, signal.id, signal.revisionId]))
    .digest('hex');
  // Slice at a code-point boundary; the tail may contain half a surrogate pair.
  const end = MAX_ASSESSMENT_TEXT_CHARS;
  const last = text.charCodeAt(end - 1);
  const limited = text.slice(0, last >= 0xd800 && last <= 0xdbff ? end - 1 : end);
  const result = await ports.classify({ text: limited, requestKey });
  if (!result || !(await ports.stillCurrent(signal))) return;
  await ports.save(signal, {
    ...result,
    disposition: dispositionOf(result),
    model: ports.model,
    policy: PUBLICATION_ASSESSMENT_POLICY,
    assessedAt: ports.clock().toISOString(),
  });
}
