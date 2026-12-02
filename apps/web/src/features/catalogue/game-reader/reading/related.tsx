import { useContext } from 'react';
import { pickText } from '@rezics/composition';
import { m } from '../../../../paraglide/messages.js';
import { subjectHref, subjectViewHref } from '../../../../subject/subject-href';
import { contextHref } from '../../../pages/context-navigation';
import { spoilerLevel } from '../../../pages/shared';
import { readGameRequirementEditions } from '../../game-requirements/read';
import type { GameReaderField, GameReaderReady } from '../model';
import { GameDestination } from './presentation';
import { GameDemoBundlesContext, GameDemoEditionPanels } from './demo-bundles';

export function GameEditionPreview({
  page,
  locale,
  realm,
  href,
}: {
  page: GameReaderReady;
  locale: string;
  realm?: string | undefined;
  href?: string | undefined;
}) {
  const demo = useContext(GameDemoBundlesContext);
  const editions = readGameRequirementEditions(page).slice(0, 4);
  if (!editions.length) return null;
  if (demo?.work === page.public.subject.id)
    return <GameDemoEditionPanels data={demo} editions={editions} locale={locale} realm={realm} href={href} />;
  return (
    <ul className="min-w-0 divide-y divide-border" data-slot="game-edition-preview">
      {editions.map((edition) => (
        <li key={edition.id}>
          <GameDestination
            href={contextHref(subjectViewHref(edition, locale, 'release'), realm)}
            lang={edition.language}
          >
            {edition.label}
          </GameDestination>
        </li>
      ))}
    </ul>
  );
}

export function GameExpansionPreview({
  field,
  page,
  locale,
  spoiler,
  realm,
  href,
}: {
  field: GameReaderField;
  page: GameReaderReady;
  locale: string;
  spoiler: number;
  realm?: string | undefined;
  href?: string | undefined;
}) {
  const o = { locale: locale as never };
  const title = field.label.text || m.subject_relations({}, o);
  const entries = new Map<string, ReturnType<typeof pickText>>();
  for (const row of field.statements) {
    if (row.value.type !== 'value' || typeof row.value.content !== 'string' || spoilerLevel(row) > spoiler) continue;
    const target = Object.hasOwn(page.public.related, row.value.content)
      ? page.public.related[row.value.content]
      : undefined;
    const label = pickText(target?.labels ?? {}, locale);
    if (label.text) entries.set(row.value.content, label);
  }
  if (entries.size === 0) return null;
  const observedCount = page.public.subject.relationCounts?.[field.property];
  return (
    <section data-slot="game-expansions" className="min-w-0 space-y-1 border-t border-border pt-3">
      <h2 lang={field.label.lang ?? undefined} className="text-xl font-semibold">
        {title}
        {observedCount === entries.size ? (
          <span className="ms-2 text-sm font-normal tabular-nums text-muted-foreground">
            {new Intl.NumberFormat(locale).format(observedCount)}
          </span>
        ) : null}
      </h2>
      <ul className="min-w-0 divide-y divide-border">
        {[...entries].slice(0, 5).map(([id, label]) => (
          <li key={id}>
            <GameDestination
              href={contextHref(subjectHref({ id, label: label.text }, locale).href, realm)}
              lang={label.lang ?? undefined}
              className="md:min-h-7 md:py-1"
            >
              {label.text}
            </GameDestination>
          </li>
        ))}
      </ul>
      {href ? <GameDestination href={href}>{m.subject_section_more({ label: title }, o)}</GameDestination> : null}
    </section>
  );
}
