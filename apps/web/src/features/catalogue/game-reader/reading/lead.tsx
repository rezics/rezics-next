import { createContext, useContext, type ReactNode } from 'react';
import { GameLeadContext, GamePublication, NovelLinks, previewFields, PreviewValues } from './presentation';
import { cn } from '@rezics/ui/utils';

export const GameLeadMediaContext = createContext<ReactNode>(null);
export const GamePlayContext = createContext<ReactNode>(null);

/** A release uses the ordinary subject artwork rail, alongside the purchase and library controls. */
export function GameReleaseAction() {
  return useContext(GamePlayContext);
}

export const GamePackagesContext = createContext<ReactNode>(null);

export function GameReleasePackages() {
  return useContext(GamePackagesContext);
}

export function GameLeadFacts() {
  const props = useContext(GameLeadContext);
  if (!props) return null;
  const [field] = previewFields(props, [
    props.page.public.subject.type === 'wd:Q689445' ? 'schema:author' : 'wdt:P178',
  ]);
  if (!field) return null;
  return (
    <div data-slot="game-lead-facts" data-property={field.property} className="min-w-0 text-base font-medium">
      <PreviewValues {...props} field={field} href={props.destinations?.credits} />
    </div>
  );
}

export const gameColumns =
  'grid min-w-0 items-start gap-y-5 [--game-rail:clamp(16rem,31%,24rem)] @2xl/game:gap-x-6 @5xl/game:gap-x-10';

export function GameLeadLayout({
  title,
  portrait,
  identity,
  summary,
  rating,
  actions,
  menu,
  tags,
  audience,
}: {
  title: ReactNode;
  portrait: ReactNode;
  identity: ReactNode;
  summary?: ReactNode;
  rating?: ReactNode;
  actions: ReactNode;
  menu?: ReactNode;
  tags?: ReactNode;
  audience?: ReactNode;
}) {
  const gallery = useContext(GameLeadMediaContext);
  const coverRail = !gallery && !!portrait;
  return (
    <header
      id="subject-identity"
      data-slot="subject-header"
      data-game-lead=""
      className="@container/game w-full min-w-0 space-y-4 pt-3 wrap-anywhere sm:pt-5"
    >
      <div className="flex min-w-0 items-start justify-between gap-4">
        <div className="min-w-0">
          {title}
          <NovelLinks />
        </div>
        {menu}
      </div>
      <div
        className={cn(
          gameColumns,
          gallery && '@2xl/game:grid-cols-[var(--game-rail)_minmax(0,1fr)] [reading-flow:grid-rows]',
        )}
      >
        <div
          className={cn(
            'min-w-0 space-y-4',
            coverRail &&
              '@2xl/game:grid @2xl/game:grid-cols-[var(--game-rail)_minmax(0,1fr)] @2xl/game:grid-rows-[auto_1fr] @2xl/game:items-start @2xl/game:gap-x-6 @2xl/game:gap-y-4 @2xl/game:space-y-0',
          )}
        >
          <div
            data-slot="subject-identity"
            className={cn('min-w-0 space-y-3', coverRail && '@2xl/game:contents @2xl/game:space-y-0')}
          >
            {portrait && (
              <div
                data-slot="game-cover"
                className="w-full max-w-sm @max-2xl/game:float-start @max-2xl/game:me-4 @max-2xl/game:w-1/3"
              >
                {portrait}
              </div>
            )}
            <div className={cn('min-w-0 space-y-3', coverRail && '@2xl/game:col-start-2 @2xl/game:row-span-2')}>
              <div className="min-w-0 space-y-2 empty:hidden">
                {identity}
                {rating}
              </div>
              <div className="clear-both space-y-3 text-[0.9375rem] leading-relaxed empty:hidden">
                {summary}
                {tags}
                <GamePublication />
              </div>
            </div>
          </div>
          <div
            data-slot="subject-primary-actions"
            className={cn('clear-both grid min-w-0 grid-cols-1 gap-3 empty:hidden', !gallery && 'max-w-sm')}
          >
            {actions}
          </div>
        </div>
        <div className={cn('min-w-0 space-y-4 empty:hidden', gallery && '@max-2xl/game:order-first')}>
          {gallery && (
            <div data-slot="game-lead-media" className="min-w-0">
              {gallery}
            </div>
          )}
          {audience}
        </div>
      </div>
    </header>
  );
}
