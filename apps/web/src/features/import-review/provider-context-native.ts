import type { KernelClient } from '@rezics/client';
import {
  parseNativeContextLifecycle,
  readNativeContextDirectory,
  type ContextDirectoryInput,
  type NativeContextDirectory,
} from '../../kernel/context-directory';
import {
  contextChoiceId,
  contextChoiceInput,
  type ContextChoiceFailure,
  type ContextChoiceRead,
  type ContextChoices,
} from './provider-context-contract';

/** Keep the native cursor even when the active choices leave this page empty. */
export async function readContextChoices(
  directory: NativeContextDirectory,
  authorization: string,
  input: ContextDirectoryInput,
): Promise<ContextChoices | ContextChoiceFailure> {
  const invalid = contextChoiceInput(input);
  if (invalid) return invalid;
  const result = await readNativeContextDirectory(directory, authorization, input);
  if ('kind' in result) return result;
  if (result.next !== null && result.next.length > 4096) return { kind: 'invalid', field: 'cursor' };
  return { contexts: result.contexts.filter((context) => context.state === 'active'), next: result.next };
}

/** Resolve the exact active Context independently. A directory row grants no candidate authority. */
export async function readContextChoice(
  client: KernelClient,
  authorization: string,
  id: string,
  signal?: AbortSignal,
): Promise<ContextChoiceRead> {
  if (!contextChoiceId.test(id)) return { kind: 'invalid' };
  if (!authorization) return { kind: 'denied' };
  try {
    if (signal?.aborted) return { kind: 'unavailable' };
    const result = await client.contexts({ id }).lifecycle.get({
      headers: { authorization },
      ...(signal ? { fetch: { signal } } : {}),
    });
    if (signal?.aborted) return { kind: 'unavailable' };
    if ([401, 403, 404].includes(result.status)) return { kind: 'denied' };
    if (result.status !== 200 || result.error) return { kind: 'unavailable' };
    const context = parseNativeContextLifecycle(result.data);
    if (!context || context.id !== id) return { kind: 'unavailable' };
    if (context.state !== 'active') return { kind: 'denied' };
    return { context };
  } catch {
    return { kind: 'unavailable' };
  }
}
