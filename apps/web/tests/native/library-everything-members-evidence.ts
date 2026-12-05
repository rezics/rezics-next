import { prepareEverythingSource } from './library-directory-readiness.ts';
import type { NativeWebStack } from './stack.ts';

type Owner = { accountId: string; authorization: string };

async function responseEvidence(response: Response) {
  const contentType = response.headers.get('content-type');
  const problem: unknown = contentType?.startsWith('application/problem+json')
    ? await response.json().catch(() => null)
    : null;
  return {
    status: response.status,
    contentType,
    retryAfter: response.headers.get('retry-after'),
    problem,
  };
}

export async function readLibraryNavigationEverythingMembers(
  stack: NativeWebStack,
  input: {
    owner: Owner;
    collectionId: string;
    subjectId: string;
    view?: 'FULL';
    signal: AbortSignal;
  },
  read: NativeWebStack['kernel'] = (path, init, persona) => stack.kernel(path, init, persona),
) {
  const { owner, collectionId, subjectId, signal, view } = input;
  const collection = `/v1/collections/${encodeURIComponent(collectionId)}`;
  const path = `${collection}/members?limit=20${view ? '&view=FULL' : ''}`;
  const target = { persona: 'bob', accountId: owner.accountId, method: 'GET', path };
  await prepareEverythingSource(stack, owner.accountId, collectionId, signal, (receipt) => {
    const source: unknown = receipt.source === null ? null : JSON.parse(receipt.source);
    console.log(`Native Library Everything Source: ${JSON.stringify({ ...target, ...receipt, source })}`);
  });

  const headers = { authorization: owner.authorization };
  const response = await read(path, { headers }, 'bob');
  if (response.status !== 503) return { path, response };

  console.error(
    `Native Library Everything members: ${JSON.stringify({ ...target, ...(await responseEvidence(response.clone())) })}`,
  );

  const diagnosticSignal = AbortSignal.any([signal, AbortSignal.timeout(5_000)]);
  const controls = [
    { kind: 'private Collection', path: collection },
    { kind: 'Subject projection', path: `/v1/subjects/${encodeURIComponent(subjectId)}` },
    { kind: 'exposure', path: '/v1/platform/exposure' },
  ] as const;
  const reads = await Promise.all(
    controls.map(async (control) => {
      try {
        const current = await stack.kernel(control.path, { headers, signal: diagnosticSignal }, 'bob');
        const evidence = await responseEvidence(current);
        if (!current.ok) return { ...control, ...evidence };
        const body = (await current.json().catch(() => null)) as {
          collection?: { id?: string; curatorAccountId?: string; visibility?: string; builtinKind?: string };
          subject?: { id?: string };
          admitted?: string[];
        } | null;
        if (control.kind === 'private Collection')
          return {
            ...control,
            ...evidence,
            exactPrivateOwner:
              body?.collection?.id === collectionId &&
              body.collection.curatorAccountId === owner.accountId &&
              body.collection.visibility === 'private' &&
              body.collection.builtinKind === 'everything',
          };
        if (control.kind === 'Subject projection')
          return { ...control, ...evidence, exactSubject: body?.subject?.id === subjectId };
        return {
          ...control,
          ...evidence,
          collections: body?.admitted?.includes('collections') ?? null,
          personalLibrary: body?.admitted?.includes('personal_library') ?? null,
        };
      } catch {
        return { ...control, status: null };
      }
    }),
  );
  console.error(`Native Library Everything same-owner controls: ${JSON.stringify({ ...target, reads })}`);
  return { path, response };
}
