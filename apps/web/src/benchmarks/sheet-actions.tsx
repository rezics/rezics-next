import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { UseQueryResult } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { sheetPrivacy, syncRemoval } from './decision-privacy';
import { m } from '../paraglide/messages.js';
import { useSubjectLabels } from '../subject/public-labels';
import { evidenceStamp, pairKey, sheetLimit, titleLimit, type Sheet } from './decision-data';
import { type DecisionStore, useSheetReview } from './decision-store';
import { SheetFile } from './sheet-file';
import { reportIdentity } from './report-score';
import { requirementFacts, type Evidence } from './requirement';
import { help, row, Select, Text } from './shared';

type Action = 'rename' | 'fork' | 'remove';

function releases(evidence: Evidence[]) {
  return [
    ...new Set(evidence.flatMap((item) => item.reports.flatMap((report) => report.results.map((r) => r.releaseId)))),
  ];
}

async function copyRequirements(saved: Sheet, pair: Sheet['pair'], evidence: Evidence[]) {
  return Promise.all(
    evidence.map(async (item, i) => {
      const original = saved.rows[i]!;
      const stamp = await evidenceStamp(item.reports, item.comparison, pair);
      const next = { ...original, stamp };
      const target = requirementFacts(item, original, saved.pair).eligible
        ? requirementFacts({ ...item, stamp }, next, pair).target
        : null;
      return { ...next, target };
    }),
  );
}

