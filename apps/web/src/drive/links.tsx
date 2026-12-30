import type { DriveLink, DriveNode, DriveRequest, DriveVersion } from '@rezics/operations/drive';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ActionBar, ToolbarButton } from '@rezics/ui/toolbar';
import { Link } from '@tanstack/react-router';
import { Copy, Send, Share2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserPublicOrigin } from '../shell/origin';
import { bytes, date, Pages, Reference, useCommand, useDrive, useRead, Waiting } from './state';
import { DownloadButton } from './transfers';

type Queue = DriveRequest['links']['queue'];
export const idPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const validId = new RegExp('^' + idPattern + '$');

export function VersionAccess({ version, name }: { version: DriveVersion; name: string }) {
  const { can } = useDrive();
  const [action, choose] = useState<'share' | 'publish'>();
  const [created, show] = useState<DriveLink>();
  return (
    <>
      <ActionBar label={m.library_column_actions()}>
        <DownloadButton name={name} version={version} />
        {can('share') && (
          <ToolbarButton
            icon={<Share2 />}
            label={m.drive_share()}
            aria-expanded={action === 'share'}
            onClick={() => choose('share')}
          />
        )}
        {can('publish') && (
          <ToolbarButton
            icon={<Send />}
            label={m.drive_publish()}
            aria-expanded={action === 'publish'}
            onClick={() => choose('publish')}
          />
        )}
      </ActionBar>
      {action ? (
        <Grant
          key={action}
          action={action}
          version={version}
          name={name}
          done={(link) => {
            show(link);
            choose(undefined);
          }}
        />
      ) : (
        created && (
          <div className="flex flex-wrap items-center gap-2">
            {stateLabel(created)}
            {created.state === 'active' && <CopyLink link={created} />}
            <Link to="/drive" search={{ view: 'sent' }} className="text-primary underline-offset-4 hover:underline">
              {m.drive_sent()}
            </Link>
          </div>
        )
      )}
    </>
  );
}

export function shareRecipient(data: FormData) {
  const end = String(data.get('expires') ?? '');
  const expiry = end && Date.parse(end + 'Z');
  if (end && (!expiry || expiry <= Date.now() || expiry > Date.now() + 366 * 86400000)) return null;
  return {
    recipientId: String(data.get('account') ?? '').trim(),
    ...(expiry ? { expiresAt: new Date(expiry).toISOString() } : {}),
  };
}

export function RecipientFields() {
  return (
    <>
      <label className="grid gap-1">
        {m.access_recipient()} · {m.lifecycle_account_id()}
        <Input required autoFocus name="account" pattern={idPattern} autoComplete="off" maxLength={36} />
      </label>
      <label className="grid gap-1">
        {m.economy_expires_at()} (UTC)
        <Input type="datetime-local" name="expires" />
      </label>
    </>
  );
}

function Grant({
  action,
  version,
  name,
  done,
}: {
  action: 'share' | 'publish';
  version: DriveVersion;
  name: string;
  done: (link?: DriveLink) => void;
}) {
  const command = useCommand();
  const { can } = useDrive();
  const [confirmed, confirm] = useState(false);
  const [anonymous, allow] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const read = (key: string) => String(data.get(key) ?? '').trim();
    if (action === 'share') {
      const recipient = shareRecipient(data);
      if (!recipient) return command.report(m.drive_invalid());
      void command.run('share', { versionId: version.id, ...recipient }, done);
      return;
    }
    const dependencies = read('dependencies').split(/\s+/).filter(Boolean);
    if (
      !confirmed ||
      dependencies.length > 32 ||
      new Set(dependencies).size !== dependencies.length ||
      dependencies.some((reference) => !validId.test(reference))
    )
      return command.report(m.drive_invalid());
    void command.run(
      'publish',
      {
        versionId: version.id,
        label: read('label'),
        license: read('license'),
        credit: read('credit'),
        dependencies,
        rightsConfirmed: true,
        anonymous,
      },
      done,
    );
  }
  const title = action === 'publish' ? m.drive_publish() : m.drive_share();
  return (
    <form className="grid max-w-xl gap-3 bg-muted/40 p-4" onSubmit={submit}>
      {action === 'share' ? (
        <RecipientFields />
      ) : (
        <>
          <label className="grid gap-1">
            {m.changes_name()}
            <Input required autoFocus name="label" maxLength={180} defaultValue={name} />
          </label>
          <label className="grid gap-1">
            {m.open_music_license()}
            <Input required name="license" maxLength={512} />
          </label>
          <label className="grid gap-1">
            {m.drive_credit()}
            <Input required name="credit" maxLength={512} />
          </label>
          <label className="grid gap-1">
            {m.drive_dependencies()}
            <Textarea name="dependencies" maxLength={32 * 38} spellCheck={false} />
          </label>
          {can('anonymous') && (
            <label className="flex items-start gap-3">
              <Checkbox className="mt-0.5 shrink-0" checked={anonymous} onCheckedChange={allow} />
              {m.drive_public()}
            </label>
          )}
          <label className="flex items-start gap-3">
            <Checkbox className="mt-0.5 shrink-0" checked={confirmed} onCheckedChange={confirm} />
            {m.open_music_rights()}
          </label>
        </>
      )}
      <ActionBar label={title}>
        <ToolbarButton
          label={title}
          type="submit"
          variant="default"
          disabled={command.busy || (action === 'publish' && !confirmed)}
        />
        <ToolbarButton label={m.action_cancel()} disabled={command.busy} onClick={() => done()} />
      </ActionBar>
      {command.feedback}
    </form>
  );
}

