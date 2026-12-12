import type { CandidateViewerActions } from '../../subject/candidate-contract';
import type { CandidateWork } from '../../subject/candidate-lifetime';
import { candidateContext } from './candidate-context';
import { editorRequest } from './editor-request';

export type ProfileAdvice = { actions?: CandidateViewerActions };

/** The anonymous public read must never acquire another reader's advice, even on a late response. */
export async function profileAdvice(
  work: CandidateWork,
  session: string,
  id: string | undefined,
  subject: { id: string; context: string } | undefined,
  load: (data: { id: string; expectedReader: string }) => Promise<CandidateViewerActions>,
): Promise<ProfileAdvice> {
  if (!id || subject?.id !== id || subject.context !== candidateContext || session !== 'signed-in' || !work.live())
    return {};
  try {
    const actions = await load(editorRequest({ id }, work));
    return work.live() ? { actions } : {};
  } catch {
    return {};
  }
}
