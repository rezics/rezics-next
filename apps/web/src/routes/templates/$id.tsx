import { createFileRoute } from '@tanstack/react-router';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { detailAddress } from '../../templates/address';
import { TemplatePage } from '../../templates/detail';

export const Route = createFileRoute('/templates/$id')({
  staticData: { publicCache: false },
  validateSearch: detailAddress,
  beforeLoad: () => {
    preparePrivatePage();
  },
  head: ({ match }) => pageHead({ title: m.tpl_gallery_title() }, pageHeadContext(match.pathname)),
  component: TemplateRoute,
});

function TemplateRoute() {
  return <TemplatePage id={Route.useParams().id} address={Route.useSearch()} />;
}
