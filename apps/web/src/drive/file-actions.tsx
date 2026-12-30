import { DriveError } from '@rezics/client/drive';
import type { DriveNode, DriveRequest } from '@rezics/operations/drive';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Input } from '@rezics/ui/shadcn/input';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { RecipientFields, shareRecipient } from './links';
import { failure, useCommand, useDrive } from './state';

export type Clipboard = { mode: 'cut' | 'copy'; nodes: DriveNode[] };
type Action =
  | { op: 'trash' | 'restore' }
  | { op: 'move'; parentId: string | null }
  | { op: 'share'; recipient: Omit<DriveRequest['share'], 'versionId'> };
type Step = { node: DriveNode; key: string };
type Failed = Step & { issue: string };

export function copies(nodes: DriveNode[], parentId: string | null, items: DriveNode[]) {
  const names = new Set(items.map((item) => item.name.toLowerCase()));
  return nodes.map((node) => {
    let name = node.name;
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 && name.length - dot < 32 ? name.slice(dot) : '';
    const stem = Array.from(name.slice(0, name.length - ext.length));
    for (let i = 2; (i === 2 && parentId === node.parentId) || names.has(name.toLowerCase()); i++) {
      const suffix = ' (' + i + ')' + ext;
      name = stem.slice(0, 180 - suffix.length).join('') + suffix;
    }
    names.add(name.toLowerCase());
    return { name, version: node.version! };
  });
}

// Pin names, revisions and versions at confirmation. Retrying a partial result must never repeat successes.
export function useFileBatch() {
  const { call, refresh } = useDrive();
  const alive = useRef(false);
  const running = useRef(false);
  const [progress, show] = useState('');
  const [failed, report] = useState<{ action: Action; steps: Failed[] }>();
  const failures = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (failed) failures.current?.scrollIntoView({ block: 'nearest' });
  }, [failed]);
  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  async function run(action: Action, steps: Step[]) {
    if (!alive.current || running.current) return;
    running.current = true;
    report(undefined);
    const errors: Failed[] = [];
    try {
      for (const [index, step] of steps.entries()) {
        if (!alive.current) return;
        const { node, key } = step;
        show(node.name + ' · ' + (index + 1) + ' / ' + steps.length);
        const target = { id: node.id, revision: node.revision };
        try {
          if (action.op === 'move') await call('edit', { ...target, name: node.name, parentId: action.parentId }, key);
          else if (action.op === 'share')
            await call('share', { ...action.recipient, versionId: node.version!.id }, key);
          else await call(action.op, target, key);
        } catch (error) {
          const definite = error instanceof DriveError && error.status > 0 && error.status < 500;
          errors.push({ node, key: definite ? crypto.randomUUID() : key, issue: failure(error, true) });
        }
      }
    } finally {
      running.current = false;
      if (alive.current) {
        show('');
        if (errors.length) report({ action, steps: errors });
        refresh(errors.length ? '' : m.drive_updated());
      }
    }
  }
  return {
    busy: !!progress || !!failed,
    start(action: Action, nodes: DriveNode[]) {
      void run(
        action,
        nodes.map((node) => ({ node, key: crypto.randomUUID() })),
      );
    },
    feedback: progress ? (
      <p role="status" className="text-sm">
        {progress}
      </p>
    ) : failed ? (
      <div ref={failures} className="grid scroll-mt-(--shell-header-height) gap-2 text-sm">
        <ul role="alert" className="text-destructive">
          {failed.steps.map(({ node, issue }) => (
            <li key={node.id}>
              <bdi>{node.name}</bdi> · {issue}
            </li>
          ))}
        </ul>
        <ActionBar label={m.drive_files()}>
          <ToolbarButton label={m.changes_retry()} onClick={() => void run(failed.action, failed.steps)} />
          <ToolbarButton label={m.conversation_close()} onClick={() => report(undefined)} />
        </ActionBar>
      </div>
    ) : null,
  };
}

export function Rename({ node, close }: { node: DriveNode; close: () => void }) {
  const command = useCommand();
  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const name = String(new FormData(event.currentTarget).get('name')).trim().normalize('NFC');
        void command.run('edit', { id: node.id, revision: node.revision, name, parentId: node.parentId }, close);
      }}
    >
      <label>
        {m.changes_name()}
        <Input autoFocus required name="name" defaultValue={node.name} maxLength={180} />
      </label>
      <ActionBar label={m.library_label_rename()}>
        <ToolbarButton type="submit" variant="default" label={m.library_copy_save()} disabled={command.busy} />
        <ToolbarButton label={m.action_cancel()} onClick={close} disabled={command.busy} />
      </ActionBar>
      {command.feedback}
    </form>
  );
}

export function ConfirmSelection({
  op,
  nodes,
  start,
  close,
}: {
  op: 'trash' | 'share';
  nodes: DriveNode[];
  start: (action: Action, nodes: DriveNode[]) => void;
  close: () => void;
}) {
  const [invalid, report] = useState(false);
  const peers = identityPeers(
    nodes,
    (row) => row.id,
    (row) => [row.name],
  );
  const label = op === 'share' ? m.thread_reading_share() : m.knowledge_memo_move();
  return (
    <form
      className="grid gap-3 border-b py-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (op === 'share') {
          const recipient = shareRecipient(new FormData(event.currentTarget));
          if (!recipient) return report(true);
          start({ op, recipient }, nodes);
        } else start({ op }, nodes);
      }}
    >
      <strong>
        {label} · {m.library_collection_selection_count({ count: nodes.length })}
      </strong>
      <p className="max-h-24 overflow-y-auto text-muted-foreground">
        {nodes.map((node, index) => (
          <span key={node.id}>
            {index > 0 && ' · '}
            <bdi>{node.name}</bdi>
            {peers.has(node.id) && ' ' + shortenIdentifier(node.id, peers.get(node.id))}
          </span>
        ))}
      </p>
      {op === 'share' ? <RecipientFields /> : <p>{m.drive_trash_hint()}</p>}
      {invalid && (
        <p role="alert" className="text-destructive">
          {m.drive_invalid()}
        </p>
      )}
      <ActionBar label={label}>
        <ToolbarButton label={m.action_cancel()} onClick={close} autoFocus={op === 'trash'} />
        <ToolbarButton type="submit" variant={op === 'share' ? 'default' : 'destructive'} label={label} />
      </ActionBar>
    </form>
  );
}
