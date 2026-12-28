import { createFileRoute } from '@tanstack/react-router';
import { selectedTool } from '../../features/asset-tools/selection';
import { ToolNavigation, ToolWorkspace } from '../../features/asset-tools/workspace';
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
      <ToolNavigation tool={tool} locale={locale} />
      <ToolWorkspace key={tool} tool={tool} locale={locale} />
    </div>
  );
}
