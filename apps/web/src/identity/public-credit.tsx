import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef } from 'react';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { accountLookupHref } from '../subject/subject-href';

/** Only a current public handle can lead from a credit to a profile. */
export function PublicCredit({
  locale,
  handle,
  name,
}: {
  locale: string;
  handle?: string | null | undefined;
  name?: string | null | undefined;
}) {
  const href = accountLookupHref(locale, handle);
  const router = useRouter({ warn: false });
  const credit = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    const link = credit.current;
    if (!router || !href || !link) return;
    restoreHistoryReturnFocus(router, 'public-credit', link, undefined, (key) => (key === href ? link : undefined));
  }, [router, href]);
  if (!href) return <bdi>{name}</bdi>;
  return (
    <a
      ref={credit}
      href={href}
      data-history-return-key={href}
      onClick={(event) => {
        if (!router || !rememberHistoryReturnFocus(router, 'public-credit', event)) return;
        event.preventDefault();
        void router.navigate({ href });
      }}
      className="wrap-anywhere underline decoration-muted-foreground/50 underline-offset-4 hover:text-foreground"
    >
      {name && name !== `@${handle}` ? <bdi>{name} </bdi> : null}
      <bdi dir="ltr">@{handle}</bdi>
    </a>
  );
}
