import { CertificateDetails } from './certificates';
import { useEffect, useState } from 'react';
import { ArrowUpRight, Download, Pencil, Trash2, Undo2 } from 'lucide-react';
import type { Content, Entry, View } from '@rezics/vault';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Progress } from '@rezics/ui/shadcn/progress';
import { CopyButton, date, Failure, kinds, useClient, useTask, Value } from './ui';
import { Destroy } from './access';
import { downloadAttachment } from './files';
import { references, spentCodes, type Groups } from './model';
import { items, text } from './messages';

function Authenticator({ value }: { value: Content }) {
  const client = useClient();
  const period = value.otp?.period || 30;
  const [now, setNow] = useState(Date.now);
  const [result, setResult] = useState<{ step: number; code?: string; error?: string }>();
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  const step = Math.floor(now / 1000 / period);
  const remaining = period - (Math.floor(now / 1000) % period);
  useEffect(() => {
    let canceled = false;
    void client.otp(value).then(
      (code) => {
        if (!canceled) setResult({ step, code });
      },
      (reason: unknown) => {
        if (!canceled) setResult({ step, error: reason instanceof Error ? reason.message : text.failure });
      },
    );
    return () => {
      canceled = true;
    };
  }, [client, step, value]);
  if (result?.error) return <Failure message={result.error} />;
  const code = result?.step === step ? result.code : undefined;
  return (
    <div className="grid gap-3 rounded-xl bg-muted p-4">
      <div className="flex items-center gap-3">
        <strong className="flex-1 font-mono text-2xl tracking-wider">{code ?? '—'}</strong>
        <span className="tabular-nums">{items.remaining(remaining)}</span>
        {code && <CopyButton label={items.code} value={code} />}
      </div>
      <Progress value={remaining} max={period} aria-label={items.code} />
    </div>
  );
}

function RecoveryCodes({ view, row, canSpend }: { view: View; row: Entry; canSpend: boolean }) {
  const client = useClient();
  const { pending, error, run } = useTask();
  const spent = spentCodes(view, row.item);
  const codes = new Set(
    row.value.secret
      ?.split(/\r?\n/)
      .map((code) => code.trim())
      .filter(Boolean),
  );
  return (
    <div className="grid gap-3">
      <p className="text-xs text-muted-foreground">{items.usedHelp}</p>
      {[...codes].map((code, index) => (
        <div className="grid gap-2" key={index}>
          {spent.has(code) ? (
            <span>
              {index + 1} · {items.spent}
            </span>
          ) : (
            <>
              <Value label={kinds.recovery + ' · ' + (index + 1)} value={code} secret />
              {canSpend && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  className="ui-control-sm justify-self-start"
                  onClick={() =>
                    run(() =>
                      client.save(view.directory.id, [
                        { item: row.item, parents: [row.id], value: { ...row.value, spent: [...spent, code] } },
                      ]),
                    )
                  }
                >
                  {items.spend}
                </Button>
              )}
            </>
          )}
        </div>
      ))}
      <Failure message={error} />
    </div>
  );
}

function LinkList({
  label,
  ids,
  groups,
  follow,
}: {
  label: string;
  ids: string[];
  groups: Groups;
  follow?: (id: string) => void;
}) {
  if (!ids.length) return null;
  return (
    <section className="grid gap-1">
      <h3 className="text-xs text-muted-foreground">{label}</h3>
      <div className="flex flex-wrap gap-2">
        {[...new Set(ids)].map((id) => {
          const related = groups.get(id);
          if (!related) return <span key={id}>{items.missing}</span>;
          const title = related.map((e) => e.value.title + (e.deleted ? ' · ' + items.deleted : '')).join(' / ');
          return follow ? (
            <Button key={id} variant="outline" size="sm" className="ui-control-sm" onClick={() => follow(id)}>
              {title}
              <ArrowUpRight />
            </Button>
          ) : (
            <span key={id}>{title}</span>
          );
        })}
      </div>
    </section>
  );
}

type FieldsProps = {
  view: View;
  row: Entry;
  groups: Groups;
  follow?: (id: string) => void;
  canSpend?: boolean;
  historical?: boolean;
};

