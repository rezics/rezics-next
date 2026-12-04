import type {
  CopyWorkListPresentationDependencies,
  CopyWorkListPresentationOptions,
  CopyWorkSearchEvidencePort,
} from './copy-work-reader-port.ts';
import { activeRelease } from './definition-release-read.ts';
import { prepareBookListPublication } from './list-presentation.ts';
import { readSubjectSummaryObservation, type SubjectSummary, type SummaryCoverState } from './summaries.ts';

export type BookCardPublication = Readonly<{
  format: 1;
  original: string;
  release: { digest: string; head: number };
  languages: readonly string[];
  summary: SubjectSummary;
  coverState: SummaryCoverState;
  summaryHomes: readonly { partition: number; epoch: number; position: string }[];
  list: string;
}>;

/** Build a private publication for the original Book. A reader still needs to close its native dependencies. */
export async function prepareBookCardPublication(
  deps: CopyWorkListPresentationDependencies,
  original: string,
  options: CopyWorkListPresentationOptions,
  evidence: CopyWorkSearchEvidencePort,
): Promise<BookCardPublication | undefined> {
  if (deps.actor.kind !== 'anonymous' || !deps.coLocatedHomes) return;
  const opening = await activeRelease(deps.pool, 'native', deps.deadline);
  if (!opening) return;
  const { languages = [] } = evidence.validateHitOptions(options);
  const display = await readSubjectSummaryObservation(deps, [original], { languages, exactSubjectCurrentness: true });
  const summary = display.summaries.get(original);
  const coverState = display.covers.get(original);
  if (summary?.id !== original || summary.type !== 'schema:Book' || !coverState) return;
  const list = await prepareBookListPublication(deps, [original], options, evidence);
  if (!list || !(await display.current())) return;
  const closing = await activeRelease(deps.pool, 'native', deps.deadline);
  if (opening.head !== closing?.head || opening.digest !== closing.digest) return;
  return {
    format: 1,
    original,
    release: { digest: opening.digest, head: opening.head },
    languages,
    summary,
    coverState,
    summaryHomes: display.components.map(({ partition, epoch, position }) => ({
      partition,
      epoch,
      position: position.toString(),
    })),
    list,
  };
}
