import { createFileRoute } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { selectedTool, tools, toolNames, toolHref } from '../../features/asset-tools/catalogue';
import { ToolWorkspace } from '../../features/asset-tools/workspace';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { PageHeading } from '../../shell/page-heading';

export const Route = createFileRoute('/catalogue/tools')({
  validateSearch: (value: Record<string, unknown>) => ({ tool: selectedTool(value.tool) }),
  head: ({ match }) => pageHead({ title: m.asset_tool_all() }, pageHeadContext(match.pathname)),
  component: ToolsPage,
});

function ToolsPage() {
  const { tool } = Route.useSearch();
  const locale = getLocale();
  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 py-6">
      <PageHeading>{m.asset_tool_all()}</PageHeading>
      <nav className="flex flex-wrap gap-2" aria-label={m.asset_tool_all()}>
        {toolNames.map((key) => {
          const { icon: Icon, label } = tools[key];
          return (
            <a
              key={key}
              className={buttonVariants({ variant: key === tool ? 'default' : 'outline' })}
              href={toolHref(locale, key)}
              aria-current={key === tool ? 'page' : undefined}
            >
              <Icon aria-hidden />
              {label()}
            </a>
          );
        })}
      </nav>
      <ToolWorkspace key={tool} tool={tool} locale={locale} />
    </div>
  );
}
