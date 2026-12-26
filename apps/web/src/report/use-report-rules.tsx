import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition/display';
import type { ReportRules } from '@rezics/ui/report-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { exactRevisionHref } from '../threads/exact-revision-href';
import { isPublicationScopeId } from '../threads/publication-scope';
import type { ReportRuleOptions, ReportRuleSource } from './rule-options';
import { loadReportRules } from './rule-options-action';

/** A private choice belongs to one open dialog. No preview is cached on the card or across visits. */
export function useReportRules(
  source: ReportRuleSource | undefined,
  visit: number,
  viewerId: string | null,
  currentOpen: (visit: number) => boolean,
) {
  const [round, setRound] = useState(0);
  const [read, setRead] = useState<{ visit: number; result: ReportRuleOptions }>();
  const current = useEffectEvent(currentOpen);
  const kind = source?.kind;
  const id = source?.id;
  const active = kind && isPublicationScopeId(id) && id !== PAGE_GLOBAL_CONTEXT;
  const retry = useCallback(() => {
    setRead(undefined);
    setRound((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!active) {
      setRead(undefined);
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const finish = (result: ReportRuleOptions) => {
      if (!signal.aborted && current(visit)) setRead({ visit, result });
    };
    void loadReportRules({ data: { source: { kind, id }, viewerId }, signal }).then(finish, () =>
      finish({ state: 'unavailable' }),
    );
    return () => controller.abort();
  }, [active, id, kind, round, viewerId, visit]);

  const result = read?.visit === visit ? read.result : undefined;
  let rules: ReportRules | undefined;
  if (active && result?.state === 'available') {
    rules = {
      ...result,
      source: (
        <a
          href={exactRevisionHref(result, getLocale())}
          className="ui-touch-target w-fit text-sm text-muted-foreground underline underline-offset-4"
          target="_blank"
          rel="noopener noreferrer"
        >
          {m.board_community_rules_revision()}
        </a>
      ),
    };
  } else if (active && result?.state !== 'none') {
    rules = {
      state: 'notice',
      content: (
        <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <span role="status">{result ? m.board_community_rules_unavailable() : m.report_rules_loading()}</span>
          {result ? (
            <Button className="ui-control" type="button" variant="link" onClick={retry}>
              {m.report_rules_retry()}
            </Button>
          ) : null}
        </div>
      ),
    };
  }
  return { rules, retry };
}
