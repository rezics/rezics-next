import { expect } from 'bun:test';
import { anchorRoute, routeOf } from '../../../src/route/route.ts';
import { hostedChaptersFixture } from '../../content/support/hosted-chapters-fixture.ts';
import { nativeOperator } from '../../content/support/native-system.ts';

export async function hostedReadingFixture() {
  const f = await hostedChaptersFixture();
  try {
    const { system } = f.native;
    const response = await system.kernel.handle(
      new Request('https://content.test/v1/platform/exposure/reading_progress:open', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${nativeOperator(system).bearer}`,
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
      }),
    );
    expect(response.status, await response.text()).toBe(200);
  } catch (error) {
    await f.close();
    throw error;
  }

  async function subjectOnRoute(route: number): Promise<string> {
    let key = crypto.randomUUID();
    while (anchorRoute(f.native.system.routeKey, `${f.native.author.actor.accountId}\nsubject.create\n${key}`) !== route)
      key = crypto.randomUUID();
    const created = await f.native.call(
      'POST',
      '/v1/subjects',
      { type: 'skos:ConceptScheme', labels: { en: `Hosted reading ${crypto.randomUUID()}` } },
      { key },
    );
    expect(created.status, JSON.stringify(created.value)).toBe(201);
    const subjectId = created.value.subject.id as string;
    expect(routeOf(subjectId)).toBe(route);
    return subjectId;
  }

  return { ...f, subjectOnRoute };
}
