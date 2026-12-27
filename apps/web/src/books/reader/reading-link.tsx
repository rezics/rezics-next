import { useRouter } from '@tanstack/react-router';
import type { ComponentPropsWithRef, MouseEvent, MouseEventHandler } from 'react';

type Props = Pick<ComponentPropsWithRef<'a'>, 'children' | 'className' | 'ref' | 'title'> & { href: string };

/** Keep a same-tab Book handoff in the current router. The destination loader still
 * admits the address. Modified links and readers outside the shell stay native. */
function useReadingActivation() {
  const router = useRouter({ warn: false });
  return (event: MouseEvent<HTMLAnchorElement>, href: string) => {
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
  };
}

/** A Subject's Read action can also lead to Story contents. Keep the exact chapter URL and return trail. */
export function useChapterEntry(locale: string): MouseEventHandler<HTMLAnchorElement> {
  const follow = useReadingActivation();
  return (event) => {
    const link = event.currentTarget;
    const href = link.getAttribute('href');
    if (
      !href?.startsWith(`/${locale}/books/`) ||
      !link.pathname.endsWith('/read') ||
      link.relList.contains('external') ||
      new URLSearchParams(link.search).get('view') !== 'chapter'
    )
      return;
    follow(event, href);
  };
}

export function ReadingLink({ href, ...props }: Props) {
  const follow = useReadingActivation();
  return <a {...props} href={href} onClick={(event) => follow(event, href)} />;
}
