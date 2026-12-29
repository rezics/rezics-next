import type { CreativeTool, CreativeToolsApi, ToolReview } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@rezics/ui/shadcn/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { CircleAlert, Ellipsis, FolderSearch, RefreshCw, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Failure, Pending, useAction, useRemote } from '../../renderer/actions';
import { WorkflowInspector } from '../../renderer/creative-workflow';
import { ToolIcon } from './tool-icon';
import './tools.css';

export { ToolIcon };

const inactive = async (): Promise<CreativeTool[]> => [];
type Choice = { prior: CreativeTool | undefined; review: ToolReview };

export function useCreativeTools(api?: CreativeToolsApi) {
  const remote = useRemote(api?.listCreativeTools ?? inactive);
  const [choice, setChoice] = useState<Choice>();
  const picker = useAction();
  const { data, pending, error, accept, reload } = remote;
  useEffect(() => {
    if (!api || pending || error || !data?.some((item) => item.running)) return;
    // A long-running editor should not invalidate the whole library on every poll.
    let closed = false;
    const poll = async () => {
      try {
        const next = await api.listCreativeTools();
        if (closed) return;
        const changed =
          next.length !== data.length ||
          next.some((tool, index) => {
            const prior = data[index];
            return (
              !prior ||
              prior.revision !== tool.revision ||
              prior.running !== tool.running ||
              prior.last?.at !== tool.last?.at ||
              prior.last?.outcome !== tool.last?.outcome ||
              prior.last?.code !== tool.last?.code
            );
          });
        if (changed) accept(next);
        else timer = setTimeout(poll, 1800);
      } catch {
        if (!closed) reload();
      }
    };
    let timer = setTimeout(poll, 1800);
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [api, data, pending, error, accept, reload]);

  async function pick(prior?: CreativeTool) {
    const review = await api?.chooseCreativeTool();
    if (review) setChoice({ review, prior });
  }

  return {
    ...remote,
    picker,
    choice,
    pick,
    choose: () => void picker.run(() => pick()),
    closeReview: () => setChoice(undefined),
  };
}

type Tools = Omit<ReturnType<typeof useCreativeTools>, 'data'> & {
  data: CreativeTool[] | undefined;
  query?: string;
};
type Props = {
  tools: Tools;
  api: CreativeToolsApi;
  layout?: 'list' | 'grid';
  onSaved?: (tool: CreativeTool) => void;
  onOpened: (id: string) => void;
  onRemoved: (id: string) => void;
  onRelocated?: () => void;
  renderActions?: (tool: CreativeTool) => ReactNode;
};

function Review({
  api,
  review,
  prior,
  close,
  saved,
}: Choice & {
  api: CreativeToolsApi;
  close: () => void;
  saved: (tool: CreativeTool) => void;
}) {
  const action = useAction();
  const [name, setName] = useState(prior?.name ?? review.name);
  const updated = prior?.last?.outcome === 'changed' && prior.path === review.path;
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !action.pending) close();
      }}
    >
      <DialogContent className="library-dialog">
        <DialogHeader>
          <DialogTitle className="pe-6">
            {updated ? 'Review updated application' : prior ? 'Update tool location' : 'Add desktop application'}
          </DialogTitle>
          <DialogDescription>
            {updated
              ? 'The file at this location changed. Only save an update you trust.'
              : 'Choose an installed application you trust.'}{' '}
            Saving the shortcut does not start it. When opened, it runs with your account’s access.
          </DialogDescription>
        </DialogHeader>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void action.run(async () => saved(await api.saveCreativeTool(review.ticket, name, prior?.revision)));
          }}
        >
          <Label className="grid gap-2">
            Tool name
            <Input
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={action.pending}
            />
          </Label>
          {prior && prior.path !== review.path && (
            <div>
              <p className="muted">Previous location</p>
              <bdi className="wrap-anywhere">{prior.path}</bdi>
            </div>
          )}
          <div>
            <p className="muted">Application to open</p>
            <bdi className="wrap-anywhere">{review.path}</bdi>
          </div>
          <Failure error={action.error} />
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={action.pending} onClick={close}>
              Cancel
            </Button>
            <Button disabled={!name.trim() || action.pending} type="submit">
              {updated ? 'Save update' : prior ? 'Update location' : 'Save tool'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function problem({ running, last }: CreativeTool) {
  if (running || !last) return;
  switch (last.outcome) {
    case 'changed':
      return 'The executable changed. Check the update and locate it again before opening.';
    case 'missing':
      return 'Application not found. Reconnect the drive and retry, or locate the application.';
    case 'unavailable':
      return 'Cannot open this file. Check permissions or locate the installed executable.';
    case 'failed':
      return (
        'Failed to start or stopped unexpectedly' +
        (last.code === undefined ? '' : ' (exit ' + last.code + ')') +
        '. Try opening it directly or locate another installation.'
      );
  }
}

function RemoveShortcut({
  api,
  tool,
  close,
  removed,
}: {
  api: CreativeToolsApi;
  tool: CreativeTool;
  close: () => void;
  removed: () => void;
}) {
  const action = useAction();
  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next && !action.pending) close();
      }}
    >
      <AlertDialogContent className="library-dialog wrap-anywhere">
        <AlertDialogHeader>
          <AlertDialogTitle>
            Remove <bdi>{tool.name}</bdi> from the library?
          </AlertDialogTitle>
          <AlertDialogDescription>
            This removes the shortcut from every workspace. The application and its files stay on this computer.
            <bdi className="mt-2 block">{tool.path}</bdi>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Failure error={action.error} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={action.pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={action.pending}
            onClick={() =>
              void action.run(async () => {
                await api.forgetCreativeTool(tool.revision);
                removed();
              })
            }
          >
            Remove shortcut
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function LastAttempt({ tool }: { tool: CreativeTool }) {
  const { last } = tool;
  if (!last && !tool.running) return null;
  return (
    <DropdownMenuLabel className="grid gap-1">
      {last && <span>Last attempt · {new Date(last.at).toLocaleString()}</span>}
      {tool.running
        ? 'Closing REZICS Library leaves the application open. Close it before changing the shortcut.'
        : last?.outcome === 'opened'
          ? 'Start requested'
          : last?.outcome === 'closed' && 'Application process closed'}
    </DropdownMenuLabel>
  );
}

function Shortcut({
  api,
  tools,
  tool,
  remove,
  onOpened,
  actions,
}: {
  api: CreativeToolsApi;
  tools: Tools;
  tool: CreativeTool;
  remove: () => void;
  onOpened: Props['onOpened'];
  actions: ReactNode;
}) {
  const action = useAction();
  const issue = problem(tool);
  const label = issue ? 'Retry' : 'Open';
  const blocked = action.pending || !!tools.error;
  const id = 'tool-' + tool.id;
  const locate = () => void action.run(() => tools.pick(tool));

  function start() {
    // Open can be replaced by Running or Locate while the host request settles.
    document.getElementById(id)?.focus();
    void action.run(async () => {
      try {
        const result = await api.startCreativeTool(tool.revision);
        if (result.last?.outcome === 'opened' || result.last?.outcome === 'closed') onOpened(tool.id);
      } finally {
        tools.reload();
      }
    });
  }

  return (
    <li id={id} tabIndex={-1} className="tool-entry" aria-labelledby={id + '-title'} aria-describedby={id + '-path'}>
      <div className="tool-summary">
        <ToolIcon tool={tool} className="tool-icon" />
        <div>
          <h3 id={id + '-title'}>
            <bdi>{tool.name}</bdi>
          </h3>
          <bdi className="muted" id={id + '-path'}>
            {tool.path}
          </bdi>
        </div>
      </div>
      {issue && (
        <p className="tool-issue" role="status">
          <CircleAlert aria-hidden="true" size={15} />
          {issue}
        </p>
      )}
      <div className="tool-controls">
        {tool.running ? (
          <span className="tool-running" role="status">
            Running
          </span>
        ) : (
          <>
            {tool.last?.outcome !== 'changed' && (
              <Button
                size="sm"
                variant="secondary"
                className="ui-control-sm"
                aria-label={label + ' ' + tool.name}
                aria-describedby={id + '-path'}
                disabled={blocked}
                onClick={start}
              >
                {label}
              </Button>
            )}
            {issue && (
              <Button
                variant="outline"
                size="sm"
                className="ui-control-sm"
                aria-label={'Locate ' + tool.name}
                aria-describedby={id + '-path'}
                disabled={blocked}
                onClick={locate}
              >
                <FolderSearch />
                Locate
              </Button>
            )}
          </>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="ui-touch-target"
                title="Tool options"
                aria-label={'More options for ' + tool.name}
                aria-describedby={id + '-path'}
              />
            }
          >
            <Ellipsis />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64" align="end">
            <DropdownMenuGroup>
              <LastAttempt tool={tool} />
              {actions}
              <DropdownMenuItem disabled={blocked || tool.running} onClick={locate}>
                <FolderSearch />
                Locate
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={blocked || tool.running} variant="destructive" onClick={remove}>
                <Trash2 />
                Remove shortcut
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Failure error={action.error} reveal />
    </li>
  );
}

export function CreativeTools({
  tools,
  api,
  layout = 'list',
  onSaved,
  onRelocated,
  onOpened,
  onRemoved,
  renderActions,
}: Props) {
  const [removing, setRemoving] = useState<CreativeTool>();
  const [returnTo, setReturnTo] = useState<string>();

  useEffect(() => {
    if (!returnTo || tools.pending) return;
    const target = document.getElementById(returnTo);
    if (!target && returnTo !== 'creative-tools-title' && tools.query && !tools.error && onRelocated) {
      // The old location may be the very search that found this tool.
      onRelocated();
      requestAnimationFrame(() => document.getElementById(returnTo)?.focus());
    } else {
      (target ?? document.getElementById('creative-tools-title') ?? document.getElementById('library-search'))?.focus();
    }
    setReturnTo(undefined);
  }, [tools.pending, tools.query, tools.error, returnTo, onRelocated]);

  if (tools.query?.trim() && tools.data?.length === 0 && !tools.choice && !tools.error && !tools.picker.error)
    return null;

  return (
    <section aria-labelledby="creative-tools-title" className="tool-library">
      <div className="section-heading">
        <h2 id="creative-tools-title" tabIndex={-1}>
          Tools
        </h2>
        <div className="actions">
          <WorkflowInspector />
          <Button
            size="icon-sm"
            className="ui-touch-target"
            variant="ghost"
            title="Refresh tools"
            disabled={tools.pending}
            onClick={tools.reload}
            aria-label="Refresh tools"
          >
            <RefreshCw />
          </Button>
        </div>
      </div>
      <Failure error={tools.error} retry={tools.reload} />
      <Failure error={tools.picker.error} retry={tools.error ? undefined : tools.choose} reveal />
      {!tools.data && tools.pending && <Pending>Loading tools…</Pending>}
      {!!tools.data?.length && (
        <ul aria-label="Installed tools" className="tool-list" data-layout={layout}>
          {tools.data.map((tool) => (
            <Shortcut
              key={tool.revision}
              tool={tool}
              api={api}
              tools={tools}
              remove={() => setRemoving(tool)}
              onOpened={onOpened}
              actions={renderActions?.(tool)}
            />
          ))}
        </ul>
      )}
      {tools.choice && (
        <Review
          api={api}
          {...tools.choice}
          close={tools.closeReview}
          saved={(tool) => {
            tools.closeReview();
            setReturnTo('tool-' + tool.id);
            tools.reload();
            if (!tools.choice?.prior) onSaved?.(tool);
          }}
        />
      )}
      {removing && (
        <RemoveShortcut
          tool={removing}
          api={api}
          close={() => setRemoving(undefined)}
          removed={() => {
            onRemoved(removing.id);
            const items = tools.data ?? [];
            const index = items.findIndex((item) => item.id === removing.id);
            const neighbor = items[index + 1] ?? items[index - 1];
            setRemoving(undefined);
            setReturnTo(neighbor ? 'tool-' + neighbor.id : 'creative-tools-title');
            tools.reload();
          }}
        />
      )}
    </section>
  );
}
