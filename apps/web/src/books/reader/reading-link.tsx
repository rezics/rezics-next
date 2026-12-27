import { useRouter } from '@tanstack/react-router';
import type { ComponentPropsWithRef } from 'react';

type Props = Pick<ComponentPropsWithRef<'a'>, 'children' | 'className' | 'ref' | 'title'> & { href: string };

/** Keep a same-tab Book handoff in the current router. The destination loader still
 * admits the address. Modified links and readers outside the shell stay native. */
export function ReadingLink({ href, ...props }: Props) {
  const router = useRouter({ warn: false });
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        if (
          !router ||
          event.defaultPrevented ||
          event.button !== 0 ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey
        )
          return;
        const link = event.currentTarget;
        if (link.target || link.hasAttribute('download') || link.origin !== link.ownerDocument.location.origin) return;
        event.preventDefault();
        void router.navigate({ href });
      }}
    />
  );
}
