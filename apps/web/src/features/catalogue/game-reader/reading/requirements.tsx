import { m } from '../../../../paraglide/messages.js';
import { subjectViewHref } from '../../../../subject/subject-href';
import { contextHref } from '../../../pages/context-navigation';
import { withSubjectVisitReturn } from '../../../pages/subject-visit-navigation';
import { readGameRequirementEditions } from '../../game-requirements/read';
import { GameRequirementsEditions } from '../../game-requirements/section';
import type { GameReaderReady } from '../model';
import { GameDestination } from './presentation';

export function GameOverviewRequirements({
  href,
  page,
  locale,
  realm,
  visitHref,
  unavailable,
}: {
  href: string;
  page: GameReaderReady | undefined;
  locale: string;
  realm?: string | undefined;
  visitHref?: string | undefined;
  unavailable: boolean;
}) {
  const o = { locale: locale as never };
  const title = m.subject_requirements({}, o);
  const editions = page ? readGameRequirementEditions(page).slice(0, 3) : [];
  return (
    <section data-slot="game-overview-requirements" className="min-w-0 space-y-3 border-t border-border pt-5">
      <h2 className="text-xl font-semibold">{title}</h2>
      {unavailable ? (
        <p role="status" className="text-sm text-muted-foreground">
          {m.release_fidelity_related_unavailable({}, o)}
        </p>
      ) : (
        <GameRequirementsEditions
          editions={editions}
          locale={locale}
          copy={{
            title,
            allPlatforms: m.subject_requirements_platforms({}, o),
            emptyRelease: m.subject_requirements_empty({}, o),
            chooseEdition: m.subject_requirements_choose_edition({}, o),
          }}
          releaseHref={(edition) =>
            withSubjectVisitReturn(
              contextHref(subjectViewHref(edition, locale, 'requirements'), realm),
              visitHref ?? href,
              locale,
            )
          }
        />
      )}
      <GameDestination href={href}>{m.subject_section_more({ label: title }, o)}</GameDestination>
    </section>
  );
}
