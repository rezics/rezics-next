import { XIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Drawer as DrawerPrimitive } from '@base-ui/react/drawer';
import { Button } from '../shadcn/button.tsx';
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from '../shadcn/drawer.tsx';

const doneLabels: Record<string, string> = {
  de: 'Fertig',
  en: 'Done',
  es: 'Listo',
  fr: 'Terminé',
  ja: '完了',
  ko: '완료',
  'zh-Hans': '完成',
  'zh-Hant': '完成',
};

interface DrawerPanelProps {
  open: boolean;
  onOpenChange: NonNullable<DrawerPrimitive.Root.Props['onOpenChange']>;
  title: ReactNode;
  description?: ReactNode;
  identity?: string | undefined;
  id?: string;
  children: ReactNode;
  closeLabel?: string;
  closeControlId?: string;
  before?: ReactNode;
  className?: string;
  onOpenChangeComplete?: DrawerPrimitive.Root.Props['onOpenChangeComplete'];
  finalFocus?: DrawerPrimitive.Popup.Props['finalFocus'];
  side: 'bottom' | 'left';
}

export function BottomSheet(props: Omit<DrawerPanelProps, 'side'>) {
  return <DrawerPanel {...props} side="bottom" />;
}

export function DrawerPanel({
  side,
  open,
  onOpenChange,
  title,
  description,
  identity,
  id,
  children,
  closeLabel,
  closeControlId,
  before,
  className,
  onOpenChangeComplete,
  finalFocus,
}: DrawerPanelProps) {
  const sidebar = side === 'left';
  const locale = typeof document === 'undefined' ? 'en' : document.documentElement.lang;
  const label = closeLabel ?? doneLabels[locale] ?? doneLabels[locale.split('-')[0]!] ?? 'Done';
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={onOpenChangeComplete}
      swipeDirection={sidebar ? 'left' : 'down'}
      showSwipeHandle={!sidebar}
    >
      <DrawerContent
        id={id}
        className={
          sidebar
            ? 'h-dvh w-[min(22rem,90vw)] rounded-none border-0 border-r border-black/20 dark:border-white/25 [--drawer-inset:0px] pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)]'
            : 'max-h-[85dvh]'
        }
        finalFocus={finalFocus}
      >
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2">
            {before}
            {identity ? (
              <>
                <DrawerTitle className="sr-only">{title}</DrawerTitle>
                <DrawerDescription className="line-clamp-3 min-w-0 flex-1 text-start text-base font-semibold text-foreground wrap-anywhere">
                  <bdi>{identity}</bdi>
                </DrawerDescription>
              </>
            ) : (
              <DrawerTitle className="min-w-0 flex-1 text-start [overflow-wrap:anywhere]">{title}</DrawerTitle>
            )}
            <DrawerClose
              render={
                <Button
                  variant="ghost"
                  size={identity ? 'icon-sm' : 'sm'}
                  className="ui-control-sm shrink-0"
                  data-responsive-control-id={closeControlId}
                />
              }
            >
              {identity ? (
                <>
                  <XIcon aria-hidden />
                  <span className="sr-only">{label}</span>
                </>
              ) : (
                label
              )}
            </DrawerClose>
          </div>
          <div
            data-slot={sidebar ? 'sidebar-body' : 'bottom-sheet-body'}
            tabIndex={0}
            className={`min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${className ?? ''}`}
          >
            {description && !identity ? (
              <DrawerDescription className="mb-4 min-w-0 [overflow-wrap:anywhere]">{description}</DrawerDescription>
            ) : null}
            {children}
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
