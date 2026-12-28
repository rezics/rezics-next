import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '@rezics/ui/utils';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../../paraglide/messages.js';
import { languageName } from '../../../subject/language';
import { PlainLink, type PageLink } from '../../pages/shared';
import type { NamesFocusTargets, NamesReturnStatus, NamesWindow } from '../work-names/navigation';
import type { WorkNameGroup } from '../work-names/model';
import {
  filterPeopleNames,
  PEOPLE_NAME_FILTER_LENGTH,
  PEOPLE_NAME_GROUP_WINDOW,
  PEOPLE_NAME_ROW_WINDOW,
  type NamesAdvice,
  type PeopleNames,
} from './model';

const heading = 'flex min-h-9 w-full cursor-pointer items-center gap-2 text-sm font-medium';
const control = cn(buttonVariants({ variant: 'link' }), 'ui-control justify-start px-0 text-start', 'underline');
const wrapTarget = 'ui-control justify-start text-start';
const live = () => true;

export function PeopleNamesView({
  names,
  locale,
  retired = false,
  current = live,
  advice,
  retryAdvice,
  sourcesHref,
  termsHref,
  link: Link = PlainLink,
  restored,
  initiallyOpen = false,
  onOpen,
  destinationScope,
  kind = 'people',
  metadata,
  captureSourcesVisit = false,
  returnStatus = 'none',
  focusTargets,
}: {
  names: PeopleNames;
  locale: string;
  retired?: boolean;
  current?: () => boolean;
  advice: NamesAdvice;
  retryAdvice?: (() => void) | undefined;
  sourcesHref: string;
  termsHref: string;
  link?: PageLink;
  restored?: NamesWindow | undefined;
  initiallyOpen?: boolean;
  onOpen?: () => void;
  destinationScope?: string;
  kind?: 'people' | 'work';
  metadata?: ReactNode;
  captureSourcesVisit?: boolean;
  returnStatus?: NamesReturnStatus;
  focusTargets?: NamesFocusTargets | undefined;
}) {
  const o = { locale: locale as never };
  const id = useId();
  const filter = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLElement>(null);
  const [query, setQuery] = useState(restored?.query ?? '');
  const [page, setPage] = useState(restored?.page ?? 0);
  // Saved group indices refer only to the returned filter and language page.
  const [returnedGroups, setReturnedGroups] = useState(restored?.groups);
  const groups = useMemo(() => (names.state === 'ready' ? filterPeopleNames(names.groups, query) : []), [names, query]);
  const count = groups.reduce((sum, group) => sum + group.names.length, 0);
  const offset =
    Math.min(page, Math.max(0, Math.ceil(groups.length / PEOPLE_NAME_GROUP_WINDOW) - 1)) * PEOPLE_NAME_GROUP_WINDOW;
  return (
    <section
      id="supplied-names"
      data-slot="supplied-names"
      className="min-w-0 max-w-3xl scroll-mt-20 space-y-3 [overflow-wrap:anywhere]"
      data-names-page={offset / PEOPLE_NAME_GROUP_WINDOW}
    >
      {!retired && returnStatus === 'changed' && <p role="status">{m.work_names_return_changed({}, o)}</p>}
      {!retired && returnStatus === 'restart' && <p role="status">{m.work_names_return_restart({}, o)}</p>}
      <details
        onToggle={(event) => {
          if (event.target === event.currentTarget && event.currentTarget.open) onOpen?.();
        }}
        open={restored?.expanded ?? (initiallyOpen || returnStatus === 'changed' || returnStatus === 'restart')}
      >
        <NativeDisclosureSummary ref={summary} className={heading}>
          {kind === 'work' ? m.work_names_title({}, o) : m.people_names_heading({}, o)}
        </NativeDisclosureSummary>
        {!retired && kind === 'work' && names.state === 'ready' && names.selected.text && (
          <p className="text-sm text-muted-foreground">
            {names.selected.lang && names.selected.lang !== locale
              ? m.work_names_fallback({}, o)
              : m.work_names_selected({}, o)}{' '}
            <bdi lang={names.selected.lang ?? locale} dir="auto">
              {names.selected.text}
            </bdi>
          </p>
        )}
        {retired ? (
          <p role="status">{m.people_names_retired({}, o)}</p>
        ) : names.state !== 'ready' ? (
          <p role="status">
            {names.state === 'oversized' ? m.people_names_oversized({}, o) : m.people_names_malformed({}, o)}
          </p>
        ) : (
          <div className="@container min-w-0 space-y-2 py-2">
            {metadata}
            {names.groups.length === 0 ? (
              <p>{m.people_names_empty({}, o)}</p>
            ) : (
              <>
                <div
                  className="flex min-w-0 items-center gap-2"
                  hidden={
                    kind === 'people' && !query && names.groups.length === 1 && names.groups[0]?.names.length === 1
                  }
                >
                  <Input
                    id={id}
                    ref={filter}
                    value={query}
                    maxLength={PEOPLE_NAME_FILTER_LENGTH}
                    aria-label={m.people_names_filter({}, o)}
                    placeholder={m.people_names_filter({}, o)}
                    dir="auto"
                    type="search"
                    className="min-w-0 max-w-md [&::-webkit-search-cancel-button]:hidden"
                    onChange={(event) => {
                      setQuery(event.target.value.slice(0, PEOPLE_NAME_FILTER_LENGTH));
                      setReturnedGroups(undefined);
                      setPage(0);
                    }}
                  />
                  {query && (
                    <Button
                      variant="ghost"
                      className={wrapTarget}
                      onClick={() => {
                        setQuery('');
                        setReturnedGroups(undefined);
                        setPage(0);
                        filter.current?.focus();
                      }}
                    >
                      {m.people_names_reset({}, o)}
                    </Button>
                  )}
                </div>
                {query &&
                  kind === 'people' &&
                  names.selected.text &&
                  !groups.some(
                    (group) =>
                      group.language === names.selected.lang &&
                      group.names.some((name) => name.text === names.selected.text),
                  ) && (
                    <p className="text-sm text-muted-foreground">
                      {m.people_names_selected({}, o)} ·{' '}
                      <bdi lang={names.selected.lang ?? locale} dir="auto">
                        {names.selected.text}
                      </bdi>
                    </p>
                  )}
                {query && count > 0 && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {m.people_names_count({ count }, o)}
                  </p>
                )}
                {groups.length === 0 ? (
                  <p role="status">{m.people_names_no_match({}, o)}</p>
                ) : (
                  <>
                    <div className="divide-y divide-border" key={query}>
                      {groups.slice(offset, offset + PEOPLE_NAME_GROUP_WINDOW).map((group, index) => (
                        <NameGroup
                          key={group.language}
                          group={group}
                          titleRole={kind === 'work' ? m.work_names_label({}, o) : m.people_names_label({}, o)}
                          expanded={!!query || group.names.length <= 6}
                          selected={
                            kind === 'people' && names.selected.lang === group.language
                              ? names.selected.text
                              : undefined
                          }
                          locale={locale}
                          current={current}
                          index={offset + index}
                          restored={returnedGroups?.find((g) => g.index === offset + index)}
                          focusTargets={focusTargets}
                        />
                      ))}
                    </div>
                    {groups.length > PEOPLE_NAME_GROUP_WINDOW && (
                      <div className="flex flex-wrap items-center gap-3">
                        <p>
                          {m.people_names_groups(
                            {
                              start: offset + 1,
                              end: Math.min(offset + PEOPLE_NAME_GROUP_WINDOW, groups.length),
                              total: groups.length,
                            },
                            o,
                          )}
                        </p>
                        {page > 0 && (
                          <Button
                            variant="outline"
                            className={wrapTarget}
                            onClick={() => {
                              setReturnedGroups(undefined);
                              setPage((value) => value - 1);
                              summary.current?.focus();
                            }}
                          >
                            {m.people_names_previous({}, o)}
                          </Button>
                        )}
                        {offset + PEOPLE_NAME_GROUP_WINDOW < groups.length && (
                          <Button
                            variant="outline"
                            className={wrapTarget}
                            onClick={() => {
                              setReturnedGroups(undefined);
                              setPage((value) => value + 1);
                              summary.current?.focus();
                            }}
                          >
                            {m.people_names_next({}, o)}
                          </Button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}
        {!retired && (
          <div className="border-t border-border py-2">
            {destinationScope && <p className="text-sm text-muted-foreground">{destinationScope}</p>}
            <p role="status" className="text-sm text-muted-foreground">
              {advice === 'signed-out'
                ? m.people_names_signed_out({}, o)
                : advice === 'pending'
                  ? m.people_names_advice_pending({}, o)
                  : advice === 'unavailable'
                    ? m.people_names_advice_unavailable({}, o)
                    : advice === 'denied'
                      ? m.people_names_advice_denied({}, o)
                      : m.people_names_advice_allowed({}, o)}
            </p>
            <div className="flex flex-wrap gap-3">
              {advice === 'unavailable' && retryAdvice && (
                <Button variant="outline" className={wrapTarget} onClick={retryAdvice}>
                  {m.people_names_retry({}, o)}
                </Button>
              )}
              <span data-names-terms>
                <Link href={termsHref} className={control}>
                  {m.catalogue_terms_title({}, o)}
                </Link>
              </span>
              {captureSourcesVisit ? (
                <span data-names-sources>
                  <Link href={sourcesHref} className={control}>
                    {m.work_names_sources({}, o)}
                  </Link>
                </span>
              ) : (
                <Link href={sourcesHref} className={control}>
                  {m.work_names_sources({}, o)}
                </Link>
              )}
            </div>
          </div>
        )}
      </details>
    </section>
  );
}

function NameGroup({
  group,
  expanded,
  titleRole,
  selected,
  locale,
  current,
  index,
  restored,
  focusTargets,
}: {
  group: WorkNameGroup;
  expanded: boolean;
  titleRole: string;
  selected: string | undefined;
  locale: string;
  current: () => boolean;
  index: number;
  restored?: NamesWindow['groups'][number] | undefined;
  focusTargets?: NamesFocusTargets | undefined;
}) {
  const o = { locale: locale as never };
  const summary = useRef<HTMLElement>(null);
  const [page, setPage] = useState(restored?.page ?? 0);
  const languageId = useId();
  const language = languageName(group.language, locale) ?? group.language;
  const local = languageName(group.language, group.language);
  const offset =
    Math.min(page, Math.max(0, Math.ceil(group.names.length / PEOPLE_NAME_ROW_WINDOW) - 1)) * PEOPLE_NAME_ROW_WINDOW;
  return (
    <details
      className="min-w-0 @xl:grid @xl:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] @xl:gap-x-4 @xl:[&::details-content]:col-start-2 @xl:[&::details-content]:row-start-1"
      data-name-language={group.language}
      data-name-index={index}
      data-name-page={offset / PEOPLE_NAME_ROW_WINDOW}
      open={restored?.open ?? expanded}
    >
      <NativeDisclosureSummary
        ref={(element) => {
          summary.current = element;
          return focusTargets?.group(group.language)(element);
        }}
        className={cn(heading, 'flex-wrap self-start gap-y-0 py-2')}
      >
        <span id={languageId}>{language}</span>
        {local && local !== language && (
          <bdi lang={group.language} dir="auto" className="font-normal text-muted-foreground">
            {local}
          </bdi>
        )}
        {group.names.length > 1 && (
          <span className="font-normal tabular-nums text-muted-foreground">{group.names.length}</span>
        )}
      </NativeDisclosureSummary>
      <ul className="min-w-0">
        {group.names.slice(offset, offset + PEOPLE_NAME_ROW_WINDOW).map((name) => (
          <CopyName
            key={name.text}
            text={name.text}
            language={group.language}
            languageId={languageId}
            roles={name.roles
              .map((role) =>
                role === 'alias'
                  ? m.work_names_alias({}, o)
                  : selected === name.text
                    ? m.people_names_selected({}, o)
                    : titleRole,
              )
              .join(' · ')}
            locale={locale}
            current={current}
            focusTarget={focusTargets?.name(group.language, name)}
          />
        ))}
      </ul>
      {group.names.length > PEOPLE_NAME_ROW_WINDOW && (
        <div className="flex flex-wrap items-center gap-3" lang={locale} dir="auto">
          <p>
            {m.people_names_rows(
              {
                start: offset + 1,
                end: Math.min(offset + PEOPLE_NAME_ROW_WINDOW, group.names.length),
                total: group.names.length,
              },
              o,
            )}
          </p>
          {page > 0 && (
            <Button
              variant="outline"
              className={wrapTarget}
              onClick={() => {
                setPage((value) => value - 1);
                summary.current?.focus();
              }}
            >
              {m.people_names_previous({}, o)}
            </Button>
          )}
          {offset + PEOPLE_NAME_ROW_WINDOW < group.names.length && (
            <Button
              variant="outline"
              className={wrapTarget}
              onClick={() => {
                setPage((value) => value + 1);
                summary.current?.focus();
              }}
            >
              {m.people_names_more({}, o)}
            </Button>
          )}
        </div>
      )}
    </details>
  );
}

function CopyName({
  text,
  language,
  languageId,
  roles,
  locale,
  current,
  focusTarget,
}: {
  text: string;
  language: string;
  languageId: string;
  roles: string;
  locale: string;
  current: () => boolean;
  focusTarget?: ReturnType<NamesFocusTargets['name']> | undefined;
}) {
  const o = { locale: locale as never };
  const id = useId();
  const [status, setStatus] = useState<'idle' | 'pending' | 'copied' | 'failed'>('idle');
  const busy = useRef(false);
  const control = useRef<HTMLButtonElement>(null);
  return (
    <li className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-1">
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-3">
        <bdi
          id={id + '-name'}
          className="min-w-0 select-all whitespace-pre-wrap text-left font-medium"
          lang={language}
          dir="auto"
          data-supplied-name
        >
          {text}
        </bdi>
        <span className="text-sm text-muted-foreground">{roles}</span>
      </span>
      <Button
        ref={(element) => {
          control.current = element;
          return focusTarget?.(element);
        }}
        variant="ghost"
        className="ui-control text-destination"
        aria-labelledby={id + '-action ' + id + '-name ' + languageId}
        aria-describedby={id}
        aria-busy={status === 'pending'}
        onBlur={() => {
          if (status === 'copied') setStatus('idle');
        }}
        onClick={async () => {
          if (busy.current || !current()) return;
          busy.current = true;
          setStatus('pending');
          let next: 'copied' | 'failed' = 'copied';
          try {
            await navigator.clipboard.writeText(text);
          } catch {
            next = 'failed';
          }
          busy.current = false;
          if (current() && control.current?.isConnected) setStatus(next);
        }}
      >
        <span id={id + '-action'}>{m.work_names_copy({}, o)}</span>
      </Button>
      <span id={id} role="status" className="col-span-full text-sm text-muted-foreground empty:hidden">
        {status === 'copied' ? m.work_names_copied({}, o) : status === 'failed' ? m.work_names_copy_failed({}, o) : ''}
      </span>
      {status === 'failed' && (
        <textarea
          data-manual-spelling
          readOnly
          rows={2}
          value={text}
          dir="auto"
          lang={language}
          aria-labelledby={id + '-name'}
          aria-describedby={id}
          className="col-span-full mt-2 w-full rounded-md border border-input bg-background p-2 text-base focus-visible:outline-2 focus-visible:outline-ring"
          onFocus={(event) => event.currentTarget.select()}
          onClick={(event) => event.currentTarget.select()}
        />
      )}
    </li>
  );
}
