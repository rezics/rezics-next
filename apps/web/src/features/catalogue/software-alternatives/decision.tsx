import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, ChevronRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { subjectPageQuery } from '../../pages/subject-queries';
import { Evidence, type FileDecision } from '../software-releases/files';
import { SubjectLink } from '../software-releases/links';
import { FileChoice } from '../software-releases/release-pair';
import { FileComparison } from './file-comparison';
import { readCandidate } from './candidate';
import { applyRequirements, resume, type List, type Shortlist, type Build } from './shortlist';

type Props = {
  list: List;
  locale: string;
  licenseLabel: string;
  viewer: string | undefined;
  save: Shortlist['save'];
  remove: Shortlist['remove'];
  back: () => void;
  backLabel: string;
};
type Row = Props & { id: string; active: boolean; toggle: () => void };
const action = 'ui-control-sm max-w-full h-auto whitespace-normal';
const muted = 'text-muted-foreground';
const contains = (line: string, term: string) => line.toLowerCase().includes(term.toLowerCase());

function Files({
  candidate,
  file,
  select,
  restore,
  id,
  list,
  save,
  viewer,
  locale,
}: Row & {
  restore: boolean;
  file: Build | undefined;
  select: (next: Build | undefined) => void;
  candidate: NonNullable<ReturnType<typeof readCandidate>>;
}) {
  const o = { locale: locale as never };
  const { application, version, licenses, scope } = candidate;
  const prior = list.chosen?.release === id ? list.chosen : undefined;
  const confirming = useRef(false);
  const summary = useId();
  const need = list.needs.license;
  const eligible = !need || licenses.some((item) => item.cited && item.text === need);
  const comparing = prior && file && prior.id !== file.id;
  const returnTo = subjectHref({ id, label: candidate.title }, locale).href + '#subject-heading';
  const decide: FileDecision = (target, details, peers) => {
    const position = file?.resume.history[file.resume.index];
    const exact = prior?.id === target.id && prior.statement === file?.statement;
    if (
      !file ||
      !position ||
      !application ||
      !version ||
      !eligible ||
      details.ambiguous ||
      (exact && (prior.membership !== application.membership || prior.version !== version.row.id))
    )
      return (
        <p className="mt-3" role="status">
          {m.software_choice_blocked({}, o)}
        </p>
      );
    const updated =
      exact &&
      prior.revisions &&
      (prior.revisions.release !== scope.revision || prior.revisions.file !== details.revision);
    const confirmed = exact && prior.revisions && !updated && !prior.requirementsChanged;
    const line = [target.label, target.description?.text].join(' ');
    const clues = comparing ? [] : [list.needs.system, list.needs.cpu].filter(Boolean);
    return (
      <div className="space-y-2 py-3">
        <div id={summary} className="space-y-2">
          {comparing && (
            <span className="sr-only">
              {m.software_choice_proposed({}, o)} · <bdi>{line}</bdi>
            </span>
          )}
          {exact && !confirmed && (
            <div className="space-y-1 border-s-2 border-primary ps-3">
              <p role="status" className="font-semibold">
                {updated ? m.software_choice_updated({}, o) : m.software_choice_saved({}, o)}
              </p>
              <p>
                <bdi>{target.label}</bdi> <bdi className="font-mono text-xs">{shortenIdentifier(target.id, peers)}</bdi>
              </p>
              {target.description && <p lang={target.description.lang ?? undefined}>{target.description.text}</p>}
              {list.needs.text && (
                <p>
                  {m.software_alt_task({}, o)} · <bdi>{list.needs.text}</bdi>
                </p>
              )}
            </div>
          )}
          {clues.map((term, i) => (
            <p key={i}>
              <bdi>{term}</bdi> ·{' '}
              {contains(line, term) ? m.software_choice_mention({}, o) : m.software_alt_absent({}, o)}
            </p>
          ))}
          <p className={muted}>{m.software_choice_limits({}, o)}</p>
          <div className="font-medium">
            <bdi>{candidate.title}</bdi> · <bdi>{version.text}</bdi>
            {need && (
              <>
                {' '}
                · <bdi>{need}</bdi>
              </>
            )}
          </div>
        </div>
        {confirmed ? (
          <p
            role="status"
            tabIndex={-1}
            ref={(node) => {
              if (node && confirming.current) {
                confirming.current = false;
                node.focus();
              }
            }}
            className="flex flex-wrap items-center gap-2 font-semibold"
          >
            <Check className="size-5 shrink-0" aria-hidden />
            {m.software_choice_selected({}, o)} · <bdi>{target.label}</bdi>
            <bdi className="font-mono text-xs">{shortenIdentifier(target.id, peers)}</bdi>
          </p>
        ) : (
          <Button
            type="button"
            className={action}
            aria-describedby={exact || comparing ? summary : undefined}
            onClick={() => {
              confirming.current = true;
              save({
                ...list,
                chosen: {
                  release: id,
                  membership: application.membership,
                  version: version.row.id,
                  id: file.id,
                  statement: file.statement,
                  revisions: { release: scope.revision, file: details.revision },
                  cursor: position.cursor,
                  reading: position.reading,
                  page: position.page ?? 1,
                },
              });
            }}
          >
            {exact
              ? m.software_choice_confirm({}, o)
              : list.chosen
                ? m.software_choice_replace({}, o)
                : m.software_choice_pick({}, o)}
            {comparing && <bdi className="font-mono text-xs">{shortenIdentifier(target.id, peers)}</bdi>}
          </Button>
        )}
      </div>
    );
  };
  return (
    <div className="mt-2 border-s-2 ps-3">
      <FileChoice
        scope={scope}
        choice={{ file }}
        locale={locale}
        realm={undefined}
        viewer={viewer}
        returnTo={returnTo}
        select={select}
        restore={restore}
        decision={decide}
        review={
          comparing
            ? (proposed, page, withdraw) => (
                <FileComparison
                  scope={scope}
                  prior={prior}
                  sameRelease={prior.membership === application?.membership && prior.version === version?.row.id}
                  proposed={proposed}
                  terms={[list.needs.system, list.needs.cpu].filter(Boolean)}
                  page={page}
                  file={file}
                  locale={locale}
                  viewer={viewer}
                  returnTo={returnTo}
                  decide={decide}
                  withdraw={withdraw}
                  restore={() => select(resume(prior))}
                />
              )
            : undefined
        }
      />
    </div>
  );
}

