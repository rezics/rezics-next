import { expect, test } from 'bun:test';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { subjectTabs } from '../src/features/pages/views';

for (const type of ['SubjectList', 'AccountPosts'] as const) {
  test(`${type} repeats preserve counts, local limits and continuation`, () => {
    const view = type === 'SubjectList' ? 'works' : 'posts';
    const subject = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e80';
    const account = type === 'AccountPosts' ? { id: subject, handle: 'reader' } : undefined;
    const run = (
      limits: number[],
      {
        total = 3,
        distinct = false,
        empty = false,
        published = true,
      }: {
        total?: number | null;
        distinct?: boolean;
        empty?: boolean;
        published?: boolean;
      } = {},
    ) => {
      const document: CompositionDocument = {
        root: { props: {} },
        content: limits.map((limit, index) => ({
          type,
          props: {
            id: `preview-${index}`,
            limit,
            ...(type === 'SubjectList' ? { title: { en: 'Works' }, property: 'schema:author' } : {}),
            ...(distinct && index === 1 ? { property: 'schema:illustrator' } : {}),
          },
        })),
      };
      if (account) document.content.unshift({ type: 'AccountIdentity', props: { id: 'identity' } });
      const plan = planReads(platformRegistry, document, { subject, account: account ?? null });
      const reads = Object.fromEntries(
        Object.entries(plan.reads).map(([key, read]) => {
          if (read.kind === 'account') {
            const accounts = [{ ...account, state: 'active', publicViews: { posts: published } }];
            return [key, { status: 200, body: { accounts } }];
          }
          if (read.kind !== 'accountPosts' && read.kind !== 'links') throw new Error(read.kind);
          const items = Array.from({ length: empty ? 0 : Math.min(read.limit, 2) }, () => ({}));
          const next = total === items.length ? null : 'next';
          const count = total === null ? null : { value: total, exact: true };
          const body = read.kind === 'links' ? { links: items, count, next } : { posts: items, next };
          return [key, { status: 200, body }];
        }),
      );
      return subjectTabs({ subject, account, document, reads, views: [view] });
    };
    const count = { value: type === 'SubjectList' ? 3 : 2, relation: type === 'SubjectList' ? 'exact' : 'lower_bound' };
    for (const limits of [
      [1, 2],
      [2, 1],
      [2, 2],
    ])
      expect(run(limits)).toEqual([{ view, count }]);
    expect(run([2, 2], { total: 2 })).toEqual([]);
    expect(run([1, 2], { total: 2 })).toEqual([{ view, count: { value: 2, relation: 'exact' } }]);
    if (type === 'SubjectList') {
      expect(run([2, 2], { total: null })).toEqual([{ view }]);
      expect(run([2, 2, 2], { distinct: true })).toEqual([{ view, count: { value: 6, relation: 'exact' } }]);
    } else {
      expect(run([2, 2], { empty: true })).toEqual([{ view, count: { value: 0, relation: 'lower_bound' } }]);
      expect(run([2, 2], { published: false })).toEqual([]);
    }
  });
}
