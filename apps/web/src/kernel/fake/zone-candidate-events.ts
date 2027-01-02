import type { FakeRoute } from '../fake-modules';
import { subjectRoutes, examples, exampleZonePage } from './zone-candidates/events/page';

export const routes: FakeRoute[] = examples.map((example) => {
  async function read({ request }: { request: Request }) {
    const cursor = new URL(request.url).searchParams.get('cursor');
    try {
      const result = exampleZonePage(example, await request.json(), cursor ?? undefined);
      if (result) return { status: 200, ...result };
      return { status: 404, code: 'not_found' };
    } catch {
      return { status: 400, code: 'invalid_request' };
    }
  }
  return { method: 'POST', path: '/v1/zones/' + example.zone.id + ':readPage', story: read, fixture: read };
});

routes.push(...subjectRoutes);