export function Fields({ view, row, groups, follow, canSpend = false, historical = false }: FieldsProps) {
  const { pending, error, run } = useTask();
  if (row.redacted || row.destroyed) return <p>{items.redacted}</p>;
  const v = row.value;
  const file = v.file;
  const backlinks: string[] = [];
  if (!historical)
    for (const [id, entries] of groups) {
      if (entries.some((entry) => !entry.deleted && references(entry.value).includes(row.item))) backlinks.push(id);
    }
  return (
    <div className="grid min-w-0 gap-4">
      {v.username && <Value label={items.account} value={v.username} />}
      {v.url && <Value label={items.address} value={v.url} />}
      {v.kind === 'totp' && (
        <>
          {!historical && !row.deleted && <Authenticator value={v} />}
          {v.otp && (
            <p className="text-xs text-muted-foreground">
              {v.otp.algorithm} · {items.digits} {v.otp.digits} · {items.remaining(v.otp.period)}
            </p>
          )}
        </>
      )}
      {v.kind === 'certificate' && <CertificateDetails value={v} groups={groups} />}
      {v.secret &&
        (v.kind === 'recovery' ? (
          <RecoveryCodes view={view} row={row} canSpend={canSpend} />
        ) : (
          <Value
            secret
            label={v.kind === 'totp' ? items.seed : v.kind === 'certificate' ? items.pem : items.secret}
            value={v.secret}
          />
        ))}
      {v.fields?.map((field, index) => (
        <Value key={index} secret label={field.name} value={field.value} />
      ))}
      {v.notes && <Value secret label={items.notes} value={v.notes} />}
      {file && (
        <div className="grid gap-2">
          <span>{file.name}</span>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            className="ui-control justify-self-start"
            onClick={() => run(async () => downloadAttachment(file))}
          >
            <Download />
            {items.download}
          </Button>
          <Failure message={error} />
        </div>
      )}
      <LinkList groups={groups} follow={follow} label={items.folder} ids={v.folder ? [v.folder] : []} />
      <LinkList groups={groups} follow={follow} label={items.tags} ids={v.tags ?? []} />
      <LinkList groups={groups} follow={follow} label={items.links} ids={v.links ?? []} />
      <LinkList
        groups={groups}
        follow={follow}
        label={v.kind === 'folder' ? items.children : items.backLinks}
        ids={backlinks}
      />
    </div>
  );
}

export function Details({
  view,
  rows,
  groups,
  writable,
  owner,
  edit,
  follow,
}: {
  view: View;
  rows: Entry[];
  groups: Groups;
  writable: boolean;
  owner: boolean;
  edit: (row: Entry) => void;
  follow: (id: string) => void;
}) {
  const client = useClient();
  const { pending, error, run } = useTask();
  const conflict = rows.length > 1;
  const first = rows[0]!;
  const moments = new Map(view.history.flatMap((m) => m.entries.map((e) => [e.id, m] as const)));
  return (
    <div className="grid min-w-0 gap-6">
      {conflict && <p className="rounded-xl bg-muted p-4">{items.mergeHelp}</p>}
      {rows.map((row, index) => {
        const m = moments.get(row.id);
        return (
          <section key={row.id} className="grid gap-5 border-b pb-5">
            <header>
              {conflict && <p className="text-xs text-muted-foreground">{items.version(index + 1)}</p>}
              <h2 className="text-xl font-bold tracking-tight">{row.value.title}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {kinds[row.value.kind]}
                {row.deleted && ' · ' + items.deleted}
                {m && ' · ' + date(m.recorded)}
              </p>
            </header>
            <Fields
              view={view}
              row={row}
              groups={groups}
              follow={follow}
              canSpend={writable && !row.deleted && !conflict}
            />
            <NativeDisclosure label={items.details}>
              <Value label={items.id} value={row.item} />
              <Value label={items.revision} value={row.id} />
              {m && <Value label={text.profile} value={m.actor} />}
            </NativeDisclosure>
            {writable && !row.redacted && (
              <div className="flex flex-wrap gap-2">
                {(!row.deleted || conflict) && (
                  <Button onClick={() => edit(row)}>
                    <Pencil />
                    {conflict ? items.merge : items.edit}
                  </Button>
                )}
                {(!conflict || row.deleted) && (
                  <Button
                    variant="outline"
                    disabled={pending}
                    onClick={() =>
                      run(() =>
                        client.save(view.directory.id, [
                          {
                            item: row.item,
                            parents: rows.map((e) => e.id),
                            value: row.value,
                            deleted: conflict || !row.deleted,
                          },
                        ]),
                      )
                    }
                  >
                    {row.deleted && !conflict ? <Undo2 /> : <Trash2 />}
                    {conflict ? items.deleteBoth : row.deleted ? items.restore : items.delete}
                  </Button>
                )}
              </div>
            )}
          </section>
        );
      })}
      <Failure message={error} />
      {owner && (
        <NativeDisclosure label={items.trash}>
          <Destroy view={view} kind="item" target={first.item} name={first.value.title} />
        </NativeDisclosure>
      )}
    </div>
  );
}
