import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { formatEconomyAmount } from '../../economy/amount';
import { useOperation } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { browserObservation } from '../../reader/lifetime/index';
import { useSession } from '../../session/query';
import { subjectHref } from '../../subject/subject-href';
import { alertPage, cancel, commit, noticesChanged } from './device';
import { alertName, Frequency } from './editor';
import type { Rule } from './rules';

export function DeviceAlertInbox() {
  const session = useSession();
  const store = browserObservation(useQueryClient());
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const enabled = useOperation('library_label.list');
  if (
    !enabled ||
    state.state !== 'signed-in' ||
    session.state !== 'signed-in' ||
    session.subject !== state.observation.subject
  )
    return null;
  return <Alerts key={state.observation.id} owner={state.observation.subject} />;
}

function Alerts({ owner }: { owner: string }) {
  const [after, page] = useState<string>();
  const [rows, update] = useState<Rule[]>();
  const [failure, fail] = useState(false);
  const [reload, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    let version = 0;
    function read() {
      const request = ++version;
      void alertPage(owner, after)
        .then((result) => {
          if (!active || version !== request) return;
          fail(false);
          update(result);
        })
        .catch(() => {
          if (active && version === request) fail(true);
        });
    }
    read();
    window.addEventListener(noticesChanged, read);
    window.addEventListener('focus', read);
    return () => {
      active = false;
      window.removeEventListener(noticesChanged, read);
      window.removeEventListener('focus', read);
    };
  }, [owner, after, reload]);
  if ((!rows?.length && !after && !failure) || !globalThis.indexedDB) return null;
  const locale = getLocale();
  const retry = () => refresh((value) => value + 1);
  return (
    <section id="device-alerts" className="my-5 grid gap-2 border-t pt-4 text-sm wrap-anywhere">
      <h2 className="text-lg font-semibold">{m.library_alert_title()}</h2>
      <p className="text-muted-foreground">{m.library_alert_note()}</p>
      {failure ? (
        <p role="alert">
          {m.library_alert_failure()}
          <Button type="button" variant="link" onClick={retry}>
            {m.buyer_history_retry()}
          </Button>
        </p>
      ) : (
        <ul className="divide-y">
          {rows?.slice(0, 20).map((rule) => {
            const { target, condition, delivered } = rule;
            const id = delivered?.subjectId ?? target.id;
            const status = delivered
              ? m.library_alert_available()
              : rule.failed
                ? m.library_alert_failure()
                : m.library_rule_active();
            return (
              <li key={rule.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <a
                    href={subjectHref({ id, label: '' }, locale).href}
                    className="ui-touch-target text-destination hover:underline"
                  >
                    {alertName(condition, locale)} · <bdi>{shortenIdentifier(id)}</bdi>
                  </a>
                  <p className="font-medium">
                    {status}
                    {delivered && ' · ' + new Date(delivered.at).toLocaleString(locale)}
                    {condition.kind === 'price' &&
                      delivered?.amount &&
                      ' · ' + formatEconomyAmount(locale, delivered.amount, condition.scale) + ' ' + condition.assetId}
                  </p>
                </div>
                {!delivered && (
                  <Frequency
                    hours={rule.hours}
                    change={(hours) => {
                      void commit(rule, hours)
                        .then((changed) => {
                          if (!changed) retry();
                        })
                        .catch(() => fail(true));
                    }}
                  />
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void cancel(rule).catch(() => fail(true))}
                >
                  {delivered ? m.condition_remove() : m.action_cancel()}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex gap-2">
        {after && (
          <Button type="button" variant="outline" onClick={() => page(undefined)}>
            {m.asset_versions_first()}
          </Button>
        )}
        {rows && rows.length > 20 && (
          <Button type="button" variant="outline" onClick={() => page(rows[19]!.id)}>
            {m.inbox_next_page()}
          </Button>
        )}
      </div>
    </section>
  );
}