export function SheetActions({
  accountId,
  store,
  dirty,
  compare,
  checks,
}: {
  accountId: string | null;
  store: DecisionStore;
  dirty: boolean;
  compare: () => void;
  checks: UseQueryResult<Evidence>[];
}) {
  const { sheets, save, remove, error } = store;
  const saved = sheets[0]!;
  const common = sheets.slice(1).some((item) => item.pair[0] === saved.pair[0]);
  const peers = sheets.flatMap((item) => item.pair);
  const signature = (sheet: Sheet) => sheet.pair.map((id) => shortenIdentifier(id, peers)).join(' / ');
  const options = Object.fromEntries(
    sheets.map((item) => [pairKey(item.pair), [item.title, signature(item)].filter(Boolean).join(' · ')]),
  );
  const [action, setAction] = useState<Action>();
  const [shown, setShown] = useState(false);
  useSheetReview(store, shown);
  const [title, setTitle] = useState('');
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const trigger = useRef<HTMLButtonElement | null>(null);
  const visit = useRef(0);
  const ids = releases(checks.flatMap((check) => (check.isSuccess ? [check.data] : [])));
  const labels = useSubjectLabels(action === 'fork' ? ids : []);
  const identity = reportIdentity(ids, labels);
  const other = ids.filter(
    (id) => id !== saved.pair[0] && !sheets.some((item) => pairKey(item.pair) === pairKey([saved.pair[0], id])),
  );
  const blocked = checks.some((check, i) => !check.isSuccess || check.data.stamp !== saved.rows[i]!.stamp);
  const full = sheets.length >= sheetLimit;
  const unavailable = !other.length || !ids.includes(saved.pair[0]);
  const pending = checks.some((check) => check.isFetching);
  const names = { rename: m.library_label_rename(), fork: m.benchmark_sheets_try(), remove: m.benchmark_sheet_clear() };
  function open(next: Action, button: HTMLButtonElement) {
    trigger.current = button;
    setTitle(next === 'rename' ? (saved.title ?? '') : '');
    setChoice(other[0] ?? '');
    setFailure('');
    setAction(next);
    setShown(true);
  }
  function close() {
    visit.current++;
    setBusy(false);
    setShown(false);
  }
  async function fork() {
    const request = ++visit.current;
    const current = () => request === visit.current && trigger.current?.isConnected;
    setBusy(true);
    setFailure('');
    try {
      const results = await Promise.all(checks.map((check) => check.refetch()));
      if (!current()) return;
      const data = results.flatMap((result) => (result.isSuccess ? [result.data] : []));
      if (data.length !== saved.rows.length) return setFailure(m.benchmark_sheet_missing());
      const pair: Sheet['pair'] = [saved.pair[0], choice];
      const fresh = releases(data);
      if (!pair.every((id) => fresh.includes(id)) || data.some((item, i) => item.stamp !== saved.rows[i]!.stamp))
        return setFailure(m.benchmark_sheets_recheck());
      const rows = await copyRequirements(saved, pair, data);
      if (current() && (await save({ pair, title: title.trim(), rows, note: '' }))) close();
    } catch {
      if (current()) setFailure(m.benchmark_sheet_storage());
    } finally {
      if (current()) setBusy(false);
    }
  }
  return (
    <>
      <div className={row + ' items-end'}>
        {sheets.length > 1 ? (
          <div className="min-w-0 flex-[1_1_12rem]">
            <Select
              wrap
              label={m.benchmark_sheets_saved() + ' · ' + sheets.length + '/' + sheetLimit}
              options={options}
              disabled={dirty}
              value={pairKey(saved.pair)}
              onValueChange={(key) => {
                const item = sheets.find((s) => pairKey(s.pair) === key);
                if (item && item !== saved) void save(item);
              }}
            />
          </div>
        ) : (
          saved.title && (
            <strong className="self-center [overflow-wrap:anywhere]">
              <bdi>{saved.title}</bdi>
            </strong>
          )
        )}
        {common && (
          <Button type="button" className="ui-control" variant="outline" disabled={dirty} onClick={compare}>
            {m.benchmark_diff_compare()}
          </Button>
        )}
        <SheetFile accountId={accountId} store={store} dirty={dirty} />
        {(['rename', 'fork', 'remove'] as const).map((name) => (
          <Button
            key={name}
            type="button"
            className="ui-control"
            variant={name === 'fork' ? 'outline' : 'ghost'}
            disabled={dirty || (name === 'fork' && (full || blocked || unavailable || pending))}
            onClick={(e) => open(name, e.currentTarget)}
          >
            {names[name]}
          </Button>
        ))}
      </div>
      {sheets.length > 1 && !common && <p className={help}>{m.benchmark_diff_different()}</p>}
      {full ? (
        <p className={help}>{m.benchmark_sheets_full()}</p>
      ) : (
        !pending &&
        !dirty &&
        (blocked || unavailable) && (
          <p className={help}>{blocked ? m.benchmark_sheets_recheck() : m.benchmark_sheets_none()}</p>
        )
      )}
      {error && !dirty && <p role="alert">{error}</p>}
      <ResponsiveDialog
        open={shown}
        onOpenChangeComplete={(next) => {
          if (!next) setAction(undefined);
        }}
        onOpenChange={(next) => {
          if (!next) close();
        }}
        title={action ? names[action] : m.benchmark_sheet()}
        closeLabel={m.report_copy_recovery_close()}
        description={
          action === 'fork'
            ? m.benchmark_sheets_copy()
            : action === 'remove'
              ? [m.benchmark_sheets_delete(), store.enabled && syncRemoval()].filter(Boolean).join(' ')
              : sheetPrivacy(store.enabled)
        }
        finalFocus={() => trigger.current ?? false}
      >
        {action && (
          <form
            className="grid min-w-0 gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              if (!shown || dirty || busy) return;
              if (action === 'fork') {
                if (!full && other.includes(choice) && !blocked) void fork();
              } else if (action === 'rename' && (await save({ ...saved, title: title.trim() }))) close();
            }}
          >
            {action === 'fork' ? (
              <>
                <p>
                  A · <bdi>{identity.name(saved.pair[0])}</bdi>
                </p>
                <Select
                  wrap
                  label={'B · ' + m.conversation_release()}
                  value={choice}
                  disabled={busy}
                  options={Object.fromEntries(other.map((id) => [id, identity.name(id)]))}
                  onValueChange={setChoice}
                />
              </>
            ) : (
              <p className="[overflow-wrap:anywhere]">
                <bdi>{options[pairKey(saved.pair)]}</bdi>
              </p>
            )}
            {action !== 'remove' && (
              <Text
                label={m.benchmark_sheets_name()}
                maxLength={titleLimit}
                disabled={busy}
                autoComplete="off"
                value={title}
                onChange={(e) => setTitle(e.target.value.replace(/[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/gu, ' '))}
              />
            )}
            {(failure || error) && <p role="alert">{failure || error}</p>}
            <div className={row}>
              <Button type="button" className="ui-control" variant="outline" onClick={close}>
                {m.action_cancel()}
              </Button>
              {action === 'remove' ? (
                <Button
                  type="button"
                  className="ui-control"
                  variant="destructive"
                  onClick={async () => {
                    if (shown && !dirty && (await remove())) close();
                  }}
                >
                  {names.remove}
                </Button>
              ) : (
                <Button
                  type="submit"
                  className="ui-control"
                  disabled={busy || (action === 'fork' && (blocked || !other.includes(choice)))}
                >
                  {busy
                    ? m.candidate_loading()
                    : action === 'fork'
                      ? m.benchmark_sheet_start()
                      : m.benchmark_sheet_save()}
                </Button>
              )}
            </div>
          </form>
        )}
      </ResponsiveDialog>
    </>
  );
}
