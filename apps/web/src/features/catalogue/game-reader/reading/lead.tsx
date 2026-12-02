import { createContext, useContext, type ReactNode } from 'react';
import { cn } from '@rezics/ui/utils';

export const GameLeadMediaContext = createContext<ReactNode>(null);

/** Keep one title and one set of actions in the ordinary Game subject header. */
export function GameLeadLayout({
  title,
  portrait,
  identity,
  actions,
  children,
}: {
  title: ReactNode;
  portrait: ReactNode;
  identity: ReactNode;
  actions: ReactNode;
  children?: ReactNode;
}) {
  const media = useContext(GameLeadMediaContext);
  return (
    <header id="subject-identity" data-slot="subject-header" data-game-lead="" className="min-w-0 space-y-4">
      {title}
      <div
        className={cn(
          'grid min-w-0 items-start gap-5 md:gap-6',
          media && 'md:grid-cols-[minmax(0,2fr)_minmax(15rem,1fr)]',
        )}
      >
        {media ? (
          <div data-slot="game-lead-media" className="min-w-0">
            {media}
          </div>
        ) : null}
        <div
          data-slot="subject-identity"
          className={cn(
            'grid min-w-0 grid-cols-[minmax(3rem,5.25rem)_minmax(0,1fr)] items-start gap-3',
            media && 'md:grid-cols-1 md:gap-4',
          )}
        >
          <div data-slot="game-lead-portrait" className={cn('w-full', media && 'md:w-28')}>
            {portrait}
          </div>
          <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">{identity}</div>
        </div>
      </div>
      {actions ? (
        <div data-slot="subject-primary-actions" className="min-w-0 border-y border-border py-3">
          {actions}
        </div>
      ) : null}
      {children}
    </header>
  );
}
