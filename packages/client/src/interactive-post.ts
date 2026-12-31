import { parseDocument } from '@rezics/document';
import {
  INTERACTIVE_CHUNK_BYTES,
  interactiveOperations,
  interactiveSchemas,
  type InteractiveCall,
  type InteractiveLaunch,
  type InteractiveOperation,
  type InteractiveRequest,
  type InteractiveResponse,
  type InteractiveSubmission,
  type InteractiveTarget,
  type InteractiveUpload,
} from '@rezics/operations/interactive-post';
import { Value } from 'typebox/value';
import type { KernelClient, ReadingPageResponse } from './index.ts';
import { decodeKernelFailure, type KernelFailure } from './problem.ts';

export { interactiveOperations };
export type {
  InteractiveCall,
  InteractiveOperation,
  InteractiveRequest,
  InteractiveResponse,
  InteractiveSubmission,
  InteractiveTarget,
  InteractiveUpload,
} from '@rezics/operations/interactive-post';

const schemas = interactiveSchemas();

export class InteractivePostError extends Error {
  constructor(
    readonly status: number | null,
    readonly code: string,
    readonly failure?: KernelFailure,
  ) {
    super(code);
    this.name = 'InteractivePostError';
  }
}

function result<T>(response: { status: number; data: T | null }): T {
  if (response.status >= 200 && response.status < 300 && response.data != null) return response.data;
  const failure = decodeKernelFailure(response);
  throw new InteractivePostError(
    failure.status,
    failure.kind === 'problem' ? failure.problem.code : failure.kind,
    failure,
  );
}

function fetchOptions(signal?: AbortSignal) {
  signal?.throwIfAborted();
  return { cache: 'no-store', redirect: 'error', ...(signal && { signal }) } as const;
}

function commandHeaders(key?: string) {
  if (!key?.trim() || !/^[\x20-\x7e]{1,255}$/.test(key)) throw new InteractivePostError(400, 'invalid_idempotency_key');
  return { 'idempotency-key': JSON.stringify(key) };
}

/** Admission and launch belong exclusively to the sandbox transport. */
export function createInteractiveClient(client: Pick<KernelClient, 'interactive-posts'>): InteractiveCall {
  return async <K extends InteractiveOperation>(
    op: K,
    input: InteractiveRequest[K],
    options?: Parameters<InteractiveCall>[2],
  ): Promise<InteractiveResponse[K]> => {
    if (!Object.hasOwn(interactiveOperations, op) || !Value.Check(schemas.requests[op], input))
      throw new InteractivePostError(400, 'invalid_interactive_request');
    const config = {
      fetch: fetchOptions(options?.signal),
      ...(interactiveOperations[op] === 'write' && { headers: commandHeaders(options?.idempotencyKey) }),
    };
    // Eden's union of endpoints loses the correlation between the selected operation and its request.
    const endpoint = client['interactive-posts'][op] as unknown as {
      post(body: InteractiveRequest[K], options: typeof config): Promise<{ status: number; data: unknown }>;
    };
    const response = result(await endpoint.post(input, config));
    if (!Value.Check(schemas.responses[op], response))
      throw new InteractivePostError(502, 'unexpected_interactive_receipt');
    return response as InteractiveResponse[K];
  };
}

type PreparedPackage = {
  source: Uint8Array<ArrayBuffer>;
  output: Uint8Array<ArrayBuffer>;
  manifest: Pick<InteractiveRequest['begin'], 'source' | 'output'>;
};

export type InteractiveUploadOptions = {
  target: InteractiveTarget;
  key: string;
  resume?: string | undefined;
  signal?: AbortSignal | undefined;
  onProgress?: (bytes: number, upload: InteractiveUpload) => void;
};

async function digest(bytes: Uint8Array<ArrayBuffer>) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).toHex();
}

