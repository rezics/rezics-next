import type { DirectoryBoard } from '../../threads/board-directory';
import type { FakeRoute } from '../fake-modules';
import recording from '../recorded/board.json';
import { conversationBoardId, conversationBoardTitle } from './board-conversation';

const recordedBoard = {
  ...recording.board,
  community: null,
  purpose: 'discussion',
  visibility: 'published',
  availability: 'available',
} satisfies DirectoryBoard;
const firstBoard = { ...recordedBoard, id: conversationBoardId, title: conversationBoardTitle, route: 0 };
export const boardDirectoryFirstTitle = firstBoard.title;
export const boardDirectoryLastTitle = recordedBoard.title;
export const boardDirectoryNextCursor = 'board-directory:second/+opaque=';

let active: { shouldFailNext: boolean } | undefined;

export function prepareBoardDirectory(shouldFailNext = false) {
  return () => {
    const fixture = { shouldFailNext };
    active = fixture;
    return () => {
      if (active === fixture) active = undefined;
    };
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/audiences',
    story: ({ request }) => {
      const fixture = active;
      if (!fixture) return;
      const query = new URL(request.url).searchParams;
      // A Subject preset belongs to the page URL, outside the native listing query.
      if (query.has('subject') || query.has('subjectTitle')) return { status: 400, code: 'invalid_request' };

      const cursor = query.get('cursor');
      if (query.get('purpose') === 'reviews') {
        return cursor === null ? { status: 200, boards: [], next: null } : { status: 400, code: 'invalid_cursor' };
      }
      if (cursor === null) return { status: 200, boards: [firstBoard], next: boardDirectoryNextCursor };
      if (cursor !== boardDirectoryNextCursor) return { status: 400, code: 'invalid_cursor' };
      if (fixture.shouldFailNext) {
        fixture.shouldFailNext = false;
        return { status: 503, code: 'dependency_unavailable' };
      }
      return { status: 200, boards: [recordedBoard], next: null };
    },
  },
];
