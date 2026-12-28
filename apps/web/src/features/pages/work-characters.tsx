import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { isCastProperty } from '../../subject/cast';
import { DetailContext } from './subject-encyclopedia';
import { creditStreamHref } from './subject-streams';
import { viewNavigationHref } from './view-tabs';
import { characterFragment, characterReturn } from '../catalogue/game-content-visit';
import { characterChaptersHref } from '../catalogue/character-work-visit/chapter-link';
import { relationTargetHref } from './edition-work';
import { withSubjectVisitReturn } from './subject-visit-navigation';
import type { Item, OverviewValue, Section } from './overview-context';
import { characterHints } from './work-character-names';
import { workCharacterRows } from './character-directory/model';
import { CharacterDirectory, type CharacterSpoilerLevel } from './character-directory/view';

type List = {
  items: Item[];
  section: Extract<Section, { ok: true }>;
  value: OverviewValue;
  routeHref: string;
  node: string;
  cursor: string | null;
  returnTo: string | undefined;
  itemVisit?: (item: Item) => { details?: ReactNode } | undefined;
  heading: ReactNode;
  empty: ReactNode;
};

/** Only names in the current disclosed appearance window can affect a link or a return. */
export function WorkCharacters({
  items,
  section,
  value,
  returnTo,
  itemVisit,
  routeHref,
  node,
  cursor,
  heading,
  empty,
}: List) {
  const { navigation } = useContext(DetailContext);
  const cast = section.body.characterCastProperty;
  const castHref =
    isCastProperty(cast) && navigation?.tabs.some((tab) => tab.view === 'credits')
      ? creditStreamHref(viewNavigationHref(navigation, 'credits'), cast)
      : undefined;
  const origin = returnTo && new URL(returnTo, 'https://rezics.invalid');
  const realm = value.context?.population.kind === 'realm' ? value.context.population.id : null;
  const sameWindow =
    origin &&
    origin.pathname.endsWith('/characters') &&
    origin.pathname.split('/')[3] === value.subject &&
    origin.searchParams.get('realm') === realm &&
    (origin.searchParams.get('node') ?? node) === node &&
    origin.searchParams.get('cursor') === cursor;
  const root = useRef<HTMLDivElement>(null);
  const consumed = useRef(false);
  const [missing, setMissing] = useState<string | null>();
  useEffect(() => {
    if (consumed.current || !root.current) return;
    consumed.current = true;
    const target = characterReturn(new URL(routeHref, 'https://rezics.invalid').hash);
    if (!target) return;
    const selected =
      sameWindow &&
      items.find(
        (item) =>
          item.id === target.character &&
          item.statement === target.statement &&
          !item.gated &&
          item.id === item.summary?.id &&
          item.evidenceSlot?.property === 'schema:character' &&
          item.evidenceSlot.target === item.id,
      );
    const article =
      selected &&
      root.current.querySelector(`[data-appearance="${target.statement}"][data-character="${target.character}"]`);
    const link =
      article &&
      article.querySelector<HTMLAnchorElement>(
        target.performance
          ? `[data-character-performer="${target.performance.person}"][data-performance="${target.performance.statement}"] a`
          : 'h3 a',
      );
    if (!link) setMissing(cursor);
    const active = document.activeElement;
    if (active && active !== document.body && !root.current.contains(active)) return;
    const destination = link || root.current;
    destination.focus({ preventScroll: true });
    destination.scrollIntoView?.({ block: 'center' });
  }, [routeHref, items, sameWindow, cursor]);

  const byStatement = new Map(items.map((item) => [item.statement, item]));
  const work =
    value.subject &&
    relationTargetHref(
      { id: value.subject, label: value.subjectLabel ?? value.unlabelled },
      value.locale,
      value.context,
    );
  const characters = (level: CharacterSpoilerLevel) => {
    const rows = workCharacterRows(items, section, value, level, sameWindow ? returnTo : undefined);
    const visible = new Set(rows.map((row) => row.key));
    const hintFor = characterHints(items.filter((item) => item.statement && visible.has(item.statement)));
    return rows.map((row) => {
      const item = byStatement.get(row.key);
      const details = item && itemVisit?.(item)?.details;
      const hint = item && hintFor(item);
      const chapters = (intent: 'appearance' | 'recap') => {
        if (!work || !item || item.gated || (intent === 'recap' && row.level !== 0)) return;
        const href = characterChaptersHref(work, value.subjectType, row.id, value.realm, intent);
        return href && sameWindow && returnTo
          ? withSubjectVisitReturn(href, returnTo.split('#')[0] + characterFragment(row.id, row.key), value.locale)
          : href;
      };
      return {
        ...row,
        chapters: chapters('appearance'),
        recap: chapters('recap'),
        ...(hint ? { hint } : {}),
        ...(details ? { evidence: details } : {}),
      };
    });
  };
  const o = { locale: value.locale as never };
  return (
    <div ref={root} tabIndex={-1} className="min-w-0 space-y-3 scroll-mt-32 outline-none">
      {missing === cursor && <p role="status">{m.character_relationships_return_changed({}, o)}</p>}
      <CharacterDirectory
        heading={heading}
        castHref={castHref}
        characters={characters}
        windowSize={items.length}
        cursor={cursor}
        locale={value.locale}
        reader={value.reader}
        link={value.link}
        empty={empty}
      />
    </div>
  );
}
