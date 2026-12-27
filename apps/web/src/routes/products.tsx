import { createFileRoute } from '@tanstack/react-router';
import { getLocale } from '../paraglide/runtime.js';
import { ProductDirectory } from '../products/directory';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { productName } from '../shell/product-navigation';

export const Route = createFileRoute('/products')({
  staticData: { publicCache: true },
  head: ({ match }) => pageHead({ title: productName('products', getLocale()) }, pageHeadContext(match.pathname)),
  component: ProductDirectory,
});
