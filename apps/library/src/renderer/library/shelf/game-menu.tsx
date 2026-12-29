import { installedFrom, type Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@rezics/ui/shadcn/context-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import { Ellipsis, ListPlus } from 'lucide-react';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { SteamShortcutDialog } from '../../steam-shortcut';

export function GameMenu({
  game,
  label,
  children,
  favorite,
  tile = false,
  actions,
}: {
  game?: Instance;
  label: string;
  children: ReactElement;
  favorite?: ReactNode;
  tile?: boolean;
  actions: ReactNode;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [steam, setSteam] = useState(false);
  if (!actions) return children;
  const items = (
    <>
      {actions}
      {game && installedFrom(game) && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setSteam(true)}>
            <ListPlus /> Add to Steam
          </DropdownMenuItem>
        </>
      )}
    </>
  );
  const options = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            ref={trigger}
            variant="ghost"
            size={tile ? 'icon-sm' : 'icon-xs'}
            className={tile ? 'ui-touch-target' : 'ui-touch-target text-muted-foreground'}
            aria-label={(tile ? 'Options for ' : 'Game options for ') + label}
            title={game ? 'Game options' : 'Item options'}
          />
        }
      >
        <Ellipsis />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60" finalFocus={!steam}>
        {items}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger render={children} />
        <ContextMenuContent className="w-60" finalFocus={!steam}>
          {items}
        </ContextMenuContent>
      </ContextMenu>
      {tile ? (
        <div className="tile-actions">
          {favorite}
          {options}
        </div>
      ) : (
        options
      )}
      {steam && game && (
        <SteamShortcutDialog api={window.library} game={game} trigger={trigger} close={() => setSteam(false)} />
      )}
    </>
  );
}