/** Upload the canonical source ZIP only. The server rebuilds it and compares the intended output digest. */
export async function uploadInteractive(
  call: InteractiveCall,
  prepared: PreparedPackage,
  { target, key, resume, signal, onProgress }: InteractiveUploadOptions,
): Promise<InteractiveUpload> {
  signal?.throwIfAborted();
  const { source, output } = prepared.manifest;
  const request = { target, source, output };
  if (
    !Value.Check(schemas.requests.begin, request) ||
    prepared.source.length !== source.byteCount ||
    prepared.output.length !== output.byteCount ||
    (await digest(prepared.source)) !== source.sha256 ||
    (await digest(prepared.output)) !== output.sha256
  )
    throw new InteractivePostError(422, 'invalid_interactive_package');

  const options = signal ? { signal } : {};
  signal?.throwIfAborted();
  let upload =
    resume !== undefined
      ? await call('status', { packageVersionId: resume }, options)
      : await call('begin', request, { ...options, idempotencyKey: key });
  const { packageVersionId, threadId } = upload;
  const count = Math.ceil(source.byteCount / INTERACTIVE_CHUNK_BYTES);

  function progress() {
    if (
      !Value.Check(schemas.responses.status, upload) ||
      upload.packageVersionId !== (resume ?? packageVersionId) ||
      upload.threadId !== threadId ||
      !Value.Equal(target, upload.target) ||
      (target.kind !== 'opening' && threadId !== target.threadId) ||
      upload.state === 'cancelled' ||
      !Value.Equal(source, upload.source) ||
      !Value.Equal(output, upload.output) ||
      upload.nextIndex > count ||
      (upload.state === 'sealed' && upload.nextIndex !== count)
    )
      throw new InteractivePostError(409, 'interactive_upload_mismatch');
    onProgress?.(Math.min(source.byteCount, upload.nextIndex * INTERACTIVE_CHUNK_BYTES), upload);
    signal?.throwIfAborted();
  }
  progress();
  while (upload.nextIndex < count) {
    const index = upload.nextIndex;
    const start = index * INTERACTIVE_CHUNK_BYTES;
    const part = prepared.source.subarray(start, start + INTERACTIVE_CHUNK_BYTES);
    const sha256 = await digest(part);
    signal?.throwIfAborted();
    upload = await call(
      'append',
      { packageVersionId, index, base64: part.toBase64(), sha256 },
      { ...options, idempotencyKey: packageVersionId + '-part-' + index },
    );
    if (upload.nextIndex <= index) throw new InteractivePostError(409, 'unexpected_interactive_progress');
    progress();
  }
  if (upload.state !== 'sealed') {
    upload = await call('seal', { packageVersionId }, { ...options, idempotencyKey: packageVersionId + '-seal' });
    if (upload.state !== 'sealed') throw new InteractivePostError(409, 'unconfirmed_interactive_package');
    progress();
  }
  return upload;
}

/** A verified private archive for inspection. Keep it inert and never publish a source URL. */
export async function downloadInteractiveSource(
  call: InteractiveCall,
  locator: Exclude<InteractiveLaunch, { purpose: 'read' }>,
  expected: InteractiveUpload['source'],
  { signal }: { signal?: AbortSignal | undefined } = {},
): Promise<Uint8Array<ArrayBuffer>> {
  if (!Value.Check(schemas.responses.status.properties.source, expected))
    throw new InteractivePostError(422, 'invalid_interactive_source');
  const bytes = new Uint8Array(expected.byteCount);
  for (let offset = 0, index = 0; offset < bytes.length; offset += INTERACTIVE_CHUNK_BYTES, index++) {
    signal?.throwIfAborted();
    const reply = await call('source', { ...locator, index }, signal ? { signal } : {});
    signal?.throwIfAborted();
    const size = Math.min(bytes.length - offset, INTERACTIVE_CHUNK_BYTES);
    if (reply.index !== index || reply.base64.length !== 4 * Math.ceil(size / 3))
      throw new InteractivePostError(422, 'invalid_interactive_chunk');
    let part;
    try {
      part = Uint8Array.fromBase64(reply.base64, { lastChunkHandling: 'strict' });
    } catch {
      throw new InteractivePostError(422, 'invalid_interactive_chunk');
    }
    if (part.length !== size || (await digest(part)) !== reply.sha256)
      throw new InteractivePostError(422, 'invalid_interactive_chunk');
    bytes.set(part, offset);
  }
  if ((await digest(bytes)) !== expected.sha256) throw new InteractivePostError(422, 'interactive_source_mismatch');
  signal?.throwIfAborted();
  return bytes;
}