function Candidate(props: Row) {
  const { id, locale, list, active, toggle, remove, save } = props;
  const o = { locale: locale as never };
  const name = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [inspection, refresh] = useState(0);
  const options = subjectPageQuery(id, locale);
  const query = useQuery({
    ...options,
    queryKey: ['software-shortlist', name, inspection, ...options.queryKey],
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    throwOnError: false,
  });
  const busy = query.isPending || query.isFetching;
  const item = !busy && query.isSuccess && query.data.kind === 'page' && readCandidate(query.data.page, id, locale);
  const chosen = list.chosen?.release === id ? list.chosen : undefined;
  const [file, select] = useState<Build | undefined>(() => chosen && resume(chosen));
  const suffix = shortenIdentifier(id, list.ids);
  const { license, text, system } = list.needs;
  const unknown = m.subject_compare_need_unknown({}, o);
  return (
    <li className="min-w-0 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h3 ref={heading} tabIndex={-1} className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 font-semibold">
          {item && (
            <>
              <SubjectLink destination={{ id, label: item.title }} locale={locale} />
              <bdi>{item.version?.text ?? unknown}</bdi>
            </>
          )}
          {(!item || !item.version || active || list.ids.length > 1) && (
            <bdi className="font-mono text-xs text-muted-foreground">{suffix}</bdi>
          )}
        </h3>
        <Button type="button" variant="ghost" className={action} onClick={() => remove(id)}>
          {m.software_choice_remove({}, o)}
          <span className="sr-only">
            {' '}
            {item && item.title} {suffix}
          </span>
        </Button>
      </div>
      {chosen && (
        <div className="my-2 flex flex-wrap items-center gap-2">
          <p data-saved-file="" tabIndex={-1} className="flex-1 basis-44">
            {chosen.requirementsChanged && (
              <span className="block font-semibold">{m.software_choice_requirements({}, o)}</span>
            )}
            {m.software_choice_saved({}, o)} · <bdi className="font-mono text-xs">{shortenIdentifier(chosen.id)}</bdi>
          </p>
          <Button
            type="button"
            variant="outline"
            className={action}
            onClick={() => {
              heading.current?.focus();
              save({ ...list, chosen: undefined });
            }}
          >
            {m.software_choice_clear({}, o)}
          </Button>
        </div>
      )}
      {busy ? (
        <p role="status">{m.candidate_loading({}, o)}</p>
      ) : !item ? (
        <div role="status" className="space-y-1">
          <p>{m.software_choice_unavailable({}, o)}</p>
          <Button
            type="button"
            variant="outline"
            className={action}
            onClick={() => {
              heading.current?.focus();
              void query.refetch();
            }}
          >
            {m.subject_section_retry({}, o)}
          </Button>
        </div>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              {item.version && (
                <Evidence row={item.version.row} label={m.software_pair_version_sources({}, o)} locale={locale} />
              )}
              <div>
                <span className={muted}>{props.licenseLabel}</span> {item.licenses.length === 0 && unknown}
              </div>
              {item.licenses.map(({ row, text, cited }) => (
                <div key={row.id}>
                  <bdi className="font-medium">{text}</bdi>
                  {license && (
                    <>
                      {' '}
                      ·{' '}
                      {license === text
                        ? cited
                          ? m.subject_compare_need_match({}, o)
                          : m.software_choice_uncited({}, o)
                        : m.software_choice_different({}, o)}
                    </>
                  )}
                  <Evidence row={row} locale={locale} />
                </div>
              ))}
              {!!item.stores.length && (
                <p>
                  <span className={muted}>{m.software_alt_store({}, o)}</span> ·{' '}
                  <bdi>{item.stores.map((s) => s.label).join(', ')}</bdi>
                </p>
              )}
            </div>
            <div>
              <p className={muted}>{m.software_choice_check({}, o)}</p>
              <p lang={item.description.lang ?? undefined}>{item.description.text || unknown}</p>
              {[text, system]
                .filter((term) => term && !contains(item.title + ' ' + item.description.text, term))
                .map((term, i) => (
                  <p key={i}>
                    <bdi>{term}</bdi> · {m.software_alt_absent({}, o)}
                  </p>
                ))}
            </div>
          </div>
          {item.files ? (
            active ? (
              <Files
                {...props}
                candidate={item}
                restore={inspection > 0}
                file={file}
                select={(next) => {
                  select(next);
                  // Reopen the release and the exact window before comparing or returning across cursors.
                  if (next && chosen && (next.id !== chosen.id || (file && file.id !== chosen.id)))
                    refresh((n) => n + 1);
                }}
              />
            ) : (
              <Button
                type="button"
                variant="secondary"
                className={action + ' mt-2'}
                onClick={() => {
                  select(chosen && resume(chosen));
                  toggle();
                }}
                data-files={id}
              >
                {chosen ? m.software_choice_review({}, o) : m.software_pair_pick_file({}, o)}{' '}
                <span className="sr-only">
                  {item.title} {suffix}
                </span>
                <ChevronRight aria-hidden />
              </Button>
            )
          ) : (
            <p className="mt-2 text-muted-foreground">{m.software_choice_no_files({}, o)}</p>
          )}
        </>
      )}
    </li>
  );
}

