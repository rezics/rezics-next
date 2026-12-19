import { createContext, useContext, type ReactNode } from 'react';
import { GamePublication } from './presentation';
import { cn } from '@rezics/ui/utils';

export const GameLeadMediaContext = createContext<ReactNode>(null);
export const GamePlayContext = createContext<ReactNode>(null);

/** A release uses the ordinary subject artwork rail, alongside the purchase and library controls. */
export function GameReleaseAction() {
  return useContext(GamePlayContext);
}

export const gameColumns =
  'grid min-w-0 items-start gap-y-5 lg:grid-cols-[minmax(0,1fr)_clamp(20rem,31%,24rem)] lg:gap-x-8 xl:gap-x-10';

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
  return (
    <header
      id="subject-identity"
      data-slot="subject-header"
      data-game-lead=""
      className="min-w-0 space-y-4 pt-3 wrap-anywhere sm:pt-5"
    >
      <div className="flex min-w-0 items-start justify-between gap-4">
        <div className="min-w-0">{title}</div>
        {menu}
      </div>
      <div className={cn(gameColumns, !gallery && !portrait && 'lg:grid-cols-1')}>
        {gallery && (
          <div data-slot="game-lead-media" className="min-w-0">
            {gallery}
          </div>
        )}
        {!gallery && portrait && <div className="w-full max-w-lg">{portrait}</div>}
        <div data-slot="subject-identity" className="min-w-0 space-y-3">
          {gallery && portrait && (
            <div data-slot="game-cover" className="w-full max-w-sm max-lg:float-start max-lg:me-4 max-lg:w-1/3">
              {portrait}
            </div>
          )}
          <div className="space-y-2 empty:hidden">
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
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-8 gap-y-3 empty:hidden">
        <div
          data-slot="subject-primary-actions"
          className="flex min-w-0 flex-wrap items-center gap-2 empty:hidden [&_section:has([data-add-to-collection])]:grid-cols-2 [&_[data-slot=subject-library-options]]:col-span-full [&_[data-slot=book-library-save-result]]:col-span-full [&_[data-subject-labels]]:col-span-full"
        >
          {actions}
        </div>
        {audience && <div className="min-w-0 empty:hidden">{audience}</div>}
      </div>
    </header>
  );
}
