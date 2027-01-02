import { createFileRoute } from '@tanstack/react-router';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { galleryAddress } from '../../templates/address';
import { TemplateGallery } from '../../templates/gallery';

export const Route = createFileRoute('/templates/')({
  staticData: { publicCache: false },
  validateSearch: galleryAddress,
  beforeLoad: () => {
    preparePrivatePage();
  },
  head: ({ match }) => pageHead({ title: m.tpl_gallery_title() }, pageHeadContext(match.pathname)),
  component: TemplatesRoute,
});

function TemplatesRoute() {
  const navigate = Route.useNavigate();
  return (
    <TemplateGallery
      address={Route.useSearch()}
      change={(search, replace = false) => void navigate({ search, replace, resetScroll: false })}
    />
  );
}
