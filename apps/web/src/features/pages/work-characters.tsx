import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { characterFragment, characterReturn } from '../catalogue/game-content-visit';
import { CoverList } from './cover-list';
import { relationTargetHref } from './edition-work';
import type { Item } from './overview';
import { withSubjectVisitReturn } from './subject-visit-navigation';
import { editionDescriptionLabel } from './work-shelf';

type List = ComponentProps<typeof CoverList> & { routeHref: string; node: string; cursor: string | null };

function clue(item: Item) {
  return editionDescriptionLabel(item.summary?.description, item.label.text);
}

/** Only the supplied forward appearance window participates. A hidden row cannot affect a visible label. */
export function WorkCharacters({ items, value, returnTo, itemVisit, routeHref, node, cursor, ...props }: List) {
  const origin = returnTo && new URL(returnTo, 'https://rezics.invalid');
  const realm = value.context?.population.kind === 'realm' ? value.context.population.id : null;
  // An old Realm address can now resolve to Global. Never restore a row across that boundary.
  const sameWindow =
    origin &&
    origin.pathname.endsWith('/characters') &&
    origin.pathname.split('/')[3] === value.subject &&
    origin.searchParams.get('realm') === realm &&
    (origin.searchParams.get('node') ?? node) === node &&
    origin.searchParams.get('cursor') === cursor;
  const visible = items.filter((item) => !item.gated);
  const names = identityPeers(
    visible,
    (item) => item.id,
    (item) => [item.label.text],
  );
  const ties = identityPeers(
    visible,
    (item) => item.id,
    (item) => [item.label.text, clue(item)],
  );
  const occurrences = new Map<string, number>();
  for (const item of visible) {
    if (item.statement) occurrences.set(item.statement, (occurrences.get(item.statement) ?? 0) + 1);
  }
  const position = (item: Item) => {
    if (
      !sameWindow ||
      item.gated ||
      item.id !== item.summary?.id ||
      !item.statement ||
      occurrences.get(item.statement) !== 1 ||
      item.evidenceSlot?.property !== 'schema:character' ||
      item.evidenceSlot.target !== item.id
    )
      return;
    const hash = characterFragment(item.id, item.statement);
    if (characterReturn(hash)) return hash;
  };
  const root = useRef<HTMLDivElement>(null);
  const consumed = useRef(false);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (consumed.current || !root.current) return;
    consumed.current = true;
    const hash = new URL(routeHref, 'https://rezics.invalid').hash;
    const target = characterReturn(hash);
    if (!target || target.voice) return;
    const selected = visible.find((item) => position(item) === hash);
    const link = selected && root.current.querySelector<HTMLAnchorElement>(hash + ' a[data-slot="cover-card-title"]');
    if (!link) setMissing(true);
    const active = document.activeElement;
    if (active && active !== document.body && !root.current.contains(active)) return;
    const destination = link || root.current;
    destination.focus({ preventScroll: true });
    destination.scrollIntoView?.({ block: 'center' });
  }, [routeHref, items]);
  const labels = new Map<string, string>();
  const choices = items.map((item) => {
    if (item.gated || !names.has(item.id)) return item;
    const title = item.label.text || value.unlabelled;
    const peers = ties.get(item.id);
    const hint = (!peers && clue(item)) || shortenIdentifier(item.id, names.get(item.id));
    labels.set(item.id, title + ' · ' + hint);
    return { ...item, notes: [hint, ...item.notes] };
  });
  return (
    <div ref={root} tabIndex={-1} className="min-w-0 space-y-3 scroll-mt-32">
      {missing && (
        <p role="status">{m.character_relationships_return_changed({}, { locale: value.locale as never })}</p>
      )}
      {items.length ? (
        <CoverList
          {...props}
          items={choices}
          value={value}
          returnTo={returnTo}
          itemVisit={(item) => {
            const other = itemVisit?.(item);
            if (item.gated) return other;
            const hash = position(item);
            const linkLabel = labels.get(item.id);
            const destination =
              other?.href ??
              item.href ??
              relationTargetHref(
                { id: item.id, label: item.label.text || value.unlabelled },
                value.locale,
                value.context,
              );
            return {
              ...other,
              ...(linkLabel ? { linkLabel } : {}),
              ...(hash && returnTo
                ? {
                    rowId: hash.slice(1),
                    href: withSubjectVisitReturn(destination, returnTo.split('#')[0] + hash, value.locale),
                  }
                : {}),
            };
          }}
        />
      ) : null}
    </div>
  );
}
