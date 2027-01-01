import { createFileRoute } from '@tanstack/react-router';
import { publicLists } from '../../features/pages/catalogue-read';
import { Encyclopedia } from '../../features/catalogue/encyclopedia';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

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
