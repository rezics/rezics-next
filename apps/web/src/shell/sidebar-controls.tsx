import { createContext, useContext, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { ListPlus, Star } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { defaultSidebar, publicDirectory, sectionTitle, subscription, toggleKey } from './sidebar-model';
import { shellFollowTypes } from './community-navigation';
import type { SidebarSettings } from './sidebar-settings';

export type SidebarController = {
  customize?: ReactNode;
  feedSession?: object | undefined;
  settings: SidebarSettings;
  enabled: boolean;
  pending: boolean;
  failed: boolean;
  retry: () => void;
  busy: boolean;
  save?: (settings: SidebarSettings, feedback?: 'inline') => Promise<boolean>;
};

export const SidebarContext = createContext<SidebarController>({
  settings: defaultSidebar,
  enabled: false,
  pending: false,
  failed: false,
  retry: () => {},
  busy: false,
});

export function useDirectoryHref(kind: 'zone' | 'realm') {
  return publicDirectory(kind, useContext(SidebarContext).settings);
}

export function StarAction({ item, name }: { item: string; name?: string }) {
  const { settings, busy, save } = useContext(SidebarContext);
  const starred = settings.favorites.includes(item);
  const label = starred ? m.sidebar_unstar() : m.sidebar_star();
  if (!save)
    return starred ? <Star aria-hidden className="size-3.5 shrink-0 fill-current text-muted-foreground" /> : null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={name ? label + ' · ' + name : label}
      title={label}
      className={
        starred ? 'ui-touch-target text-amber-600 dark:text-amber-400' : 'ui-touch-target text-muted-foreground'
      }
      disabled={busy}
      focusableWhenDisabled
      aria-pressed={starred}
      onClick={() =>
        void save({
          ...settings,
          favorites: toggleKey(settings.favorites, item),
          hidden: starred ? settings.hidden : settings.hidden.filter((key) => key !== item),
        })
      }
    >
      <Star aria-hidden className={starred ? 'fill-current' : ''} />
    </Button>
  );
}

/** Following rows edit private navigation preferences without changing the subscription. */
export function SidebarItemActions({ kind, id }: { kind: string; id: string }) {
  const { settings, busy, save } = useContext(SidebarContext);
  const [open, setOpen] = useState(false);
  if (!save || !id || !shellFollowTypes.some((type) => type === kind)) return null;
  const item = `${kind}:${id}`;
  const choices = settings.sections.filter(
    (section) => subscription(section.id) === kind || section.id.startsWith('custom:'),
  );
  if (!choices.length) return <StarAction item={item} />;
  return (
    <div className="inline-flex items-center">
      <StarAction item={item} />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger
          render={
            <Button type="button" variant="ghost" size="icon-sm" title={m.sidebar_add()} aria-label={m.sidebar_add()} />
          }
        >
          <ListPlus aria-hidden />
        </DialogTrigger>
        <DialogContent className="max-h-[85dvh] overflow-auto">
          <DialogTitle>{m.sidebar_add()}</DialogTitle>
          <div className="grid gap-1">
            {choices.map((section) => {
              const checked = section.items.includes(item);
              return (
                <Button
                  type="button"
                  key={section.id}
                  variant="ghost"
                  disabled={busy}
                  aria-pressed={checked}
                  className="justify-start whitespace-normal h-auto min-h-10 wrap-anywhere"
                  onClick={async () => {
                    const saved = await save({
                      ...settings,
                      hidden: checked ? settings.hidden : settings.hidden.filter((key) => key !== item),
                      sections: settings.sections.map((s) =>
                        s !== section
                          ? s
                          : {
                              ...s,
                              visible: !checked || s.visible,
                              items: checked ? s.items.filter((key) => key !== item) : [item, ...s.items],
                            },
                      ),
                    });
                    if (saved) setOpen(false);
                  }}
                >
                  <span aria-hidden>{checked ? '✓' : '+'}</span>
                  {sectionTitle(section)}
                </Button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
