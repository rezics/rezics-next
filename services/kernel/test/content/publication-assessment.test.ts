import { describe, expect, test } from 'bun:test';
import {
  assessPublicationSignal,
  createPublicationClassifier,
  MAX_ASSESSMENT_TEXT_CHARS,
  readPublicationClassifierConfig,
  type PublicationAssessment,
} from '../../src/content/publication-assessment.ts';

const signal = { id: 'signal', boardId: 'board', threadId: 'thread', postId: 'post', revisionId: 'revision' };
const config = { endpoint: 'https://classifier.example/assess', token: 'test-token', model: 'model-a' };
const clock = () => new Date('2026-12-03T09:00:00Z');

describe('publication assessment', () => {
  test('requires complete trusted HTTPS configuration', () => {
    expect(readPublicationClassifierConfig({})).toBeNull();
    const env = {
      CONTENT_MODERATION_CLASSIFIER_URL: config.endpoint,
      CONTENT_MODERATION_CLASSIFIER_TOKEN: config.token,
      CONTENT_MODERATION_CLASSIFIER_MODEL: config.model,
    };
    expect(readPublicationClassifierConfig(env)).toEqual(config);
    expect(() => readPublicationClassifierConfig({ ...env, CONTENT_MODERATION_CLASSIFIER_TOKEN: undefined })).toThrow();
    expect(() =>
      readPublicationClassifierConfig({ ...env, CONTENT_MODERATION_CLASSIFIER_URL: 'http://host/' }),
    ).toThrow();
  });

  test('escalates a strict prediction with only bounded public text and stable delivery identity', async () => {
    const requests: Array<{ body: unknown; key: string | null }> = [];
    const stored: PublicationAssessment[] = [];
    const text = 'x'.repeat(MAX_ASSESSMENT_TEXT_CHARS - 1);
    const classify = createPublicationClassifier(config, async (request) => {
      expect(request.redirect).toBe('error');
      requests.push({ body: await request.json(), key: request.headers.get('idempotency-key') });
      return Response.json({ category: 'spam', confidence: 0.94 });
    });
    const ports = {
      classify,
      model: config.model,
      clock,
      readText: async () => `${text}😀tail`,
      stillCurrent: async () => true,
      save: async (_ref: typeof signal, assessment: PublicationAssessment) => {
        stored.push(assessment);
      },
    };
    await assessPublicationSignal(ports, signal);
    await assessPublicationSignal(ports, signal);
    expect(requests).toEqual(
      Array(2).fill({
        body: { policy: 'public-post-v1', model: config.model, text },
        key: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    );
    expect(requests[0]?.key).toBe(requests[1]?.key);
    expect(stored).toEqual(
      Array(2).fill({
        category: 'spam',
        confidence: 0.94,
        disposition: 'prioritize',
        model: config.model,
        policy: 'public-post-v1',
        assessedAt: clock().toISOString(),
      }),
    );
  });

  test('skips unadmitted input and discards results for a retired revision', async () => {
    let calls = 0;
    let saves = 0;
    const ports = {
      classify: async () => {
        calls++;
        return { category: 'threat', confidence: 1 } as const;
      },
      model: config.model,
      clock,
      readText: async () => null,
      stillCurrent: async () => false,
      save: async () => {
        saves++;
      },
    };
    await assessPublicationSignal(ports, signal);
    expect(calls).toBe(0);
    await assessPublicationSignal({ ...ports, readText: async () => 'original text' }, signal);
    expect(calls).toBe(1);
    expect(saves).toBe(0);
  });

  test('rejects oversized, malformed and action-bearing responses and bounds provider failures', async () => {
    const input = { text: 'visible text', requestKey: 'key' };
    for (const response of [
      Response.json({ category: 'spam', confidence: 1.01 }),
      Response.json({ category: 'none', confidence: 0.94, action: 'remove' }),
      new Response(' '.repeat(1_025), { headers: { 'content-type': 'application/json' } }),
      new Response('bad JSON', { headers: { 'content-type': 'application/json' } }),
      new Response(null, { status: 403 }),
    ]) {
      expect(await createPublicationClassifier(config, async () => response)(input)).toBeNull();
    }
    await expect(
      createPublicationClassifier(config, async () => new Response(null, { status: 503 }))(input),
    ).rejects.toThrow('Content moderation classifier temporarily unavailable');
  });
});
