import { useGameText } from '../../game-text';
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
  const t = useGameText();
  if (!actions) return children;
  const items = (
    <>
      {actions}
      {game && installedFrom(game) && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setSteam(true)}>
            <ListPlus /> {t('Add to Steam', '添加到 Steam', '加入 Steam')}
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
            aria-label={
              (tile ? t('Options for ', '选项 ', '選項 ') : t('Game options for ', '游戏选项 ', '遊戲選項 ')) + label
            }
            title={game ? t('Game options', '游戏选项', '遊戲選項') : t('Item options', '项目选项', '項目選項')}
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
