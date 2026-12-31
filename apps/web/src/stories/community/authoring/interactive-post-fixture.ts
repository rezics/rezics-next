import type {
  InteractiveCall,
  InteractiveOperation,
  InteractiveRequest,
  InteractiveResponse,
  InteractiveSubmission,
  InteractiveUpload,
} from '@rezics/operations/interactive-post';
import { fromPlainText } from '@rezics/document';
import { interactiveCandidate, interactiveId } from '../../content/studio/studio-interactive-fixture';

export const destination = {
  threadId: interactiveId(301),
  postId: interactiveId(401),
  baseRevisionId: interactiveId(501),
};

export const opening = fromPlainText(
  'The eastern ferry crosses the channel in twelve minutes. The low tide closes the route to the outer islands.',
  'blocks',
  () => interactiveId(550),
);

export const presentation = {
  kind: 'web',
  version: 1,
  packageVersionId: interactiveId(201),
  byteCount: 1238,
} as const;

type Handlers = {
  [K in InteractiveOperation]?: (input: InteractiveRequest[K]) => Promise<InteractiveResponse[K]>;
};

/** The upload, local source checks and request shaping are real. Only the remote receipts live in memory. */
export function authorExample(interrupted = false): InteractiveCall {
  let sequence = 1;
  let version: InteractiveUpload = {
    target: { kind: 'edit', ...destination },
    state: 'sealed',
    nextIndex: 1,
    expiresAt: null,
    threadId: destination.threadId,
    packageVersionId: presentation.packageVersionId,
    source: interactiveCandidate().source,
    output: interactiveCandidate().output,
  };
  const chunks: InteractiveResponse['source'][] = [];
  let submitted: InteractiveSubmission | undefined;
  let lost = interrupted;

  async function existing() {
    if (version.packageVersionId !== presentation.packageVersionId || chunks.length) return;
    const { buildInteractiveWeb } = await import('@rezics/interactive-web');
    const built = await buildInteractiveWeb({
      html: '<button>Eastern ferry</button><output>12 min</output>',
      css: 'button { font: inherit }',
      js: 'document.querySelector("button").addEventListener("click", () => document.querySelector("output").value = "Low tide");',
    });
    version = { ...version, source: built.manifest.source, output: built.manifest.output };
    chunks.push({ index: 0, sha256: version.source.sha256, base64: built.source.toBase64() });
  }

  const handlers: Handlers = {
    async begin(input) {
      chunks.length = 0;
      version = {
        ...input,
        threadId: input.target.kind === 'opening' ? destination.threadId : input.target.threadId,
        packageVersionId: interactiveId(200 + ++sequence),
        state: 'uploading',
        nextIndex: 0,
        expiresAt: null,
      };
      return version;
    },
    async append({ index, sha256, base64 }) {
      if (index !== version.nextIndex) throw new Error('Duplicate or skipped part');
      chunks.push({ index, sha256, base64 });
      version = { ...version, nextIndex: index + 1 };
      if (lost) {
        lost = false;
        throw new Error('Lost part acknowledgement');
      }
      return version;
    },
    async status() {
      await existing();
      return version;
    },
    async uploads() {
      return { items: sequence === 1 || version.state === 'cancelled' ? [] : [version], next: null };
    },
    async seal() {
      version = { ...version, state: 'sealed' };
      return version;
    },
    async cancel() {
      version = { ...version, state: 'cancelled' };
      return version;
    },
    async source({ index }) {
      await existing();
      return chunks[index]!;
    },
    async submit(input) {
      submitted = {
        ...interactiveCandidate('pending', ++sequence),
        ...input,
        source: version.source,
        output: version.output,
        title: input.title ?? null,
        threadId: version.threadId,
      };
      return submitted;
    },
    async inspect({ approvalId }) {
      if (submitted?.approvalId !== approvalId) throw new Error('Unknown submission');
      if (submitted.state === 'pending') submitted = { ...submitted, state: 'approved', version: 2 };
      return submitted;
    },
    async withdraw({ approvalId, expectedVersion }) {
      if (submitted?.approvalId !== approvalId || submitted.version !== expectedVersion)
        throw new Error('Stale review');
      submitted = { ...submitted, state: 'withdrawn', version: expectedVersion + 1 };
      return submitted;
    },
  };
  return async (operation, input, options) => {
    options?.signal?.throwIfAborted();
    const handle = handlers[operation];
    if (!handle) throw new Error('Unexpected interactive submission operation');
    return handle(input);
  };
}
