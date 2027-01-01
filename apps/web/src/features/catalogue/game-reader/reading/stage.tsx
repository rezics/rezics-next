import { pickText } from '@rezics/composition';
import type { SubjectRead } from '@rezics/client';
import { ExternalLink } from 'lucide-react';
import { m } from '../../../../paraglide/messages.js';
import { subjectViewHref } from '../../../../subject/subject-href';
import { contextHref } from '../../../pages/context-navigation';
import { gameUuid } from '../../game-profile';
import { editionProperty, gameReleaseTarget } from '../../work-release-cards';
import type { GameDefinitions } from '../contents';
import type { GameAccess, Stage } from '../access';

export function stageLabel(stage: Stage, locale: string) {
  const options = { locale: locale as never };
  switch (stage) {
    case 'demo':
      return m.game_stage_demo({}, options);
    case 'playtest':
      return m.game_stage_test({}, options);
    case 'early-access':
      return m.game_stage_early({}, options);
    case 'full':
      return m.game_stage_full({}, options);
  }
}

const link =
  'ui-touch-target inline-flex max-w-full items-center gap-1 text-sm font-medium text-destination hover:underline';

function Outlet({ url, label }: { url: URL; label: string }) {
  return (
    <a href={url.href} target="_blank" rel="noopener noreferrer nofollow" className={link}>
      <span>
        {label} · <bdi dir="ltr">{url.host}</bdi>
      </span>
      <ExternalLink className="size-3.5 shrink-0" aria-hidden />
    </a>
  );
}

export function ReleaseStage({
  access,
  today,
  locale,
  subject,
  related,
  definitions,
  realm,
}: {
  access: GameAccess;
  today: string;
  locale: string;
  subject: SubjectRead['subject'];
  related: SubjectRead['related'] | undefined;
  definitions: GameDefinitions | undefined;
  realm: string | undefined;
}) {
  const o = { locale: locale as never };
  if (!access) return null;
  if (access.state === 'unknown') return <p className="text-sm">{m.game_stage_unclear({}, o)}</p>;
  const { stage, start, end, eligibility, applyThrough, transfer, application, feedback, sources } = access;
  const ended = end && end < today;
  const accepting = !ended && application && applyThrough && today <= applyThrough;
  return (
    <section className="min-w-0 space-y-1 text-sm wrap-anywhere" data-slot="game-access-stage">
      <h3 className="font-semibold">{stageLabel(stage, locale)}</h3>
      {start && today < start && <p>{m.game_stage_scheduled({ day: start }, o)}</p>}
      {end && <p>{ended ? m.game_stage_ended({ day: end }, o) : m.game_stage_until({ day: end }, o)}</p>}
      {!ended && eligibility && <p>{eligibility}</p>}
      {accepting && <p>{m.game_stage_apply_by({ day: applyThrough }, o)}</p>}
      {transfer ? <p>{transfer}</p> : stage !== 'full' && <p>{m.game_stage_unknown_save({}, o)}</p>}
      <div className="flex flex-wrap items-center gap-x-4">
        {accepting && <Outlet url={application} label={m.game_stage_apply({}, o)} />}
        {feedback && <Outlet url={feedback} label={m.game_stage_feedback({}, o)} />}
        {sources.map((url) => (
          <Outlet url={url} key={url.href} label={m.subject_source({}, o)} />
        ))}
      </div>
      {definitions &&
        related &&
        (subject.statements[editionProperty] ?? []).flatMap((row) => {
          const id = row.value.type === 'value' ? row.value.content : undefined;
          if (
            typeof id !== 'string' ||
            !gameUuid.test(id) ||
            row.property.id !== editionProperty ||
            row.property.data_type !== 'wikibase-item' ||
            row.rezics.release !== subject.release ||
            (row.rank !== 'normal' && row.rank !== 'preferred') ||
            row.qualifiers.some((part) => part.property.id !== 'wdt:P31')
          )
            return [];
          const item = related[id];
          if (!item || item.redirect !== undefined || !gameReleaseTarget(definitions, item.type)) return [];
          const title = pickText(item.labels, locale).text;
          if (!title) return [];
          const href = contextHref(subjectViewHref({ id, label: title }, locale, 'editions'), realm);
          return [
            <a key={row.id} className={link} href={href}>
              {m.game_stage_other({ title }, o)}
            </a>,
          ];
        })}
    </section>
  );
}
