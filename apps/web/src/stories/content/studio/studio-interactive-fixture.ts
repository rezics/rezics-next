import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import { fromPlainText, parseDocument } from '@rezics/document';
import {
  INTERACTIVE_PAGE_SIZE,
  type InteractiveCall,
  type InteractiveOperation,
  type InteractiveRequest,
  type InteractiveResponse,
  type InteractiveSubmission,
  type InteractiveSummary,
} from '@rezics/operations/interactive-post';

import owned from '../../../kernel/recorded/thread-owned.json';

export const interactiveId = (value: number) => '0192f3a0-6c1e-8b2a-9d4e-' + String(value).padStart(12, '0');
const text =
  'The first ferry leaves at sunrise. Select a crossing to see how the tide changes the journey. At low tide, the boat takes the deeper eastern channel and arrives twelve minutes later.';
const titles = [
  'Crossing the bay at low tide',
  'Reading the harbour lights',
  'Reading the harbour lights',
  '沿岸の渡し船と季節風',
  'A guide to the winter anchorage',
  'Reading an old tide table',
  'What can we hear under the pier?',
  'Harbour signals in the fog',
  'Three paths to the lighthouse',
  'Sailing by the stars',
  'Following the eelgrass beds',
  'The route of the last mail boat',
  'Turning a ferry into a floating library',
  'An atlas of lost islands',
  'Two hundred years of changing shorelines',
  'Night trains to the ferry terminal',
  'Sunrise on the outer islands',
];

export function interactiveCandidate(
  state: InteractiveSubmission['state'] = 'pending',
  index = 1,
): InteractiveSubmission {
  const published = state === 'published' || state === 'suspended';
  const now = '2026-12-20T11:00:00Z';
  return {
    approvalId: interactiveId(index),
    authorId: interactiveId(32),
    packageVersionId: interactiveId(200 + index),
    threadId: interactiveId(300 + index),
    placeId: PAGE_GLOBAL_CONTEXT,
    title: titles[index - 1] ?? titles[0]!,
    state,
    version: state === 'pending' ? 1 : 2,
    reason:
      state === 'approved'
        ? 'Text and interactive routes agree.'
        : state === 'rejected'
          ? 'Include the eastern route in the text version.'
          : null,
    postId: published ? interactiveId(400 + index) : null,
    revisionId: published ? interactiveId(500 + index) : null,
    source: { byteCount: 2386, sha256: '4'.repeat(64) },
    output: { byteCount: 1238, sha256: '1'.repeat(64) },
    createdAt: now,
    updatedAt: now,
    target: { kind: 'opening', placeId: PAGE_GLOBAL_CONTEXT, idempotencyKey: interactiveId(90 + index) },
    body: fromPlainText(text, 'text', () => interactiveId(600 + index)),
    excerpt: text.slice(0, 160),
    licence: 'CC-BY-4.0',
  };
}

function summary({
  target: _target,
  body: _body,
  licence: _licence,
  mediaIds: _mediaIds,
  coverImageId: _coverImageId,
  earlier: _earlier,
  ...row
}: InteractiveSubmission): InteractiveSummary {
  return row;
}

type Handlers = {
  [K in InteractiveOperation]?: (
    input: InteractiveRequest[K],
    options?: Parameters<InteractiveCall>[2],
  ) => Promise<InteractiveResponse[K]>;
};

type ExampleMode = 'interrupted' | 'conflict' | 'denied' | 'rollback';
export const studioAccount = (mode?: ExampleMode) => (mode === 'rollback' ? owned.thread.authorId : interactiveId(32));

