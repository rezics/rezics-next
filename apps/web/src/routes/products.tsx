import { createFileRoute } from '@tanstack/react-router';
import { getLocale } from '../paraglide/runtime.js';
import { ProductDirectory } from '../products/directory';
import { loadProductSites } from '../products/sites';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { productName } from '../shell/product-navigation';

export const Route = createFileRoute('/products')({
  staticData: { publicCache: false },
  // Keep the loader object intact when splitting so Back waits for the current declaration.
  codeSplitGroupings: [['component'], ['pendingComponent'], ['errorComponent'], ['notFoundComponent']],
  preload: false,
  shouldReload: true,
  gcTime: 0,
  loader: {
    staleReloadMode: 'blocking',
    handler: ({ abortController }) => loadProductSites(abortController.signal),
  },
  head: ({ match }) => pageHead({ title: productName('products', getLocale()) }, pageHeadContext(match.pathname)),
  component: () => <ProductDirectory sites={Route.useLoaderData()} />,
});
