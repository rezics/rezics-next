import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { Encyclopedia } from '../../features/catalogue/encyclopedia';
import { loadRoutePage } from '../../features/pages/route-page-load';
import { kernelClient } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { getLocale, locales } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

/** Read only the anonymous list plan. Selection and editorial actions stay with the current browser visit. */
const publicLists = createServerFn({ method: 'GET' })
  .validator((value: unknown) => {
    const locale = locales.find((language) => language === value);
    if (!locale) throw new Error('Invalid catalogue locale');
    return locale;
  })
  .handler(({ data }) => loadRoutePage(kernelClient(data), '/', data));

export const Route = createFileRoute('/catalogue/')({
  staticData: { publicCache: true },
  loader: () => publicLists({ data: getLocale() }),
  head: ({ match }) => pageHead({ title: m.wikidesk_title() }, pageHeadContext(match.pathname)),
  component: EncyclopediaRoute,
});

function EncyclopediaRoute() {
  const result = Route.useLoaderData();
  return <Encyclopedia locale={getLocale()} result={result} />;
}
