import { useLinkProps, useRouter, type AnyRouter } from '@tanstack/react-router';
import { ResourcePreview, type ResourcePreviewData } from '@rezics/ui/resource-preview';
import { useMemo, type ComponentProps, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { productAnchor } from '../product-entry-navigation';

/** Probe the bare route before offering an action whose selection cannot cross sites. */
export function useLocalProductPath(path: '/search' | '/search/realm-author' | '/templates' | '/atlases') {
  const router = useRouter({ warn: false });
  return useMemo(() => productAnchor(router, path) === path, [router, path]);
}

export function UnavailableProductLink({ children }: { children: ReactNode }) {
  return (
    <span role="link" aria-disabled="true" className="min-w-0 text-sm wrap-anywhere text-muted-foreground">
      {children} · {m.library_subject_unavailable()}
    </span>
  );
}

type ShellPathLinkProps = Omit<ComponentProps<'a'>, 'href' | 'ref'> & {
  href: string;
  path?: `/${string}` | undefined;
  hash?: string | undefined;
  search?: Record<string, string> | undefined;
  linkPreview?: ResourcePreviewData | undefined;
};

/** Retain the localized anchor and caller-owned current state, with optional application routing. */
export function ShellPathLink({ path, search, hash, ...anchor }: ShellPathLinkProps) {
  const router = useRouter({ warn: false });
  return path && router ? (
    <RoutedShellPathLink path={path} search={search} hash={hash} {...anchor} />
  ) : (
    <ShellAnchor {...anchor} />
  );
}

function ShellAnchor({ linkPreview, ...anchor }: ComponentProps<'a'> & Pick<ShellPathLinkProps, 'linkPreview'>) {
  const link = <a {...anchor} />;
  return linkPreview ? <ResourcePreview {...linkPreview}>{link}</ResourcePreview> : link;
}

function RoutedShellPathLink({
  path,
  search,
  hash,
  href,
  target,
  linkPreview,
  'aria-current': current,
  ...anchor
}: ShellPathLinkProps & { path: `/${string}` }) {
  const link = useLinkProps<AnyRouter, string, string>({
    ...anchor,
    ...(target !== undefined ? { target } : {}),
    to: path,
    ...(search ? { search } : {}),
    ...(hash ? { hash } : {}),
    preload: false,
  });
  // A dedicated site can rewrite an exit to the primary origin. Its relative root would reopen the product.
  const destination = link.href?.startsWith('https://') ? link.href : href;
  return <ShellAnchor {...link} href={destination} aria-current={current} linkPreview={linkPreview} />;
}
