import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Identifier } from './identifier';
import type { WorkbenchContext, WorkbenchContribution } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import type { DesktopApi } from '../shared/desktop';
import { Failure, useAction, useRemote } from './actions';

export type ContributionsApi = Pick<DesktopApi, 'workbenchContext' | 'runWorkbenchCommand' | 'onExtensionsChanged'>;

export function useContributions(api: ContributionsApi, instanceId?: string) {
  const { data, pending, error, reload } = useRemote(
    useCallback(() => {
      if (typeof api.workbenchContext !== 'function') return Promise.resolve(undefined);
      return instanceId === undefined ? api.workbenchContext() : api.workbenchContext(instanceId);
    }, [api, instanceId]),
  );
  useEffect(() => api.onExtensionsChanged?.(reload), [api, reload]);
  return { context: pending || error ? undefined : data, previous: data, pending, error, reload };
}

export function WorkbenchCommand({
  api,
  command,
  label,
  instanceId,
}: {
  api: ContributionsApi;
  command: WorkbenchContribution;
  label?: string;
  instanceId: string | undefined;
}) {
  const field = useId();
  const [argument, setArgument] = useState('');
  const [output, setOutput] = useState<string>();
  const action = useAction();
  return (
    <NativeDisclosure label={label ?? command.title}>
      <form
        className="grid min-w-0 gap-2 wrap-anywhere"
        onSubmit={(event) => {
          event.preventDefault();
          void action.run(async () => {
            setOutput(undefined);
            setOutput(
              await api.runWorkbenchCommand({
                command: command.id,
                ...(instanceId && { instanceId }),
                argument,
              }),
            );
          });
        }}
      >
        <p className="muted">
          Runs in <bdi>{command.extension}</bdi> <Identifier value={command.id} label="Command" />
        </p>
        <Field>
          <FieldLabel htmlFor={field}>Command input (optional)</FieldLabel>
          <div className="flex flex-wrap gap-2">
            <Input
              id={field}
              name="commandArgument"
              maxLength={4096}
              className="min-w-0 flex-[1_1_14rem]"
              autoComplete="off"
              value={argument}
              disabled={action.pending}
              onChange={(event) => {
                setArgument(event.target.value);
                setOutput(undefined);
              }}
            />
            <Button type="submit" disabled={action.pending}>
              {action.pending ? 'Running…' : 'Run command'}
            </Button>
          </div>
        </Field>
        <Failure error={action.error} />
        {output !== undefined && (
          <output htmlFor={field} className="whitespace-pre-wrap">
            {output || 'Command completed.'}
          </output>
        )}
      </form>
    </NativeDisclosure>
  );
}

export function Contributions({
  api,
  context,
  instanceId,
}: {
  api: ContributionsApi;
  context: WorkbenchContext;
  instanceId?: string;
}) {
  const owners = new Map(context.surfaceSources?.map((item) => [item.extension, item.name]));
  const repeated = identityPeers(
    context.commands,
    (row) => row.id,
    (row) => [row.title],
  );
  const peers = identityPeers(
    context.commands,
    (row) => row.id,
    (row) => [row.title, owners.get(row.extension) ?? row.extension],
  );
  return (
    <>
      {context.views
        .filter((view) => view.location === (instanceId ? 'game' : 'library'))
        .map((view) => (
          <section key={view.id} className="grid min-w-0 gap-1 border-t border-border py-4 wrap-anywhere">
            <h2>{view.title}</h2>
            <p className="muted">
              From <bdi>{owners.get(view.extension) ?? view.extension}</bdi>
            </p>
            <p className="whitespace-pre-wrap text-sm">{view.text}</p>
          </section>
        ))}
      {context.commands.length > 0 && (
        <section className="grid min-w-0 gap-1 border-t border-border py-4 wrap-anywhere">
          <h2>Extension commands</h2>
          {context.commands.map((command) => (
            <WorkbenchCommand
              label={[
                command.title,
                repeated.has(command.id) && (owners.get(command.extension) ?? command.extension),
                peers.has(command.id) && shortenIdentifier(command.id, peers.get(command.id)),
              ]
                .filter(Boolean)
                .join(' · ')}
              key={command.id}
              api={api}
              instanceId={instanceId}
              command={command}
            />
          ))}
        </section>
      )}
    </>
  );
}

export function WorkbenchLibrary({
  api,
  children,
}: {
  api: ContributionsApi;
  children?: (libraries: WorkbenchContext['libraries']) => ReactNode;
}) {
  const { context, previous, error, reload } = useContributions(api);
  return (
    <>
      {children?.(error ? [] : (previous?.libraries ?? []))}
      {context ? <Contributions api={api} context={context} /> : <Failure error={error} retry={reload} />}
    </>
  );
}
