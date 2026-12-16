import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowUpRight } from 'lucide-react';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { suggestedTool, tools, toolHref, type Settings } from './catalogue';
import { ToolWorkspace } from './workspace';

export function AssetToolEntry({
  locale,
  kind,
  formats,
  settings,
}: {
  locale: string;
  kind: string | undefined;
  formats: string[];
  settings: Settings;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const tool = suggestedTool(kind, formats);
  if (!tool) return null;
  const { icon: Icon, label } = tools[tool];
  const o = { locale: locale as never };
  return (
    <section className="min-w-0 space-y-3" aria-label={label({}, o)}>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          type="button"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => setOpen(!open)}
        >
          <Icon aria-hidden />
          {label({}, o)}
        </Button>
        <a className={buttonVariants({ variant: 'ghost', size: 'sm' })} href={toolHref(locale, tool)}>
          {m.asset_tool_all({}, o)}
          <ArrowUpRight aria-hidden />
        </a>
      </div>
      {open && (
        <div id={id}>
          <ToolWorkspace tool={tool} locale={locale} settings={settings} />
        </div>
      )}
    </section>
  );
}
