import { parseCalibrePosition, validCalibreFields } from '@rezics/progress';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { AgentError, closed, id } from './runtime.ts';

export { CALIBRE_ROW_LIMIT_BYTES } from '@rezics/progress';

const column = t.String({ minLength: 1, maxLength: 64 });
export const calibreBinding = t.Object(
  {
    kind: t.Literal('calibre'),
    library: t.String({ minLength: 1, maxLength: 4096 }),
    bookId: t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
    bookUuid: id,
    percentField: column,
    updatedField: column,
  },
  closed,
);
export type CalibreBinding = Static<typeof calibreBinding>;
export type CalibreReader = (selection: CalibreBinding, signal: AbortSignal) => Promise<string>;

/** The host must additionally verify the real local directory when reading it. */
export function validateCalibreBinding(value: unknown): value is CalibreBinding {
  if (!Value.Check(calibreBinding, value) || !validCalibreFields(value)) return false;
  const { library } = value;
  if (library.length > 4096 || !library.isWellFormed() || /[\u0000-\u001f\u007f]/.test(library)) return false;
  const drive = /^[A-Za-z]:\\/.test(library);
  if (!drive && !library.startsWith('/')) return false;
  const tail = library.slice(drive ? 3 : 1);
  if (drive ? /[/:]/.test(tail) : tail.includes('\\')) return false;
  return !tail || tail.split(drive ? '\\' : '/').every((part) => part !== '' && part !== '.' && part !== '..');
}

export async function readCalibrePosition(binding: CalibreBinding, read: CalibreReader, signal: AbortSignal) {
  try {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
    deadline.throwIfAborted();
    const text = await read({ ...binding }, deadline);
    deadline.throwIfAborted();
    const position = parseCalibrePosition(text, binding);
    if (!position?.updatedAt) throw new Error();
    return { position, updatedAt: Date.parse(position.updatedAt) };
  } catch {
    // Keep the library path, process diagnostics, abort reasons and machine output inside the host.
    throw new AgentError('The selected calibre progress is unavailable.', {
      code: 'reader_unavailable',
      next: 'check_host',
    });
  }
}
