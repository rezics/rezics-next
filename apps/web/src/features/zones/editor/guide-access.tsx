import { MAX_ZONE_PAGES } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Check, CircleHelp, CircleMinus, LoaderCircle } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import { zoneHeadline } from '../../../zones/zone-title';
import type { EditorState, ZoneConfigurationResponse } from './model';

export function GuideAccess({
  saved,
  selected,
  locale,
  checks,
  checking,
  readWaiting,
  guideChecks,
  linkSummary,
  onReview,
  disabled,
  onCheck,
  onSelect,
}: {
  saved: ZoneConfigurationResponse;
  selected: number;
  locale: string;
  checks: EditorState['guestChecks'];
  checking: EditorState['checkingGuide'];
  readWaiting: boolean;
  disabled: boolean;
  guideChecks: EditorState['guideChecks'];
  linkSummary: string | undefined;
  onReview(): void;
  onCheck(resume?: boolean): void;
  onSelect(index: number): void;
}) {
  const pages = saved.configuration.pages;
  const titles = pages.map(({ document }) => zoneHeadline(document, locale));
  const names = titles.map((title) => title?.text.normalize().toLocaleLowerCase(locale).replace(/\s+/g, ' '));
  return (
    <div className="space-y-2">
      <span role="status" className="sr-only">
        {checks.size > 0 &&
          m.zone_guide_summary({
            opened: [...checks.values()].filter((result) => result === 'open').length,
            count: pages.length,
          })}
        {!checking && guideChecks && linkSummary}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          className="ui-control h-auto max-w-full text-start whitespace-normal"
          variant="outline"
          disabled={(disabled || readWaiting) && !checking}
          onClick={() => onCheck()}
        >
          {checking ? m.zone_guide_stop() : m.zone_guide_check_all()}
        </Button>
        {!checking && !!guideChecks?.remaining && (
          <Button
            className="ui-control h-auto max-w-full text-start whitespace-normal"
            disabled={disabled || readWaiting}
            onClick={() => onCheck(true)}
          >
            {m.zone_anchors_more({ count: guideChecks.remaining })}
          </Button>
        )}
        {linkSummary && (
          <Button
            className="ui-control h-auto max-w-full text-start whitespace-normal underline underline-offset-4"
            variant="link"
            disabled={disabled}
            onClick={onReview}
          >
            {linkSummary}
          </Button>
        )}
      </div>
      {linkSummary && <p className="text-sm text-muted-foreground">{m.zone_links_guest({ limit: MAX_ZONE_PAGES })}</p>}
      {checking && (
        <p role="status">
          {m.zone_guide_checking()} <bdi dir="ltr">/{checking.path}</bdi>
        </p>
      )}
      {(checking || checks.size > 0) && (
        <ol aria-label={m.zone_guide_check()} className="divide-y border-y">
          {pages.map(({ id, route }, index) => {
            const title = titles[index];
            const name = names[index];
            const repeated = name && names.indexOf(name) !== names.lastIndexOf(name);
            const path = route ? '/' + route : m.zone_home();
            const result = checks.get(id);
            const busy = checking?.path === route;
            const Icon = busy
              ? LoaderCircle
              : result === 'open'
                ? Check
                : result === 'missing'
                  ? CircleMinus
                  : CircleHelp;
            const status = busy
              ? m.zone_guide_checking()
              : result === 'open'
                ? m.zone_guide_opened()
                : result === 'missing'
                  ? m.zone_guide_closed()
                  : result
                    ? m.zone_guide_unknown()
                    : m.zone_guide_unchecked();
            return (
              <li key={id}>
                <Button
                  variant="ghost"
                  className="ui-touch-target h-auto min-h-11 w-full min-w-0 justify-between gap-2 rounded-sm px-2 py-2 text-start font-normal whitespace-normal wrap-anywhere aria-[current=page]:bg-muted"
                  aria-current={index === selected ? 'page' : undefined}
                  disabled={disabled}
                  onClick={() => onSelect(index)}
                >
                  <span className="min-w-0">
                    {title && (
                      <bdi className="line-clamp-2 font-medium" lang={title.lang}>
                        {title.text}
                      </bdi>
                    )}
                    <bdi className={title ? 'text-muted-foreground' : 'font-medium'}>{path}</bdi>
                    {repeated && <span className="block font-medium">{m.zone_find_repeated()}</span>}
                  </span>
                  <span
                    className={cn(
                      'flex max-w-[48%] shrink-0 items-center gap-1.5',
                      result === 'missing' ? 'font-medium' : 'text-muted-foreground',
                    )}
                  >
                    {(busy || result) && (
                      <Icon aria-hidden className={cn('size-4 shrink-0', busy && 'motion-safe:animate-spin')} />
                    )}
                    {status}
                  </span>
                </Button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
