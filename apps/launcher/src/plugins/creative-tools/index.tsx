import type { CreativeTool, CreativeToolsApi, ToolReview } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogHeader,
} from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { AppWindow, FolderSearch, Plus, RefreshCw, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { WorkflowInspector } from '../../renderer/creative-workflow';
import { Failure, Pending, useAction, useRemote } from '../../renderer/actions';
import { ConfirmAction } from '../../renderer/confirm-action';

const inactive = async (): Promise<CreativeTool[]> => [];
export function useCreativeTools(api?: CreativeToolsApi) {
  const remote = useRemote(api?.listCreativeTools ?? inactive);
  const [query, filter] = useState('');
  const running = remote.data?.some((item) => item.running);
  useEffect(() => {
    if (!api) filter('');
    if (!api || !running || remote.pending || remote.error) return;
    const timer = setTimeout(remote.reload, 1800);
    return () => clearTimeout(timer);
  }, [api, running, remote.pending, remote.error, remote.reload]);
  return { ...remote, query, filter };
}
type Tools = ReturnType<typeof useCreativeTools>;
export function ToolRail({ tools, close }: { tools: Tools; close: () => void }) {
  return (
    <>
      <div className="rail-search">
        <Search aria-hidden />
        <Input
          type="search"
          id="library-search"
          aria-label="Search tools"
          placeholder="Search tools"
          value={tools.query}
          onChange={(event) => tools.filter(event.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') close();
          }}
        />
      </div>
      <h2 className="px-2 pt-2 text-xs">On this computer</h2>
      <div className="grid flex-1 content-start gap-1">
        {tools.data?.map((tool) => (
          <Button
            key={tool.id}
            variant="ghost"
            className="h-auto min-w-0 justify-start text-start whitespace-normal"
            title={tool.path}
            onClick={() => {
              tools.filter('');
              close();
              requestAnimationFrame(() => document.getElementById('tool-' + tool.id)?.focus());
            }}
          >
            <AppWindow />
            <bdi className="wrap-anywhere">{tool.name}</bdi>
          </Button>
        ))}
        {tools.data?.length === 0 && <p className="px-2 text-xs muted">No tools added yet.</p>}
      </div>
    </>
  );
}

function Review({
  api,
  review,
  prior,
  close,
  saved,
}: {
  api: CreativeToolsApi;
  review: ToolReview;
  prior: CreativeTool | undefined;
  close: () => void;
  saved: () => void;
}) {
  const action = useAction();
  const [name, setName] = useState(prior?.name ?? review.name);
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !action.pending) close();
      }}
    >
      <DialogContent className="library-dialog">
        <DialogHeader>
          <DialogTitle>{prior ? 'Update tool location' : 'Add desktop application'}</DialogTitle>
          <DialogDescription>
            Choose an installed application you trust. Saving this shortcut does not start it. When opened, it runs with
            your account’s access.
          </DialogDescription>
        </DialogHeader>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void action.run(async () => {
              await api.saveCreativeTool(review.ticket, name, prior?.revision);
              saved();
            });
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
              {prior ? 'Update location' : 'Save tool'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LastAttempt({ tool }: { tool: CreativeTool }) {
  const { last } = tool;
  if (tool.running) return <p role="status">Running · Closing Launcher leaves the application open.</p>;
  if (!last) return null;
  const problem = {
    failed:
      'Could not start or the application stopped unexpectedly' +
      (last.code === undefined ? '' : ' (exit ' + last.code + ')') +
      '. Try opening it directly, or locate another installation.',
    missing: 'Application not found. Reconnect its drive and retry, or locate the moved application.',
    changed: 'The executable has changed. Check the update and locate the application again before opening it.',
    unavailable: 'Cannot open this file. Check its permissions or locate the installed executable.',
    opened: 'Start requested',
    closed: 'Application process closed',
  }[last.outcome];
  const error = last.outcome !== 'opened' && last.outcome !== 'closed';
  return (
    <div className="grid gap-1">
      <small className="muted">Last attempt · {new Date(last.at).toLocaleString()}</small>
      {error ? <Failure error={problem} /> : <p className="muted">{problem}</p>}
    </div>
  );
}

export function CreativeTools({ tools, api }: { tools: Tools; api: CreativeToolsApi }) {
  const [choice, setChoice] = useState<{ review: ToolReview; prior: CreativeTool | undefined }>();
  const action = useAction();
  const choose = (prior?: CreativeTool) =>
    void action.run(async () => {
      const review = await api.chooseCreativeTool();
      if (review) setChoice({ review, prior });
    });
  const match = tools.query.trim().toLocaleLowerCase();
  const visible = tools.data?.filter((item) =>
    [item.name, item.path].some((value) => value.toLocaleLowerCase().includes(match)),
  );
  return (
    <>
      <section aria-labelledby="creative-tools-title" className="stack">
        <div className="section-heading">
          <h1 id="creative-tools-title">Creative tools</h1>
          <div className="actions">
            <Button
              size="icon-sm"
              variant="ghost"
              disabled={tools.pending || action.pending}
              onClick={tools.reload}
              aria-label="Refresh tools"
            >
              <RefreshCw />
            </Button>
            <Button disabled={action.pending || !tools.data || !!tools.error} onClick={() => choose()}>
              <Plus />
              Add tool
            </Button>
          </div>
        </div>
        <Failure error={tools.error} retry={tools.reload} />
        <Failure error={action.error} />
        {!tools.data && tools.pending && <Pending>Loading tools…</Pending>}
        {tools.data?.length === 0 ? (
          <div className="flex items-start gap-3 py-2">
            <AppWindow className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="grid gap-1">
              <h2>Add an installed app like ComfyUI Desktop</h2>
              <p className="muted">
                Choose a Windows .exe or Linux executable, including AppImage. Installers, shortcuts and scripts are
                unsupported.
              </p>
            </div>
          </div>
        ) : visible?.length === 0 ? (
          <div>
            <p>No tools match this search.</p>
            <Button variant="link" onClick={() => tools.filter('')}>
              Clear search
            </Button>
          </div>
        ) : (
          <ul aria-label="Installed tools" className="divide-y">
            {visible?.map((tool) => (
              <li key={tool.id} tabIndex={-1} id={'tool-' + tool.id} className="flex flex-wrap items-start gap-4 py-4">
                <div className="grid min-w-0 flex-[1_1_280px] gap-2">
                  <h2 className="wrap-anywhere">
                    <bdi>{tool.name}</bdi>
                  </h2>
                  <bdi className="muted wrap-anywhere">{tool.path}</bdi>
                  <LastAttempt tool={tool} />
                </div>
                <div className="actions">
                  <Button
                    disabled={tool.running || tool.last?.outcome === 'changed' || action.pending}
                    onClick={() =>
                      void action.run(async () => {
                        const result = await api.startCreativeTool(tool.revision);
                        tools.accept([result, ...(tools.data ?? []).filter((entry) => entry.id !== result.id)]);
                      })
                    }
                  >
                    {tool.running
                      ? 'Running'
                      : tool.last && ['missing', 'failed', 'unavailable'].includes(tool.last.outcome)
                        ? 'Retry'
                        : 'Open'}
                  </Button>
                  <Button variant="outline" disabled={tool.running || action.pending} onClick={() => choose(tool)}>
                    <FolderSearch />
                    Locate
                  </Button>
                  <ConfirmAction
                    label="Remove"
                    title={'Remove ' + tool.name + ' from Tools?'}
                    description={
                      'Only the shortcut will be removed. The application and its files stay on this computer. ' +
                      tool.path
                    }
                    disabled={tool.running || action.pending}
                    destructive
                    confirm={async () => {
                      await api.forgetCreativeTool(tool.revision);
                      tools.reload();
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <WorkflowInspector />
      {choice && (
        <Review
          api={api}
          {...choice}
          close={() => setChoice(undefined)}
          saved={() => {
            setChoice(undefined);
            tools.filter('');
            tools.reload();
          }}
        />
      )}
    </>
  );
}
