import { createContext, useContext, type ReactNode } from 'react';
import { GamePublication } from './presentation';
import { cn } from '@rezics/ui/utils';

export const GameLeadMediaContext = createContext<ReactNode>(null);
export const GamePlayContext = createContext<ReactNode>(null);

/** A release uses the ordinary subject artwork rail, alongside the purchase and library controls. */
export function GameReleaseAction() {
  return useContext(GamePlayContext);
}

/** The selected screenshot doubles as the work artwork. A supplied cover fills the same space without a gallery. */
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
  const media = useContext(GameLeadMediaContext) ?? portrait;
  const play = useContext(GamePlayContext);
  return (
    <header
      id="subject-identity"
      data-slot="subject-header"
      data-game-lead=""
      className={cn(
        'grid min-w-0 items-start gap-y-4 pt-3 wrap-anywhere [reading-flow:grid-rows] sm:pt-5',
        media
          ? 'lg:grid-cols-[minmax(0,1.32fr)_minmax(22rem,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-8 xl:gap-x-10'
          : 'max-w-3xl',
      )}
    >
      <div className={cn('flex min-w-0 items-start justify-between gap-4', media && 'lg:col-start-2')}>
        <div className="min-w-0">{title}</div>
        {menu}
      </div>
      <div
        className={cn('contents', media && 'lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:grid lg:min-w-0 lg:gap-3')}
      >
        {media && (
          <div data-slot="game-lead-media" className="min-w-0">
            {media}
          </div>
        )}
        <div
          data-slot="subject-primary-actions"
          className="order-last flex min-w-0 flex-wrap items-center justify-center gap-2 empty:hidden [&_section:has([data-add-to-collection])]:grid-cols-2 [&_[data-slot=subject-library-options]]:col-span-full [&_[data-slot=book-library-save-result]]:col-span-full [&_[data-subject-labels]]:col-span-full"
        >
          {actions}
        </div>
      </div>
      <div
        data-slot="subject-identity"
        className={cn('flex min-w-0 flex-col gap-4 [reading-flow:flex-visual]', media && 'lg:col-start-2')}
      >
        <div className="min-w-0 space-y-3 empty:hidden">
          {identity}
          {rating}
        </div>
        <div className="min-w-0 space-y-3 text-[0.9375rem] leading-relaxed empty:hidden max-lg:order-1">
          {summary}
          {tags}
          <GamePublication />
        </div>
        {play}
        {audience && <div className="order-last empty:hidden">{audience}</div>}
      </div>
    </header>
  );
}
