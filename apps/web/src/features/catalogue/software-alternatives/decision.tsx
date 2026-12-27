import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { subjectPageQuery } from '../../pages/subject-queries';
import { Evidence } from '../software-releases/files';
import { SubjectLink } from '../software-releases/links';
import { FileChoice } from '../software-releases/release-pair';
import { readCandidate } from './candidate';
import { resume, type List, type Shortlist, type Build } from './shortlist';

type Props = {
  list: List;
  locale: string;
  licenseLabel: string;
  viewer: string | undefined;
  save: Shortlist['save'];
  remove: Shortlist['remove'];
};
type Row = Props & { id: string; active: boolean; toggle: () => void };
const action = 'ui-control-sm max-w-full h-auto whitespace-normal';
const muted = 'text-muted-foreground';
const contains = (line: string, term: string) => line.toLowerCase().includes(term.toLowerCase());

function Files({
  candidate,
  id,
  list,
  save,
  viewer,
  locale,
}: Row & { candidate: NonNullable<ReturnType<typeof readCandidate>> }) {
  const o = { locale: locale as never };
  const { application, version, licenses, scope } = candidate;
  const prior = list.chosen?.release === id ? list.chosen : undefined;
  const [file, select] = useState<Build | undefined>(() => prior && resume(prior));
  const need = list.needs.license;
  const eligible = !need || licenses.some((item) => item.cited && item.text === need);
  return (
    <div className="mt-2 border-s-2 ps-3">
      <FileChoice
        scope={scope}
        choice={{ file }}
        locale={locale}
        realm={undefined}
        viewer={viewer}
        returnTo={window.location.pathname + '#subject-heading'}
        select={select}
        restore={false}
        decision={(target, ambiguous) => {
          const position = file?.resume.history[file.resume.index];
          const exact = prior && prior.id === target.id && prior.statement === file?.statement;
          if (
            !file ||
            !position ||
            !application ||
            !version ||
            !eligible ||
            ambiguous ||
            (exact && (prior.membership !== application.membership || prior.version !== version.row.id))
          )
            return (
              <p className="mt-3" role="status">
                {m.software_choice_blocked({}, o)}
              </p>
            );
          const line = [target.label, target.description?.text].join(' ');
          const clues = [list.needs.system, list.needs.cpu].filter(Boolean);
          return (
            <div className="space-y-2 py-3">
              {clues.map((term, i) => (
                <p key={i}>
                  <bdi>{term}</bdi> ·{' '}
                  {contains(line, term) ? m.software_choice_mention({}, o) : m.software_alt_absent({}, o)}
                </p>
              ))}
              <p className={muted}>{m.software_choice_limits({}, o)}</p>
              {exact ? (
                <p role="status" className="flex items-start gap-2 font-semibold">
                  <Check className="size-5 shrink-0" aria-hidden />
                  {m.software_choice_selected({}, o)} · <bdi>{target.label}</bdi>
                </p>
              ) : (
                <Button
                  type="button"
                  className={action}
                  onClick={() =>
                    save({
                      ...list,
                      chosen: {
                        release: id,
                        membership: application.membership,
                        version: version.row.id,
                        id: file.id,
                        statement: file.statement,
                        cursor: position.cursor,
                        reading: position.reading,
                        page: position.page ?? 1,
                      },
                    })
                  }
                >
                  {prior || list.chosen ? m.software_choice_replace({}, o) : m.software_choice_pick({}, o)}
                </Button>
              )}
            </div>
          );
        }}
      />
    </div>
  );
}

function Candidate(props: Row) {
  const { id, locale, list, active, toggle, remove, save } = props;
  const o = { locale: locale as never };
  const name = useId();
  const options = subjectPageQuery(id, locale);
  const query = useQuery({
    ...options,
    queryKey: ['software-shortlist', name, ...options.queryKey],
    gcTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    throwOnError: false,
  });
  const busy = query.isPending || query.isFetching;
  const item = !busy && query.isSuccess && query.data.kind === 'page' && readCandidate(query.data.page, id, locale);
  const chosen = list.chosen?.release === id;
  const suffix = shortenIdentifier(id, list.ids);
  const { license, text, system } = list.needs;
  const unknown = m.subject_compare_need_unknown({}, o);
  return (
    <li className="min-w-0 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <h3 className="flex min-w-0 flex-wrap items-center gap-x-2 font-semibold">
          {item && (
            <>
              <SubjectLink destination={{ id, label: item.title }} locale={locale} />
              <bdi>{item.version?.text ?? unknown}</bdi>
            </>
          )}
          <bdi className="font-mono text-xs text-muted-foreground">{suffix}</bdi>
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
        <Button type="button" variant="outline" className={action} onClick={() => save({ ...list, chosen: undefined })}>
          {m.software_choice_clear({}, o)}
        </Button>
      )}
      {busy ? (
        <p role="status">{m.candidate_loading({}, o)}</p>
      ) : !item ? (
        <div role="status" className="space-y-1">
          <p>{m.software_choice_unavailable({}, o)}</p>
          <Button type="button" variant="outline" className={action} onClick={() => void query.refetch()}>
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
            <>
              <Button
                type="button"
                variant="secondary"
                className={action + ' mt-2'}
                onClick={toggle}
                aria-expanded={active}
              >
                {m.software_pair_pick_file({}, o)}{' '}
                <span className="sr-only">
                  {item.title} {suffix}
                </span>
                <ChevronDown className={active ? 'rotate-180' : ''} aria-hidden />
              </Button>
              {active && <Files {...props} candidate={item} />}
            </>
          ) : (
            <p className="mt-2 text-muted-foreground">{m.software_choice_no_files({}, o)}</p>
          )}
        </>
      )}
    </li>
  );
}

export function Decision(props: Props) {
  const { list, locale, licenseLabel, save } = props;
  const o = { locale: locale as never };
  const [active, expand] = useState(list.chosen?.release);
  const [draft, edit] = useState<List['needs']>();
  const name = useId();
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
          save({
            ...list,
            needs: {
              text: draft.text.trim(),
              system: draft.system.trim(),
              cpu: draft.cpu.trim(),
              license: draft.license.trim(),
            },
          });
          edit(undefined);
        }}
      >
        {fields.map((field) => (
          <Field key={field} className="gap-1.5">
            <FieldLabel htmlFor={name + field}>{labels[field]}</FieldLabel>
            <Input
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
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-36 flex-1">
          <bdi className="font-semibold">
            {fields
              .map((key) => list.needs[key])
              .filter(Boolean)
              .join(' · ')}
          </bdi>
          <p className={muted}>{m.software_choice_limits({}, o)}</p>
        </div>
        <Button type="button" variant="outline" className={action} onClick={() => edit(list.needs)}>
          {m.subject_compare_need_edit({}, o)}
        </Button>
      </div>
      <ul className="mt-2 divide-y border-t">
        {list.ids.map((id) => (
          <Candidate
            {...props}
            key={id}
            id={id}
            active={active === id}
            toggle={() => expand(active === id ? undefined : id)}
          />
        ))}
      </ul>
    </>
  );
}