export function Decision(props: Props & { startWithList: boolean }) {
  const { list, locale, licenseLabel, save } = props;
  const o = { locale: locale as never };
  const [active, expand] = useState(props.startWithList ? undefined : list.chosen?.release);
  const [draft, edit] = useState<List['needs']>();
  const name = useId();
  const head = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const previous = useRef<string | undefined>(undefined);
  const editing = !!draft;
  useLayoutEffect(() => {
    if (editing) return;
    const control =
      previous.current === 'edit'
        ? editButton.current
        : previous.current
          ? head.current
              ?.closest('[role=dialog]')
              ?.querySelector<HTMLElement>(
                previous.current === 'review' ? '[data-saved-file]' : '[data-files="' + previous.current + '"]',
              )
          : undefined;
    previous.current = undefined;
    (control ?? head.current)?.focus();
  }, [active, editing, list.ids]);
  const labels = {
    text: m.software_alt_task({}, o),
    system: m.software_alt_system({}, o),
    cpu: m.software_choice_cpu({}, o),
    license: licenseLabel,
  };
  const fields = ['text', 'license', 'system', 'cpu'] as const;
  if (draft)
    return (
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const next = applyRequirements(list, draft);
          if (next !== list) {
            if (next.chosen && (!active || active === next.chosen.release)) previous.current = 'review';
            save(next);
          }
          edit(undefined);
        }}
      >
        {fields.map((field) => (
          <Field key={field} className="gap-1.5">
            <FieldLabel htmlFor={name + field}>{labels[field]}</FieldLabel>
            <Input
              autoFocus={field === 'text'}
              id={name + field}
              value={draft[field]}
              autoComplete="off"
              maxLength={field === 'text' ? 512 : 128}
              onChange={(event) => edit({ ...draft, [field]: event.target.value })}
            />
          </Field>
        ))}
        <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="outline" className={action} onClick={() => edit(undefined)}>
            {m.action_cancel({}, o)}
          </Button>
          <Button type="submit" className={action}>
            {m.search_apply({}, o)}
          </Button>
        </div>
      </form>
    );
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 bg-popover pb-2">
        <Button
          ref={head}
          aria-label={
            active
              ? m.subject_compare_need_back({ view: m.software_choice_list({ count: list.ids.length }, o) }, o)
              : undefined
          }
          type="button"
          variant="outline"
          className={action}
          onClick={() => {
            if (active) {
              previous.current = active;
              expand(undefined);
            } else props.back();
          }}
        >
          <ArrowLeft aria-hidden />
          {active ? m.subject_connections_return({}, o) : props.backLabel}
        </Button>
        <Button
          ref={editButton}
          type="button"
          variant="outline"
          className={action}
          onClick={() => {
            previous.current = 'edit';
            edit(list.needs);
          }}
        >
          {m.subject_compare_need_edit({}, o)}
        </Button>
      </div>
      {!active && <p className={muted}>{m.software_choice_limits({}, o)}</p>}
      <ul className="mt-2 divide-y border-t">
        {(active ? [active] : list.ids).map((id) => (
          <Candidate
            {...props}
            remove={(id) => {
              expand(undefined);
              props.remove(id);
            }}
            key={id}
            id={id}
            active={active === id}
            toggle={() => expand(id)}
          />
        ))}
      </ul>
    </>
  );
}
