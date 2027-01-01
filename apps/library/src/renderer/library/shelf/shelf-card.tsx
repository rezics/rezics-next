import type { Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import type { ReactNode } from 'react';
import { GameMenu } from './game-menu';

export type CardPosition = { position: number; total: number; compact: boolean; deferred: boolean };

export function ShelfCard({
  id,
  label,
  cover,
  children,
  position,
  total,
  game,
  actions,
  favorite,
  open,
  primary,
  issue,
}: CardPosition & {
  id: string;
  label: string;
  cover: ReactNode;
  children: ReactNode;
  game?: Instance;
  actions: ReactNode;
  favorite?: ReactNode;
  open: (trigger: HTMLButtonElement) => void;
  primary: { label: string; icon: ReactNode; disabled?: boolean; run: (trigger: HTMLButtonElement) => void };
  issue?: ReactNode;
}) {
  return (
    <li data-controller-row="" className="game-tile" aria-posinset={position} aria-setsize={total}>
      <GameMenu tile {...(game && { game })} label={label} favorite={favorite} actions={actions}>
        <button className="game-card" id={id} title={label} onClick={(event) => open(event.currentTarget)}>
          <span className="game-symbol">{cover}</span>
          <span className="game-description" id={id + '-description'}>
            {children}
          </span>
        </button>
      </GameMenu>
      <Button
        className="tile-primary ui-control-sm"
        variant="secondary"
        size="sm"
        id={id + '-action'}
        aria-label={primary.label + ' ' + label}
        aria-describedby={id + '-description'}
        disabled={primary.disabled}
        onClick={(event) => primary.run(event.currentTarget)}
      >
        {primary.icon}
        {primary.label}
      </Button>
      {issue}
    </li>
  );
}
