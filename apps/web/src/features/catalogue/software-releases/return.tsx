import { useRouter } from '@tanstack/react-router';
import type { MouseEvent } from 'react';
import { m } from '../../../paraglide/messages.js';
import { canReturnToFilePair, ordinaryClick } from './navigation';

export function useSoftwareFileReturn() {
  const router = useRouter({ warn: false });
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (!router || !ordinaryClick(event)) return;
    if (canReturnToFilePair(router, event)) {
      event.preventDefault();
      router.history.back();
    }
  };
}

/** The Subject reader has already validated via. Keep focus intent local to this visit. */
export function SoftwareHistoryReturn({
  href,
  locale,
  release,
  membership,
}: {
  href: string;
  locale: string;
  release: string;
  membership: string;
}) {
  const router = useRouter({ warn: false });
  return (
    <a
      href={href}
      className="ui-touch-target inline-flex items-center font-medium text-primary underline underline-offset-4"
      onClick={(event) => {
        if (!router || !ordinaryClick(event)) return;
        event.preventDefault();
        const key = release + '/' + membership;
        void router.navigate({
          href,
          state: { softwareReleaseRow: { href, key, pointer: event.detail !== 0 } },
        });
      }}
    >
      {m.software_history_return({}, { locale: locale as never })}
    </a>
  );
}
