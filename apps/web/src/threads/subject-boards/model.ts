import { boardDefinition, isSubjectBoard, type SubjectBoard } from '@rezics/document';
import { m } from '../../paraglide/messages.js';
import { downloadLocalBlob } from '../../shell/local-download';
import { classifySubjectInput } from '../../subject/pasted-reference';
import { boardFile, boardFileLimit, boardFileVersion, reuseBoard } from './rank-file';
import { readAnswer, type AnswerEntries } from './challenge-answer';
import { boardInput, boardNames, subjectInput } from './editor-input';

export { reuseBoard };

export function pastedSubject(text: string) {
  const input = text.trim();
  if (!input.includes('/')) return null;
  const lookup = classifySubjectInput(input, location.origin);
  return lookup.kind === 'exact' ? subjectInput({ subjectId: lookup.subjectId }) : null;
}

export function downloadTemplate(board: SubjectBoard) {
  downloadBoardFile(board, 'template');
}

/** The operation selects Desktop's admitted filename. Even a board named "Challenge" can be a private draft. */
export function downloadBoardFile(
  board: SubjectBoard,
  purpose: 'editable' | 'template' | 'challenge' | { answer: AnswerEntries },
) {
  const file = boardFile(board, purpose === 'template', boardNames()[board.kind]);
  const filename =
    purpose === 'challenge'
      ? m.rank_challenge_action() + '.rezics-board.json'
      : typeof purpose === 'object'
        ? m.rank_challenge_answer() + '.rezics-board.json'
        : file.name;
  const content =
    typeof purpose === 'object' ? JSON.stringify({ ...boardInput(board), answer: purpose.answer }) : file.content;
  downloadLocalBlob(new Blob([content], { type: file.type }), filename);
}

export async function importBoardFile(file: File, answers = false) {
  if (file.size > boardFileLimit) throw new Error('Board exceeds size limit');
  const data: unknown = JSON.parse(await file.text());
  if (
    !data ||
    typeof data !== 'object' ||
    !('payload' in data) ||
    !('definition' in data) ||
    data.definition !== boardDefinition ||
    !('version' in data) ||
    data.version !== boardFileVersion ||
    !isSubjectBoard(data.payload)
  )
    throw new Error('Invalid template');
  return {
    board: reuseBoard(data.payload, false),
    answer: answers && 'answer' in data ? readAnswer(data.payload, data.answer) : undefined,
  };
}
