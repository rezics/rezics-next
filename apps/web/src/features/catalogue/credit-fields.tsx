import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';

export function AddArtist({ href, locale }: { href: string; locale: string }) {
  const o = { locale: locale as never };
  return (
    <a
      className={buttonVariants({ variant: 'outline', className: 'ui-control' })}
      href={href + '/relation-edit?property=schema%3Acontributor'}
      target="_blank"
      rel="noopener noreferrer"
    >
      {m.relation_credit_add_artist({}, o)}
      <span className="sr-only"> · {m.guide_new_tab({}, o)}</span>
    </a>
  );
}

export type ScopedTargetSearch = (
  text: string,
  signal: AbortSignal,
  targets?: readonly string[],
) => Promise<readonly EntityPickerSubject[]>;

type IdentifiedTarget = EntityPickerSubject & { peerIds?: string[] };
export function distinguishTargets(items: readonly EntityPickerSubject[]): IdentifiedTarget[] {
  return items.map((item) => {
    const peers = items.filter((other) => !item.title || other.title === item.title).map((other) => other.id);
    return item.title && peers.length === 1
      ? item
      : {
          ...item,
          peerIds: peers,
          typeLabel: [shortenIdentifier(item.id, peers), item.typeLabel].filter(Boolean).join(' · '),
        };
  });
}

export function targetPeers(item: IdentifiedTarget | undefined) {
  return item?.peerIds ?? [];
}

export function targetChoices(search: ScopedTargetSearch, targets: readonly string[]) {
  return async (text: string, signal: AbortSignal) => {
    if (!targets.length) return [];
    return distinguishTargets(
      (await search(text, signal, targets)).filter((item) => item.types.some((type) => targets.includes(type))),
    );
  };
}

export function creditLabel(property: string, locale: string) {
  const o = { locale: locale as never };
  if (property === 'wdt:P3831') return m.subject_credit_role({}, o);
  if (property === 'wdt:P1932') return m.subject_credit_named({}, o);
}

/** Display order only. The authoring and command order stay intact. */
export function roleFirst<T extends { property: { id: string } }>(parts: readonly T[]) {
  return parts.toSorted((a, b) => Number(b.property.id === 'wdt:P3831') - Number(a.property.id === 'wdt:P3831'));
}
