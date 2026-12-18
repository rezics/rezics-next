import { useLinkProps, useRouter, type AnyRouter } from '@tanstack/react-router';
import type { ComponentProps } from 'react';

type ShellPathLinkProps = Omit<ComponentProps<'a'>, 'href' | 'ref'> & {
  href: string;
  path?: `/${string}` | undefined;
  search?: Record<string, string> | undefined;
};

/** Retain the localized anchor and caller-owned current state, with optional application routing. */
export function ShellPathLink({ path, search, ...anchor }: ShellPathLinkProps) {
  const router = useRouter({ warn: false });
  return path && router ? <RoutedShellPathLink path={path} search={search} {...anchor} /> : <a {...anchor} />;
}

function RoutedShellPathLink({
  path,
  search,
  href,
  target,
  'aria-current': current,
  ...anchor
}: ShellPathLinkProps & { path: `/${string}` }) {
  const link = useLinkProps<AnyRouter, string, string>({
    ...anchor,
    ...(target !== undefined ? { target } : {}),
    to: path,
    ...(search ? { search } : {}),
    preload: false,
  });
  return <a {...link} href={href} aria-current={current} />;
}
