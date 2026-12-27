import type { ComponentProps } from 'react';
import { cn } from '@rezics/ui/utils';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { useShellProduct } from './contextual-navigation';
import { productName, type ProductId } from './product-navigation';

const headingClass =
  'min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] text-3xl font-semibold tracking-tight text-balance wrap-anywhere sm:text-4xl';

export function PageHeading({ className, ...props }: ComponentProps<'h1'>) {
  return <h1 className={cn(headingClass, className)} {...props} />;
}

/** Preserve a main heading for navigation without repeating the visible product link. */
export function ProductHeading({ product, locale = getLocale() }: { product: ProductId; locale?: Locale }) {
  const inHeader = useShellProduct() === product;
  return <PageHeading className={inHeader ? 'sr-only' : undefined}>{productName(product, locale)}</PageHeading>;
}
