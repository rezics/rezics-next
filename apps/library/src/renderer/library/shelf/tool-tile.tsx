import type { CreativeTool, CreativeToolsApi } from '@rezics/launcher-contract';
import { AppWindow, ArrowUpRight, FolderSearch } from 'lucide-react';
import type { ReactNode } from 'react';
import { ToolIcon, ToolItem, type Tools } from '../../../plugins/creative-tools';
import { ShelfCard, type CardPosition } from './shelf-card';

export function ToolTile({
  api,
  tools,
  tool,
  position,
  actions,
  open,
  onOpened,
}: {
  api: CreativeToolsApi;
  tools: Tools;
  tool: CreativeTool;
  position: CardPosition;
  actions: ReactNode;
  open: () => void;
  onOpened: (id: string) => void;
}) {
  return (
    <ToolItem api={api} tool={tool} tools={tools} onOpened={onOpened} actions={actions}>
      {({ label, blocked, issue, start, locate, commands, error }) => {
        const changed = tool.last?.outcome === 'changed' || tool.last?.outcome === 'missing';
        return (
          <ShelfCard
            {...position}
            id={'tool-' + tool.id}
            label={tool.name}
            open={open}
            actions={commands}
            cover={
              <span className="item-art" data-kind="software">
                <ToolIcon tool={tool} className="tool-cover-icon" />
              </span>
            }
            primary={{
              label: tool.running ? 'Running' : changed ? 'Locate' : label,
              icon: tool.running ? <AppWindow /> : changed ? <FolderSearch /> : <ArrowUpRight />,
              disabled: blocked || tool.running,
              run: changed ? locate : start,
            }}
            issue={error}
          >
            <strong>
              <bdi>{tool.name}</bdi>
            </strong>
            <small className="muted tool-shelf-path" title={tool.path}>
              <bdi>{tool.path}</bdi>
            </small>
            {issue && <small className="tool-issue">{issue}</small>}
          </ShelfCard>
        );
      }}
    </ToolItem>
  );
}
