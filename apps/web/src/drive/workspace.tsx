import { DriveError } from '@rezics/client/drive';
import type { DriveAction, DriveCall, DriveResponse } from '@rezics/operations/drive';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { SidebarMenu, SidebarMenuItem } from '@rezics/ui/shadcn/sidebar';
import { ListToolbar, ToolbarButton } from '@rezics/ui/toolbar';
import { Link } from '@tanstack/react-router';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChartColumn,
  FolderClosed,
  HardDrive,
  Inbox,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Address } from './address';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { PageHeading } from '../shell/page-heading';
import { Files } from './files';
import { Links, Resolved } from './links';
import { DriveContext, failure, useRead, Waiting } from './state';
import { Transfers, Uploads } from './transfers';
import { Storage, Traffic } from './usage';

type Visit = { call: DriveCall; address: Address; go: (search: Address) => void };
type View = NonNullable<Address['view']>;
type Capabilities = DriveResponse['capabilities'];

export default function Workspace(props: Visit) {
  return (
    <DriveContext value={{ call: props.call, can: () => false, generation: 0, refresh: () => undefined }}>
      <Access {...props} />
    </DriveContext>
  );
}

function Access(props: Visit) {
  const result = useRead('capabilities', {});
  if (!result.value) return <Waiting result={result} />;
  return (
    <WorkspaceBody
      {...props}
      key={JSON.stringify([result.value.accountId, result.value.actions])}
      grants={result.value}
      check={result.retry}
    />
  );
}

function WorkspaceBody({ call, address, go, grants, check }: Visit & { grants: Capabilities; check: () => void }) {
  const [generation, advance] = useState(0);
  const [message, notify] = useState('');
  const [issue, report] = useState('');
  const [syncing, setSyncing] = useState(false);
  const sequence = useRef(grants.sequence);
  const active = useRef(false);
  const can = useCallback((action: DriveAction) => grants.actions.includes(action), [grants]);
  const refresh = useCallback((message = '') => {
    notify(message);
    advance((n) => n + 1);
  }, []);
  useEffect(() => {
    notify('');
    report('');
  }, [address.view]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => notify(''), 4000);
    return () => window.clearTimeout(timer);
  }, [message, generation]);
  const navigation = useMemo(() => {
    const entries: { view: View; label: string; icon: LucideIcon }[] = [];
    function add(view: View, label: string, icon: LucideIcon) {
      entries.push({ view, label, icon });
    }
    if (can('read')) add('files', m.drive_files(), FolderClosed);
    if (can('upload')) add('uploads', m.drive_uploads(), ArrowUpFromLine);
    if (can('download') || can('transfer')) add('received', m.drive_received(), Inbox);
    if (can('read')) add('sent', m.drive_sent(), Send);
    if (can('download')) add('published', m.drive_published(), ArrowDownToLine);
    if (can('read')) add('trash', m.knowledge_memo_trash(), Trash2);
    if (can('read') || can('admin')) add('storage', m.drive_storage(), HardDrive);
    if (can('review')) add('review', m.drive_review(), ShieldCheck);
    if (can('admin')) add('traffic', m.drive_traffic(), ChartColumn);
    return entries;
  }, [can]);
  const view = address.link ? 'received' : (address.view ?? navigation[0]?.view);
  const current = navigation.find((row) => row.view === view);
  const title = current?.label ?? m.drive_title();

  async function sync(force: boolean) {
    if (active.current) return;
    active.current = true;
    setSyncing(true);
    report('');
    check();
    try {
      if (can('read')) {
        const before = sequence.current;
        const changes = await call('changes', { since: before }).catch((error) => {
          if (error instanceof DriveError && error.status === 409) return null;
          throw error;
        });
        // A stale log or a larger backlog needs only one fresh snapshot of the open pages.
        if (!changes || changes.more) {
          const head = await call('capabilities', {});
          if (head.accountId !== grants.accountId) return;
          sequence.current = head.sequence;
        } else sequence.current = changes.sequence;
        if (
          !force &&
          changes &&
          !changes.items.length &&
          sequence.current === before &&
          (view === 'files' || view === 'trash')
        )
          return;
      }
      refresh(force ? m.drive_synced() : '');
    } catch (error) {
      report(failure(error));
    } finally {
      active.current = false;
      setSyncing(false);
    }
  }

  useEffect(() => {
    const resume = () => {
      if (!document.hidden) void sync(false);
    };
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    return () => {
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
    };
  }, [call, can, view]);

  return (
    <DriveContext value={{ call, can, generation, refresh }}>
      <div className="mx-auto grid w-full min-w-0 max-w-4xl gap-4 px-1 py-3 wrap-anywhere sm:gap-5 sm:px-4 sm:py-6">
        {navigation.length > 0 && (
          <ShellContextNavigation workspace label={m.drive_title()}>
            <SidebarMenu>
              {navigation.map(({ view: id, label, icon: Icon }) => (
                <SidebarMenuItem key={id}>
                  <Link
                    to="/drive"
                    search={{ view: id }}
                    preload={false}
                    aria-current={view === id ? 'page' : undefined}
                    className={shellNavigationLinkClass}
                  >
                    <Icon aria-hidden className="size-4 shrink-0" />
                    <span className="min-w-0 wrap-anywhere">{label}</span>
                  </Link>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </ShellContextNavigation>
        )}
        <ListToolbar
          label={m.drive_title()}
          scope={<PageHeading>{title}</PageHeading>}
          actions={
            <ToolbarButton
              label={m.drive_sync()}
              compact
              icon={<RefreshCw className={syncing ? 'animate-spin motion-reduce:animate-none' : ''} />}
              disabled={syncing}
              onClick={() => void sync(true)}
            />
          }
        />
        {message && (
          <p role="status" className="text-sm text-muted-foreground">
            {message}
          </p>
        )}
        {issue && (
          <p role="alert" className="text-sm text-destructive">
            {issue}
          </p>
        )}
        <Transfers>
          {!current ? (
            <p role="alert">{m.drive_unavailable()}</p>
          ) : address.link ? (
            can('download') ? (
              <Resolved key={address.link} id={address.link} />
            ) : (
              <p role="alert">{m.drive_unavailable()}</p>
            )
          ) : view === 'files' || view === 'trash' ? (
            <Files key={view} address={address} go={go} />
          ) : view === 'uploads' ? (
            <Uploads />
          ) : view === 'storage' ? (
            <Storage account={grants.accountId} subjectId={address.subject} go={go} />
          ) : view === 'traffic' ? (
            <Traffic />
          ) : (
            view && <Links queue={view} title={title} />
          )}
        </Transfers>
      </div>
    </DriveContext>
  );
}