type PostClient = Pick<KernelClient, 'interactive-posts' | 'threads' | 'posts'>;
type WriteOptions = { key: string; signal?: AbortSignal };
type Pair = Omit<InteractiveRequest['submit'], 'target' | 'title'> &
  Pick<InteractiveSubmission, 'target' | 'title' | 'threadId' | 'output'>;
export type InteractivePostIdentity = {
  packageVersionId: string;
  threadId: string;
  postId: string;
  revisionId: string;
};
export type InteractiveReceipt = InteractivePostIdentity & { approvalId: string };

/** A Post was already acknowledged. Preserve these IDs even when a later disclosure check fails. */
export class InteractiveReadbackError extends Error {
  constructor(
    readonly receipt: InteractivePostIdentity & { approvalId?: string },
    cause: unknown,
  ) {
    super('interactive_readback_failed', { cause });
    this.name = 'InteractiveReadbackError';
  }
}

/** Save a new opening or reply, or revise a private draft. Never publish through this command. */
export async function saveInteractiveDraft(
  client: PostClient,
  input: InteractiveRequest['submit'],
  options: WriteOptions,
): Promise<InteractivePostIdentity> {
  if (!Value.Check(schemas.requests.submit, input)) throw new InteractivePostError(400, 'invalid_interactive_request');
  const { packageVersionId, target } = input;
  const call = createInteractiveClient(client);
  const status = await call('status', { packageVersionId }, options.signal ? { signal: options.signal } : {});
  if (
    status.packageVersionId !== packageVersionId ||
    status.state !== 'sealed' ||
    (target.kind !== 'edit' && !Value.Equal(target, status.target))
  )
    throw new InteractivePostError(409, 'interactive_upload_mismatch');
  return writePair(
    client,
    {
      action: 'draft',
      pair: { ...input, title: input.title ?? null, threadId: status.threadId, output: status.output },
    },
    options,
  );
}

/** Publish the immutable approved pair. On a retry after commit, inspect and read the exact revision only. */
export async function publishInteractive(
  client: PostClient,
  approvalId: string,
  options: WriteOptions,
): Promise<InteractiveReceipt> {
  const call = createInteractiveClient(client);
  const submission = await call(
    'inspect',
    { role: 'author', approvalId },
    options.signal ? { signal: options.signal } : {},
  );
  if (
    submission.approvalId !== approvalId ||
    (submission.target.kind === 'opening' && submission.target.placeId !== submission.placeId)
  )
    throw new InteractivePostError(409, 'interactive_target_mismatch');
  return { ...(await writePair(client, { action: 'publish', pair: submission }, options)), approvalId };
}

