import { createFileRoute, lazyRouteComponent, notFound } from '@tanstack/react-router';

// Static imports would include the sample catalogues and artwork even when the loader returns 404.
async function loadPreview() {
  if (import.meta.env.DEV) return import('../../../zones/previews/sample-route');
  throw notFound();
}

export const Route = createFileRoute('/zones/preview/$zone/$')({
  loader: async ({ params }) => {
    const { readPreviewTitle } = await loadPreview();
    return readPreviewTitle(params.zone, params._splat);
  },
  head: ({ loaderData }) =>
    loaderData ? { meta: [{ title: loaderData }, { name: 'robots', content: 'noindex, nofollow' }] } : {},
  component: lazyRouteComponent(loadPreview),
});
