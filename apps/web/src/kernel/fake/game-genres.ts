import type { FakeRoute } from '../fake-modules';
import { visualNovelGenre } from '../fixtures/game-genres';

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/subjects/game-genres',
    story: () => ({ status: 200, items: [visualNovelGenre] }),
  },
];