async function writePair(
  client: PostClient,
  command: { action: 'draft'; pair: Pair } | { action: 'publish'; pair: InteractiveSubmission },
  { key, signal }: WriteOptions,
): Promise<InteractivePostIdentity> {
  const pair = command.pair;
  const approval = command.action === 'publish' ? command.pair : undefined;
  const { target, title, threadId, packageVersionId, licence, coverImageId } = pair;
  const visibility: 'published' | 'draft' = approval ? 'published' : 'draft';
  if (
    (target.kind === 'opening'
      ? !title || !('idempotencyKey' in target) || target.idempotencyKey !== key
      : target.threadId !== threadId) ||
    (target.kind === 'reply' && title !== null)
  )
    throw new InteractivePostError(409, 'interactive_target_mismatch');

  let postId = approval?.postId;
  let revisionId = approval?.revisionId;
  if (!approval || (approval.state === 'approved' && !postId && !revisionId)) {
    const config = { fetch: fetchOptions(signal), headers: commandHeaders(key) };
    const fields = {
      body: parseDocument(pair.body),
      licence,
      ...(pair.mediaIds && { mediaIds: pair.mediaIds }),
      ...(pair.subjectIds && { subjectIds: pair.subjectIds }),
      presentation: {
        kind: 'web' as const,
        version: 1 as const,
        packageVersionId,
        ...(approval && { approvalId: approval.approvalId }),
        ...(coverImageId && { coverImageId }),
      },
    };
    let post: ReadingPageResponse['thread']['firstPost'];
    switch (target.kind) {
      case 'opening': {
        const { thread } = result(
          await client.threads.post(
            {
              ...fields,
              visibility,
              placeId: target.placeId,
              title: title!,
              ...(pair.subjectId && { subjectId: pair.subjectId }),
            },
            config,
          ),
        );
        if (
          !thread.interactivePilot ||
          thread.id !== threadId ||
          thread.placeId !== target.placeId ||
          thread.title !== title ||
          thread.firstPost.parentId !== null
        )
          throw new InteractivePostError(502, 'unexpected_interactive_thread');
        post = thread.firstPost;
        break;
      }
      case 'reply':
        post = result(
          await client.threads({ id: threadId }).posts.post(
            {
              ...fields,
              visibility,
              parentId: target.parentId,
            },
            config,
          ),
        ).post;
        break;
      case 'edit':
        post = result(
          await client
            .posts({ id: target.postId })
            .revisions.post(
              { ...fields, ...(title && { title }), ...((!approval || approval.draft) && { visibility }) },
              { ...config, headers: { ...config.headers, 'if-match': JSON.stringify(target.baseRevisionId) } },
            ),
        ).post;
        break;
    }
    if (post.availability !== 'available' || !post.id || !post.revisionId || post.threadId !== threadId)
      throw new InteractivePostError(502, 'unexpected_interactive_post');
    postId = post.id;
    revisionId = post.revisionId;
  } else if (!postId || !revisionId || (approval.state !== 'published' && approval.state !== 'suspended')) {
    throw new InteractivePostError(409, 'interactive_approval_required');
  }

  const receipt = {
    ...(approval && { approvalId: approval.approvalId }),
    packageVersionId,
    threadId,
    postId,
    revisionId,
  };
  try {
    const { post } = result(
      await client
        .posts({ id: postId })
        .revisions({ revisionId })
        .get({
          fetch: fetchOptions(signal),
        }),
    );
    if (
      post.availability !== 'available' ||
      post.id !== postId ||
      post.revisionId !== revisionId ||
      post.threadId !== threadId ||
      (approval && post.authorId !== approval.authorId) ||
      post.publishedByDelegate ||
      post.licence !== licence ||
      post.visibility !== visibility ||
      (pair.mediaIds && !Value.Equal(post.mediaIds, pair.mediaIds)) ||
      (approval?.subjectIds && !Value.Equal(post.subjectIds, approval.subjectIds)) ||
      post.presentation?.kind !== 'web' ||
      post.presentation.version !== 1 ||
      post.presentation.packageVersionId !== packageVersionId ||
      post.presentation.byteCount !== pair.output.byteCount ||
      post.presentation.coverImageId !== coverImageId ||
      (target.kind === 'edit' && post.id !== target.postId) ||
      (target.kind === 'reply' && post.parentId !== target.parentId) ||
      (target.kind === 'opening' && post.parentId !== null) ||
      !Value.Equal(post.body, pair.body)
    )
      throw new InteractivePostError(502, 'interactive_revision_mismatch');
  } catch (error) {
    throw new InteractiveReadbackError(receipt, error);
  }
  return receipt;
}
