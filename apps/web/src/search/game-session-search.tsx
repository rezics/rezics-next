import { lazy, Suspense, useState } from 'react';
import { pickText } from '@rezics/composition';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useOperation } from '../kernel/exposure';
import { Minutes, SessionAccess } from '../library/game-backlog/session-fields';
import { gameRelease } from '../library/playlog';
import { shelfHref } from '../library/shelf/shelf-params';
import { m } from '../paraglide/messages.js';
import { useAdvancedSearch } from './advanced-admission';
import { useConditionComposition } from './condition-composition';
import { gameSessionCondition, validGamePlan, type GamePlan } from './game-session';
import type { ReleaseSearchSubjectSelection } from './release-search';
import type { SearchLoaderDeps } from './search-params';
import type { SearchPageData } from './search-query-contract';

const PlatformPicker = lazy(() =>
  import('./release-criteria-form').then(({ ReleaseSearchSubjectPicker }) => ({ default: ReleaseSearchSubjectPicker })),
);
const link = 'ui-touch-target inline-flex items-center text-sm font-medium text-destination hover:underline';

export function GameSessionSearch({
  state,
  plan,
  locale,
  hrefFor,
  groups,
  hide,
  onHide,
}: {
  state: SearchLoaderDeps;
  plan: GamePlan;
  locale: string;
  hrefFor(state: SearchLoaderDeps): string;
  groups: SearchPageData['groups'];
  hide: boolean;
  onHide: ((hide: boolean) => void) | undefined;
}) {
  const advanced = useAdvancedSearch();
  const library = useOperation('library_entry.list');
  const [expanded, expand] = useState(!!state.condition);
  const [mode, setMode] = useState(plan.mode);
  const [players, setPlayers] = useState(plan.players);
  const [minutes, setMinutes] = useState(plan.minutes);
  const [pending, setPending] = useState(false);
  const composition = useConditionComposition('game-session');
  const [composing, compose] = useState(false);
  const [platform, setPlatform] = useState<ReleaseSearchSubjectSelection | undefined>(() => {
    if (!plan.platform) return;
    const value = groups
      .find((g) => g.property === 'schema:gamePlatform')
      ?.values.find((v) => v.value === plan.platform);
    return { id: plan.platform, label: value ? pickText(value.labels, locale).text : shortenIdentifier(plan.platform) };
  });
  if (!advanced) return null;
  const draft = { mode, players, minutes, platform: platform?.id ?? '' };
  const valid = !pending && validGamePlan(draft);
  const href = valid
    ? hrefFor({
        ...state,
        type: gameRelease,
        condition: gameSessionCondition(draft),
        cursor: undefined,
      })
    : undefined;
  const modes = [
    { value: '', label: m.search_book_band_any() },
    { value: 'local-coop', label: m.search_game_local() },
    { value: 'online-coop', label: m.search_game_online() },
    { value: 'solo', label: m.search_game_solo() },
  ];
  return (
    <NativeDisclosure
      open={expanded}
      onToggle={(event) => expand(event.currentTarget.open)}
      className="my-2 border-y text-sm"
      label={[m.library_backlog_title(), plan.mode && modes.find((item) => item.value === plan.mode)?.label]
        .filter(Boolean)
        .join(' · ')}
    >
      {expanded && (
        <div className="grid gap-3 pb-3">
          <p className="max-w-prose text-muted-foreground">{m.search_game_hint()}</p>
          <div className="grid min-w-0 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_7rem_9rem_1fr]">
            <ChoiceField label={m.search_game_mode()} value={mode} onValueChange={setMode} items={modes} wrap />
            <Minutes label={m.search_game_people()} value={players} change={setPlayers} />
            <Minutes label={m.library_backlog_budget()} value={minutes} change={setMinutes} />
            <div
              className="min-w-0"
              {...composition.handlers}
              onCompositionStart={() => compose(true)}
              onCompositionEnd={() => compose(false)}
              onBlur={() => compose(false)}
            >
              <Suspense fallback={m.candidate_loading()}>
                <PlatformPicker
                  name="platform"
                  label={m.library_backlog_device()}
                  locale={locale}
                  selection={platform}
                  onSelection={setPlatform}
                  invalid={false}
                  composing={composing}
                  composition={composition}
                  onPendingChange={setPending}
                />
              </Suspense>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a href={href} aria-disabled={!href} className={buttonVariants({ size: 'sm' })}>
              {m.search_apply()}
            </a>
            {library && (
              <a className={link} href={shelfHref(locale, { type: gameRelease })}>
                {m.library_playlog_releases()}
              </a>
            )}
            {onHide && state.type === gameRelease && (
              <label className="ui-touch-target inline-flex items-center gap-2">
                <input type="checkbox" checked={hide} onChange={(event) => onHide(event.currentTarget.checked)} />
                {m.search_game_hide()}
              </label>
            )}
          </div>
        </div>
      )}
    </NativeDisclosure>
  );
}

export function GameSessionCheck({
  id,
  plan,
  locale,
  signedIn,
}: {
  id: string;
  plan: GamePlan;
  locale: string;
  signedIn: boolean;
}) {
  const [answer, confirm] = useState('');
  const copies = useOperation('copy.list');
  if (!plan.platform && !(signedIn && copies)) return null;
  return (
    <div className="mx-4 flex min-w-0 flex-wrap items-end gap-x-5 gap-y-2 pb-3 text-sm sm:mx-6">
      {plan.platform && <SessionAccess platform={plan.platform} value={answer} change={confirm} />}
      {signedIn && copies && (
        <a className={link} href={'/' + locale + '/library/copies?subjectId=' + encodeURIComponent(id)}>
          {m.library_copy_heading()}
        </a>
      )}
    </div>
  );
}
