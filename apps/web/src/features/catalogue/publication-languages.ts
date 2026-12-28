import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { locales } from '../../paraglide/runtime.js';
import { exploreContext } from '../pages/graph-browser/actions';
import { bestRank, spoilerLevel } from '../pages/shared';

// A summary's language describes its label. Only the selected publication can supply its languages.
export const readPublicationLanguages = createServerFn({ method: 'POST' })
  .validator((value: unknown) =>
    v.parse(
      v.strictObject({
        id: v.pipe(v.string(), v.uuid()),
        context: v.pipe(v.string(), v.uuid()),
        locale: v.picklist(locales),
        viewer: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(1024))),
        spoiler: v.picklist([0, 1, 2]),
        release: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.maxLength(256))),
      }),
      value,
    ),
  )
  .handler(async ({ data }) => {
    const signal = getRequest().signal;
    const session = await exploreContext(data.locale, data.viewer, signal);
    if (!session) return null;
    const result = await session.client.subjects({ id: data.id }).get({
      query: { context: data.context, language: data.locale },
      headers: session.authorization ? { authorization: session.authorization } : {},
      fetch: { signal, cache: 'no-store', redirect: 'manual' },
    });
    const subject = result.status === 200 ? result.data?.subject : undefined;
    if (
      !subject ||
      subject.id !== data.id ||
      subject.context !== data.context ||
      (data.release && subject.release !== data.release)
    )
      return null;
    const facts = new Map<string, string>();
    for (const row of bestRank(subject.statements['schema:inLanguage'] ?? [])) {
      if (row.property.data_type !== 'string' || row.value.type !== 'value' || spoilerLevel(row) > data.spoiler)
        continue;
      const code = row.value.content;
      if (
        typeof code === 'string' &&
        /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/.test(code) &&
        !facts.has(code)
      )
        facts.set(code, row.id);
    }
    return Array.from(facts, ([tag, statement]) => ({ tag, statement }));
  });