export function Offer({ node, close }: { node: DriveNode; close: () => void }) {
  const [recipient, choose] = useState('');
  const command = useCommand();
  return (
    <form
      className="grid max-w-xl gap-3 bg-muted/40 p-4 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (!recipient) choose(String(new FormData(event.currentTarget).get('account')));
        else void command.run('transfer', { id: node.id, revision: node.revision, recipientId: recipient }, close);
      }}
    >
      <p>
        {m.drive_transfer_hint()} {m.drive_transfer_effect()}
      </p>
      {recipient ? (
        <p>
          {node.name} → <Reference value={recipient} full label={m.access_recipient()} />
        </p>
      ) : (
        <label className="grid gap-1">
          {m.access_recipient()} · {m.lifecycle_account_id()}
          <Input required autoFocus name="account" pattern={idPattern} autoComplete="off" maxLength={36} />
        </label>
      )}
      <ActionBar label={m.drive_transfer()}>
        <ToolbarButton
          type="submit"
          label={recipient ? m.drive_transfer() : m.library_continue()}
          variant={recipient ? 'destructive' : 'default'}
          disabled={command.busy}
        />
        <ToolbarButton label={m.action_cancel()} disabled={command.busy} onClick={close} />
      </ActionBar>
      {command.feedback}
    </form>
  );
}

function stateLabel(link: DriveLink) {
  if (link.expiresAt && Date.parse(link.expiresAt) <= Date.now() && link.state === 'active') return m.access_expired();
  return {
    pending: m.economy_pending,
    active: link.kind === 'release' ? m.creator_editions_published : m.access_active,
    rejected: m.relation_rejected,
    revoked: m.entitlements_revoked,
    accepted: m.relation_accepted,
  }[link.state]();
}

function CopyLink({ link }: { link: DriveLink }) {
  const [result, report] = useState<string>();
  async function copy() {
    const path = link.kind === 'release' && link.anonymous ? '/files/' + link.id : '/drive?link=' + link.id;
    const url = browserPublicOrigin() + '/' + getLocale() + path;
    try {
      await navigator.clipboard.writeText(url);
      report(m.board_feed_link_copied());
    } catch {
      report(url);
    }
  }
  return (
    <>
      <ToolbarButton label={m.book_share_copy()} icon={<Copy />} onClick={() => void copy()} />
      {result && (
        <span role="status" className="select-all">
          {result}
        </span>
      )}
    </>
  );
}

export function Links({ queue, title, fileId }: { queue: Queue; title: string; fileId?: string }) {
  return (
    <Pages operation="links" input={{ queue, ...(fileId ? { fileId } : {}) }} title={title}>
      {(page) => (
        <ul className="divide-y">
          {page.items.map((link) => (
            <li key={link.id} className="py-4">
              <LinkInfo link={link} queue={queue} />
            </li>
          ))}
        </ul>
      )}
    </Pages>
  );
}

export function Resolved({ id, guest = false }: { id: string; guest?: boolean }) {
  const result = useRead('resolve', { id });
  const link = result.value;
  if (!link) return <Waiting result={result} />;
  if (
    link.id !== id ||
    (guest && (!link.anonymous || link.kind !== 'release' || link.state !== 'active' || !link.version))
  )
    return <p role="alert">{m.drive_offline()}</p>;
  return <LinkInfo link={link} queue={guest ? 'guest' : 'received'} />;
}

