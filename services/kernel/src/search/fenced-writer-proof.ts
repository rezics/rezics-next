import type { Partition } from '../partition/partition.ts';
import type { IndexAction, SubjectDocument } from './document.ts';
import type { SearchRequestWork } from './opensearch.ts';
import type { SearchWriterGuard } from './writer-guard.ts';

// Producer-private native readers retain the actual supplied Source/listing composition. This is
// neither a generation registry nor caller evidence: only this factory installs a reader.
type WriterGenerationEvidence =
  | { status: 'settled'; actions: readonly IndexAction<SubjectDocument>[] }
  | { status: 'home-advanced'; epoch: number; position: bigint }
  | { status: 'unavailable' };

type WriterGenerationReader = (
  partition: number,
  ids: readonly string[],
  obligation: bigint,
  work?: () => SearchRequestWork,
  retryHomeAdvance?: () => boolean,
) => Promise<WriterGenerationEvidence>;

const generationReaders = new WeakMap<SearchWriterGuard, WriterGenerationReader>();

export function bindWriterGenerationReader(guard: SearchWriterGuard, read: WriterGenerationReader): void {
  generationReaders.set(guard, read);
}

/** Preserve an observed clock advance for publication recovery without certifying any copies. */
export async function readSearchWriterGenerationEvidence(
  guard: SearchWriterGuard,
  partition: number,
  ids: readonly string[],
  obligation: bigint,
  work?: () => SearchRequestWork,
  retryHomeAdvance?: () => boolean,
): Promise<WriterGenerationEvidence> {
  const read = generationReaders.get(guard);
  return read ? read(partition, ids, obligation, work, retryHomeAdvance) : { status: 'unavailable' };
}

type Clock = Readonly<{ epoch: number; position: bigint }>;

/** Clock drift can discard the current page under the same fence. It supplies no copy proof. */
export async function confirmWriterHomeAdvance(
  before: Clock,
  observed: Clock,
  readCurrent: () => Promise<Pick<Partition, 'epoch' | 'position' | 'writeState'> | null>,
): Promise<boolean> {
  if (observed.epoch !== before.epoch || observed.position <= before.position) return false;
  const current = await readCurrent();
  return current?.writeState === 'active' && current.epoch === observed.epoch && current.position >= observed.position;
}
