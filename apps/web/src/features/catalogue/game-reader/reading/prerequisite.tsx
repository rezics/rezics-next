import { useRouter } from '@tanstack/react-router';
import type { MouseEvent, Ref } from 'react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { replaceReadingLocator, type LocatorHistory } from '../../../../shell/reading-history';
import { subjectHref } from '../../../../subject/subject-href';
import { gameItemFragment, gameItemReturn, type GameItemAddress } from '../../game-content-visit';
import { gameVisit } from './navigation';

export type Prerequisite = { id: string; label: string };

// Browser Back uses the existing release entry. The target's return link carries the same locator.
function remember(
  event: MouseEvent<HTMLAnchorElement>,
  history: LocatorHistory | undefined,
  origin: string,
  address: GameItemAddress,
) {
  if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.shiftKey || event.metaKey)
    return;
  const fragment = gameItemFragment(address);
  const entry = new URL(history?.location.href ?? window.location.href, window.location.origin);
  const source = new URL(origin, window.location.origin);
  if (
    entry.origin !== source.origin ||
    entry.pathname !== source.pathname ||
    entry.search !== source.search ||
    entry.hash === fragment ||
    !gameItemReturn(fragment)
  )
    return;
  entry.hash = fragment;
  if (history?.replaceLocator) history.replaceLocator(entry);
  else replaceReadingLocator(window, entry);
}

export function PrerequisiteLink({
  target,
  peers,
  address,
  origin,
  locale,
  realm,
  text,
  lang,
  ref,
  current,
}: {
  target: Prerequisite;
  peers: readonly string[] | undefined;
  address: GameItemAddress;
  origin: string;
  locale: string;
  realm: string | undefined;
  text: string;
  lang: string | undefined;
  ref: Ref<HTMLAnchorElement> | undefined;
  current: () => boolean;
}) {
  const router = useRouter({ warn: false });
  return (
    <a
      ref={ref}
      className="ui-touch-target inline-flex min-h-10 min-w-0 flex-wrap items-center gap-x-2 font-medium text-destination underline underline-offset-4"
      href={gameVisit(subjectHref(target, locale).href, origin, locale, realm, address)}
      onClick={(event) => {
        if (!current()) event.preventDefault();
        else remember(event, router?.history, origin, address);
      }}
    >
      <bdi lang={lang}>{text}</bdi>
      {peers && (
        <bdi dir="ltr" className="font-mono text-xs">
          {shortenIdentifier(target.id, peers)}
        </bdi>
      )}
    </a>
  );
}
