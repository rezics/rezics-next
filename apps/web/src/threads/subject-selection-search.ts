import { searchSubject } from './board-selection-search';
import type { SelectionSearchReader } from './selection-search-read';
import type { subjectDiscussionSelection } from './subject-discussion-selection';

export function subjectSelectionSearch(
  subjectId: string,
  selection: ReturnType<typeof subjectDiscussionSelection>,
): SelectionSearchReader {
  return (request) =>
    searchSubject({
      ...request,
      data: {
        ...request.data,
        subjectId,
        selection,
      },
    });
}
