import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { ArrowUpRight, X } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { tools, toolHref, type Settings, type Tool } from './catalogue';
import type { PreviewReference } from './selection';
import { ToolWorkspace } from './workspace';

// Catalogue previews can host a built-in sample without opening the file workspace.
export { tools, type Tool } from './catalogue';
export { ToolSample } from './workspace';

/** The canvas needs the full phone width and its own drag gestures, including vertical orbit. */
export function AssetToolEntry({
  locale,
  tool,
  settings,
  reference,
}: {
  locale: string;
  tool: Tool;
  settings: Settings;
  reference?: PreviewReference | undefined;
}) {
  const { icon: Icon, label } = tools[tool];
  const o = { locale: locale as never };
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className="h-auto min-h-11 min-w-0 max-w-full flex-auto whitespace-normal wrap-anywhere sm:flex-none"
          />
        }
      >
        <Icon aria-hidden />
        {m.asset_tool_preview({}, o)}
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="max-h-dvh max-w-full grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-none p-0 sm:max-h-[calc(100dvh-2rem)] sm:max-w-[min(76rem,100vw-2rem)] sm:rounded-2xl"
      >
        <div className="flex min-w-0 items-center gap-3 border-b px-4 py-2 sm:px-6">
          <DialogTitle className="flex min-w-0 flex-1 items-center gap-2 leading-snug wrap-anywhere">
            <Icon aria-hidden className="size-5 shrink-0" />
            {label({}, o)}
          </DialogTitle>
          <DialogClose
            render={
              <Button
                variant="ghost"
                size="icon"
                className="size-11"
                aria-label={m.catalogue_file_inspection_close({}, o)}
              />
            }
          >
            <X aria-hidden />
          </DialogClose>
        </div>
        <div className="min-w-0 space-y-4 overflow-y-auto overscroll-contain p-4 sm:px-6">
          <ToolWorkspace tool={tool} locale={locale} settings={settings} reference={reference} startEmpty />
          <a className={buttonVariants({ variant: 'ghost', size: 'sm' })} href={toolHref(locale, tool)}>
            {m.asset_tool_all({}, o)}
            <ArrowUpRight aria-hidden />
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
