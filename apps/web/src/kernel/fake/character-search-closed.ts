import type { FakeRoute } from '../fake-modules';

let closedFixture: object | undefined;

export function prepareClosedCharacterSearch() {
  const fixture = {};
  closedFixture = fixture;
  return () => {
    if (closedFixture === fixture) closedFixture = undefined;
  };
}

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const fixture = closedFixture;
      if (!fixture) return;
      const body = (await request.json()) as { representation?: string };
      if (closedFixture !== fixture || body.representation !== 'discovery-v1') return;
      return { status: 403, code: 'platform_closed' };
    },
  },
];
