import { pickText } from '@rezics/composition';
import { m } from '../../../../paraglide/messages.js';
import { subjectHref, subjectViewHref } from '../../../../subject/subject-href';
import { contextHref } from '../../../pages/context-navigation';
import { withSubjectVisitReturn } from '../../../pages/subject-visit-navigation';
import { spoilerLevel } from '../../../pages/shared';
import type { RequirementEdition } from '../../game-requirements/read';
import type { GameReaderField, GameReaderReady } from '../model';
import { GameDestination } from './presentation';

export function GameEditionPreview({
  editions,
  locale,
  realm,
  requirements,
  visitHref,
}: {
  editions: RequirementEdition[];
  locale: string;
  realm?: string | undefined;
  requirements?: string | undefined;
  visitHref?: string | undefined;
}) {
  if (!editions.length) return null;
  return (
    <ul className="min-w-0 divide-y divide-border/70" data-slot="game-edition-preview">
      {editions.map((edition) => (
        <li key={edition.id} className="flex min-w-0 flex-wrap items-center justify-between gap-x-5 py-2.5">
          <a
            href={contextHref(subjectHref(edition, locale).href, realm)}
            className="flex min-h-10 min-w-0 flex-1 basis-64 flex-col justify-center rounded-sm text-[0.9375rem] font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            <span lang={edition.language}>{edition.label}</span>
            {edition.platforms.length > 0 && (
              <span className="flex flex-wrap gap-x-3 text-sm font-normal text-muted-foreground">
                {edition.platforms.map((platform) => (
                  <span key={platform.id} lang={platform.language ?? undefined}>
                    {platform.label}
                  </span>
                ))}
              </span>
            )}
          </a>
          {requirements && (
            <GameDestination
              href={withSubjectVisitReturn(
                contextHref(subjectViewHref(edition, locale, 'requirements'), realm),
                visitHref ?? requirements,
                locale,
              )}
              className="min-h-9 gap-1 py-1 font-normal text-muted-foreground"
            >
              {m.subject_requirements({}, { locale: locale as never })}
            </GameDestination>
          )}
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
    <section data-slot="game-expansions" className="min-w-0 space-y-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4">
        <h2 lang={field.label.lang ?? undefined} className="text-xl font-semibold first-letter:uppercase">
          {title}
          {observedCount === entries.size ? (
            <span className="ms-2 text-sm font-normal tabular-nums text-muted-foreground">
              {new Intl.NumberFormat(locale).format(observedCount)}
            </span>
          ) : null}
        </h2>
        {href && entries.size > 5 && (
          <GameDestination
            aria-label={m.subject_view_all({ label: title }, o)}
            href={href}
            className="min-h-9 gap-1 font-medium"
          >
            {m.home_see_all({}, o)}
          </GameDestination>
        )}
      </div>
      <ul className="min-w-0 divide-y divide-border">
        {[...entries].slice(0, 5).map(([id, label]) => (
          <li key={id}>
            <GameDestination
              href={contextHref(subjectHref({ id, label: label.text }, locale).href, realm)}
              lang={label.lang ?? undefined}
              className="text-[0.9375rem] font-medium text-foreground"
            >
              {label.text}
            </GameDestination>
          </li>
        ))}
      </ul>
    </section>
  );
}
