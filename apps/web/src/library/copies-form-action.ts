import { classifySubjectInput } from '../subject/pasted-reference';
import type { KernelClient } from '@rezics/client';
import type { SessionEnv } from '../session/client';
import { removeCopy, saveCopy, submitCopy } from './copies-read';

/** The ordinary HTML form and enhanced editor use the same revisioned write functions. */
export async function postCopyForm(client: KernelClient, request: Request, env: Partial<SessionEnv>) {
  const form = await request.clone().formData();
  const { mediaCondition, packagingCondition, ...data } = Object.fromEntries(form);
  const conditions = { mediaCondition, packagingCondition };
  const condition = (field: 'mediaCondition' | 'packagingCondition') => {
    const value = conditions[field];
    if (value === undefined || value === '') return {};
    if (value === '__clear__') return { [field]: null };
    return { [field]: value };
  };
  const platform =
    typeof data.platformId === 'string' ? classifySubjectInput(data.platformId, new URL(request.url).origin) : null;
  const input = {
    ...data,
    ...(platform?.kind === 'exact' ? { platformId: platform.subjectId } : {}),
    revision: Number(data.revision),
    location: data.location ?? null,
    source: data.source ?? null,
    ...(data.purchase === '' ? { purchase: null } : {}),
    acquiredOn: data.acquiredOn ?? null,
    disposedOn: data.disposedOn ?? null,
    note: data.note ?? null,
    ...condition('mediaCondition'),
    ...condition('packagingCondition'),
  };
  if (data.intent === 'delete') return removeCopy(client, request, env, input);
  if (data.intent === 'update') return saveCopy(client, request, env, input);
  return submitCopy(client, request, env, input);
}