function LinkInfo({ link, queue }: { link: DriveLink; queue: Queue | 'guest' }) {
  const { can } = useDrive();
  const command = useCommand();
  const [intent, set] = useState<'accept' | 'decline' | 'approve' | 'reject' | 'revoke'>();
  const version = link.version;
  const release = link.release;
  const approved = link.state === 'active' && (!link.expiresAt || Date.parse(link.expiresAt) > Date.now());
  const pending = link.state === 'pending';
  const sent = queue === 'sent';
  const review = queue === 'review' && pending && can('review');
  const transfer = link.kind === 'transfer';
  const mayDecide = queue === 'received' && transfer && pending && can('transfer');
  const mayDownload = version && !transfer && (review || (approved && (sent || can('download') || queue === 'guest')));
  const mayRevoke = sent && (pending || approved) && can('write');
  const controls = {
    accept: m.drive_accept(),
    decline: m.messaging_request_decline(),
    approve: m.av_approve(),
    reject: m.av_reject(),
    revoke: m.drive_revoke(),
  };
  function submit() {
    const close = () => set(undefined);
    if (intent === 'revoke' && mayRevoke) void command.run('revoke', { id: link.id }, close);
    if ((intent === 'accept' || intent === 'decline') && mayDecide)
      void command.run('decide', { id: link.id, accept: intent === 'accept' }, close);
    if ((intent === 'approve' || intent === 'reject') && review && version)
      void command.run('review', { id: link.id, sha256: version.sha256, approve: intent === 'approve' }, close);
  }
  return (
    <article className="grid min-w-0 gap-2 text-sm">
      <h2 className="text-base font-semibold">
        <bdi>{release?.label ?? link.name}</bdi>
      </h2>
      <div className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
        {transfer && <span>{m.drive_transfer()} ·</span>} {stateLabel(link)}
        {release && release.label !== link.name && (
          <span>
            · <bdi>{link.name}</bdi>
          </span>
        )}
        {version && !transfer && (
          <span>
            · {bytes(version.bytes)} · {date(version.createdAt, true)}
          </span>
        )}
        {link.expiresAt && (
          <span>
            · {m.economy_expires_at()} {date(link.expiresAt, true)}
          </span>
        )}
        <Reference value={link.id} label={link.name} />
      </div>
      {!sent && link.senderId && (
        <p>
          {m.drive_sender()} <Reference value={link.senderId} full={!!intent} label={m.drive_sender()} />
        </p>
      )}
      {sent && link.recipientId && (
        <p>
          {m.access_recipient()} <Reference value={link.recipientId} full={!!intent} label={m.access_recipient()} />
        </p>
      )}
      {release && (
        <div className="grid gap-1">
          <p>
            {m.open_music_license()} · {release.license}
          </p>
          <p>
            {m.drive_credit()} · {release.credit}
          </p>
          {release.dependencies.map((id) => (
            <Link
              key={id}
              to="/drive"
              search={{ link: id }}
              className="text-primary underline-offset-4 hover:underline"
            >
              {m.drive_published()} · {shortenIdentifier(id, release.dependencies)}
            </Link>
          ))}
          {link.anonymous && <p>{m.drive_public()}</p>}
        </div>
      )}
      {version && !transfer && (
        <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          SHA-256 <Reference value={version.sha256} full={review} />
        </div>
      )}
      {transfer && (
        <div className="grid gap-2">
          {link.transferBytes !== null && (
            <p>
              {bytes(link.transferBytes)} · {link.transferFiles} {m.drive_count()}
            </p>
          )}
          {pending && (
            <p>
              {m.drive_transfer_hint()} {m.drive_transfer_effect()}
            </p>
          )}
        </div>
      )}
      <ActionBar label={m.library_column_actions()}>
        {mayDownload && version && (
          <DownloadButton version={version} name={link.name} {...(sent ? {} : { shareId: link.id })} />
        )}
        {approved && !transfer && <CopyLink link={link} />}
        {!intent && mayDecide && (
          <>
            <ToolbarButton label={controls.accept} variant="outline" onClick={() => set('accept')} />
            <ToolbarButton label={controls.decline} onClick={() => set('decline')} />
          </>
        )}
        {!intent && review && version && (
          <>
            <ToolbarButton label={controls.approve} variant="outline" onClick={() => set('approve')} />
            <ToolbarButton label={controls.reject} onClick={() => set('reject')} />
          </>
        )}
        {!intent && mayRevoke && <ToolbarButton label={controls.revoke} onClick={() => set('revoke')} />}
      </ActionBar>
      {intent && (
        <ActionBar
          label={controls[intent]}
          context={
            <span>
              {controls[intent]} · <bdi>{link.name}</bdi>
            </span>
          }
        >
          <ToolbarButton label={m.action_cancel()} disabled={command.busy} onClick={() => set(undefined)} />
          <ToolbarButton label={m.contribution_confirm()} variant="default" disabled={command.busy} onClick={submit} />
        </ActionBar>
      )}
      {command.feedback}
    </article>
  );
}