export function interactiveExample(mode?: ExampleMode): InteractiveCall {
  const account = studioAccount(mode);
  const queue = titles.map((_, index) => ({
    ...interactiveCandidate('pending', index + 1),
    authorId: interactiveId(62),
  }));
  const coverImageId = interactiveId(700);
  const photo = queue[0]!;
  const prose = parseDocument(photo.body);
  photo.coverImageId = coverImageId;
  photo.mediaIds = [coverImageId];
  photo.body = parseDocument({
    ...prose,
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        ...prose.doc.content!,
        { type: 'image', attrs: { id: 'harbour', src: coverImageId, alt: 'The eastern channel at sunrise' } },
      ],
    },
  });
  const published = { ...interactiveCandidate('published', 18), authorId: interactiveId(62) };
  const items = [
    ...queue,
    published,
    interactiveCandidate('approved', 21),
    interactiveCandidate('rejected', 22),
    interactiveCandidate('pending', 23),
  ];
  if (mode === 'rollback') {
    const older = 'Water the seedlings when the topsoil dries. Check again in three days.';
    items.push({
      ...interactiveCandidate('published', 24),
      authorId: account,
      threadId: owned.thread.id,
      postId: owned.thread.firstPost.id,
      title: 'Baobab seedlings in the dry season',
      earlier: true,
      excerpt: older,
      body: fromPlainText(older),
      licence: owned.thread.licence,
    });
  }
  const local = import('@rezics/interactive-web').then(async ({ buildInteractiveWeb }) => {
    const bundle = await buildInteractiveWeb(
      mode === 'rollback'
        ? {
            html: '<label><input type="checkbox">The topsoil is dry</label><output>Check moisture</output>',
            js: 'document.querySelector("input").onchange = e => document.querySelector("output").value = e.target.checked ? "Water now" : "Check in three days";',
          }
        : {
            html: '<button id="crossing">Eastern channel</button><output id="minutes">12</output>',
            css: 'button { font: inherit }',
            js: 'document.querySelector("#crossing").onclick = () => document.querySelector("#minutes").value = "12";',
          },
    );
    for (const item of items) {
      item.source = bundle.manifest.source;
      item.output = bundle.manifest.output;
    }
    return bundle;
  });
  let lost: { key: string; reason: string; value: InteractiveSummary } | undefined;
  function get(id: string) {
    const item = items.find((entry) => entry.approvalId === id);
    if (!item || mode === 'denied') throw { status: 403 };
    return item;
  }
  const handlers: Handlers = {
    async list({ role, state, cursor }) {
      await local;
      const filtered = items.filter(
        (entry) =>
          (!state || entry.state === state) &&
          (role === 'reviewer' ? entry.authorId !== account : entry.authorId === account),
      );
      if (cursor === 'sparse') return { items: [], next: 'last' };
      const offset = cursor === 'last' ? INTERACTIVE_PAGE_SIZE : 0;
      return {
        items: filtered.slice(offset, offset + INTERACTIVE_PAGE_SIZE).map(summary),
        next: filtered.length > offset + INTERACTIVE_PAGE_SIZE ? 'sparse' : null,
      };
    },
    async inspect({ approvalId, role }) {
      await local;
      const item = get(approvalId);
      return role === 'reviewer' ? { ...item, target: { kind: 'opening', placeId: item.placeId } } : { ...item };
    },
    async status({ packageVersionId }) {
      await local;
      const item = items.find((entry) => entry.packageVersionId === packageVersionId);
      if (!item || item.authorId !== account || !('idempotencyKey' in item.target)) throw { status: 404 };
      return {
        packageVersionId,
        target: item.target,
        threadId: item.threadId,
        state: 'sealed',
        nextIndex: 1,
        source: item.source,
        output: item.output,
        expiresAt: null,
      };
    },
    async source(request) {
      const { source, manifest } = await local;
      if (request.index !== 0) throw { status: 404 };
      if (request.purpose === 'review') get(request.approvalId);
      return { index: 0, base64: source.toBase64(), sha256: manifest.source.sha256 };
    },
    async decide({ approvalId, expectedVersion, decision, reason }, options) {
      const item = get(approvalId);
      const key = options?.idempotencyKey;
      if (!key || item.authorId === account || !reason.trim()) throw { status: 403 };
      if (lost?.key === key && lost.reason === reason) return lost.value;
      if (mode === 'conflict') {
        item.state = 'rejected';
        item.reason = 'Returned for corrections by another reviewer.';
        item.version++;
      }
      if (item.version !== expectedVersion) throw { status: 409 };
      item.state = ({ approve: 'approved', reject: 'rejected', suspend: 'suspended', restore: 'published' } as const)[
        decision
      ];
      item.reason = reason;
      item.version++;
      if (mode === 'interrupted' && !lost) {
        lost = { key, reason, value: summary(item) };
        throw { status: 503 };
      }
      return summary(item);
    },
    async withdraw({ approvalId, expectedVersion }) {
      const item = get(approvalId);
      if (item.version !== expectedVersion || item.authorId !== account) throw { status: 409 };
      item.version++;
      item.state = 'withdrawn';
      item.reason = null;
      return summary(item);
    },
  };
  return async (operation, input, options) => {
    options?.signal?.throwIfAborted();
    const handle = handlers[operation];
    if (!handle) throw new Error('Unsupported example operation');
    return handle(input, options);
  };
}
