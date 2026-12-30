import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import type { ProjectManifest } from '@rezics/distribution/project';
import type { PackageLock, SolveIssue } from '@rezics/distribution/solver';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { useEffect, useRef, useState } from 'react';
import { Download, GitFork } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { subjectViewHref } from '../../subject/subject-href';
import type { Reader } from '../../subject/reader';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { downloadLocalBlob } from '../../shell/local-download';
import type { AssetField } from './asset-publication';
import { requiredDependency } from './package-dependency-levels';
import { PreviousProject, ProjectEvidence } from './package-project';
import { loadPackagePlan, type PackageReview, type PlanChoices } from './package-plan-query';
import { linkClass, linkColor, pageText, type Related, type Subject, type PageLink } from './shared';
import { useSubjectCommunityReading } from './subject-community-lifetime';

type Props = {
  subject: Subject;
  fields: AssetField[];
  related: Related;
  locale: string;
  viewer: string | null | undefined;
  realm: string | undefined;
  reader: Reader;
  link: PageLink;
};
const defaults: PlanChoices = { optional: 'none', replacements: false, pins: {}, present: {} };
const reason = {
  'missing-external': m.package_plan_missing_work,
  'unknown-version': m.package_plan_unknown,
  'unsupported-constraint': m.package_plan_unknown,
  missing: m.package_plan_missing,
  unread: m.package_plan_partial,
  release: m.package_plan_missing,
  version: m.package_plan_version,
  pinned: m.package_plan_pin,
  conflict: m.package_plan_conflict,
  replaced: m.package_plan_conflict,
  'optional-disabled': m.package_plan_skipped,
  limit: m.package_plan_limit,
  invalid: m.package_plan_invalid,
};
const status = {
  blocked: m.package_plan_blocked,
  resolved: m.package_plan_resolved,
  incomplete: m.package_plan_incomplete,
  limit: m.package_plan_limit,
  invalid: m.package_plan_invalid,
};

export function PackagePlan(props: Props) {
  const { subject, reader, locale, realm, viewer } = props;
  const lifetime = useSubjectCommunityReading({
    source: subject,
    descriptor: JSON.stringify([subject.id, subject.revision, subject.release, subject.context, realm, locale, viewer]),
    reader: viewer ?? null,
    spoiler: reader.spoilerLevel,
    suitability: reader.suitability,
  });
  if (!lifetime.available) return null;
  return <Planner {...props} key={lifetime.key} current={lifetime.isCurrent} />;
}

function Planner({
  subject,
  fields,
  related,
  locale,
  realm,
  viewer,
  link: Link,
  current,
}: Props & { current: () => boolean }) {
  const o = { locale: locale as never };
  const [choices, setChoices] = useState(defaults);
  const [snapshot, setSnapshot] = useState<PackageReview & { input: PlanChoices }>();
  // A local file never enters PlanChoices or the server request.
  const [baseline, setBaseline] = useState<ProjectManifest>();
  const [downloadFailed, setDownloadFailed] = useState(false);
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const busy = state === 'busy';
  const previous = snapshot?.plan;
  const result = state === 'idle' && snapshot?.input === choices ? snapshot : undefined;
  const plan = result?.plan;
  const project = result?.project;
  const parents = fields.find((field) => field.property === 'rezics:releaseOfPackage')?.rows;
  const packageId =
    subject.type === 'rezics:Package' ? subject.id : parents?.length === 1 ? parents[0]?.content : undefined;
  const entries = new Map(previous?.entries.map((row) => [row.id, row]));
  const versions = new Map(previous?.candidates.map(({ releaseId, version }) => [releaseId, version]));
  // A reopened snapshot can refer to external software before the first solve.
  const requirements = new Map(
    fields
      .find((field) => field.property === requiredDependency)
      ?.rows.map(({ content }) => [content, pageText(related[content]?.labels, locale).text] as const),
  );
  const entryName = (id: string) => {
    const label = entries.get(id)?.label.trim() || requirements.get(id);
    const version = versions.get(id);
    const title = label && label !== id ? label : '';
    return version && title !== version && !title.endsWith(' · ' + version)
      ? [title, version].filter(Boolean).join(' · ')
      : title;
  };
  const ids = [
    ...new Set([
      ...entries.keys(),
      ...versions.keys(),
      ...(previous?.environment ?? []),
      ...Object.keys(choices.pins),
      ...Object.values(choices.pins),
      ...Object.keys(choices.present),
    ]),
  ];
  const peers = identityPeers(
    ids,
    (id) => id,
    (id) => [entryName(id)],
  );
  const optionName = (id: string) => {
    const name = entryName(id);
    const reference = shortenIdentifier(id, peers.get(id));
    return !name ? reference : peers.has(id) ? name + ' · ' + reference : name;
  };
  const show = (id: string) => {
    const row = entries.get(id);
    const name = entryName(id);
    return (
      <>
        {row && name ? (
          <Link
            className={linkClass + ' ' + linkColor + ' hover:underline'}
            href={subjectViewHref(row, locale, 'overview', realm ? 'realm=' + encodeURIComponent(realm) : '')}
          >
            <bdi>{name}</bdi>
          </Link>
        ) : (
          name
        )}
        {(!name || peers.has(id)) && (
          <>
            {' '}
            <ResourceIdentifier value={id} locale={locale} peers={peers.get(id)} />
          </>
        )}
      </>
    );
  };
  function change(part: Partial<PlanChoices>) {
    setChoices((value) => ({ ...value, ...part }));
  }
  function choose(key: 'pins' | 'present', id: string, value?: string) {
    const next = { ...choices[key] };
    if (value === undefined) delete next[id];
    else next[id] = value;
    change({ [key]: next });
  }
  async function calculate() {
    if (!current() || controller.current) return;
    const pending = new AbortController();
    controller.current = pending;
    setDownloadFailed(false);
    setState('busy');
    try {
      const response = await loadPackagePlan({
        data: {
          ...choices,
          id: subject.id,
          realm,
          viewer: viewer ?? undefined,
          locale,
          context: subject.context,
          release: subject.release,
          revision: subject.revision,
        },
        signal: pending.signal,
      });
      if (!pending.signal.aborted && current()) {
        setSnapshot(response ? { ...response, input: choices } : undefined);
        setState(response ? 'idle' : 'error');
      }
    } catch {
      if (!pending.signal.aborted && current()) {
        setSnapshot(undefined);
        setState('error');
      }
    } finally {
      if (controller.current === pending) controller.current = null;
    }
  }
  function save(data: ProjectManifest | PackageLock, filename: string) {
    if (!current() || !lock) return;
    setDownloadFailed(false);
    try {
      downloadLocalBlob(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }), filename);
    } catch {
      setDownloadFailed(true);
    }
  }
  const lock = plan?.result.lock;
  const issue = (row: SolveIssue, index: number) => {
    // A release skipped because a different pin was requested says nothing about that pin's availability.
    const excluded = row.code === 'pinned' && row.related;
    const installed = row.requirement.external && choices.present[row.requirement.packageId]?.trim();
    return (
      <li key={index} className="space-x-2 wrap-anywhere">
        <strong>{excluded ? m.package_project_excluded({}, o) : reason[row.code]({}, o)}</strong>
        {row.chain.map((item) => (
          <span key={item.releaseId}>{show(item.releaseId)} → </span>
        ))}
        {show(excluded ? excluded.releaseId : (row.requirement.releaseId ?? row.requirement.packageId))}
        {row.requirement.constraint && <code dir="ltr">{row.requirement.constraint}</code>}
        {installed && (
          <span>
            {' '}
            · <bdi>{m.package_project_installed({ version: installed }, o)}</bdi>
          </span>
        )}
        {row.related && !excluded && <span> · {show(row.related.releaseId)}</span>}
      </li>
    );
  };
  const rootRelease = baseline?.catalogue?.edges?.find((edge) => edge.kind === 'root')?.to?.releaseId;
  const previousTitle = baseline?.catalogue?.nodes.find((node) => node.id === rootRelease)?.label;
  const packages = new Set(previous?.candidates.map((item) => item.packageId));
  const environment = [...new Set([...(previous?.environment ?? []), ...Object.keys(choices.present)])];
  const pins = [...new Set([...packages, ...Object.keys(choices.pins)])].filter(
    (id) => choices.pins[id] || (previous?.candidates.filter((row) => row.packageId === id).length ?? 0) > 1,
  );
  return (
    <details className="min-w-0 space-y-4 border-y border-border/70 pb-4">
      <NativeDisclosureSummary id="package-plan" className="pt-4 font-semibold">
        {m.package_plan_title({}, o)}
      </NativeDisclosureSummary>
      <p className="text-sm text-muted-foreground">{m.package_plan_note({}, o)}</p>
      {packageId && (
        <PreviousProject
          packageId={packageId}
          context={subject.context}
          locale={locale}
          current={current}
          previous={baseline}
          select={setBaseline}
        />
      )}
      {baseline && !project && (
        <NativeDisclosure
          label={
            <>
              {m.package_project_previous({}, o)} · <bdi>{previousTitle}</bdi>
            </>
          }
        >
          <ProjectEvidence
            previous={baseline}
            proposed={null}
            locale={locale}
            name={entryName}
            show={show}
            current={current}
          />
        </NativeDisclosure>
      )}
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-4">
          <ChoiceField<PlanChoices['optional']>
            aria-label={m.package_plan_title({}, o)}
            className="w-fit"
            value={choices.optional}
            disabled={busy}
            onValueChange={(optional) => change({ optional })}
            items={[
              { value: 'none', label: m.package_plan_required({}, o) },
              { value: 'recommended', label: m.package_plan_recommended({}, o) },
              { value: 'all', label: m.package_plan_all({}, o) },
            ]}
          />
          <label className="flex gap-2 items-center text-sm">
            <input
              type="checkbox"
              checked={choices.replacements}
              onChange={(event) => change({ replacements: event.target.checked })}
            />
            {m.package_plan_replacements({}, o)}
          </label>
        </div>
        {environment.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">{m.package_plan_present({}, o)}</legend>
            {environment.map((id) => (
              <div key={id} className="flex flex-wrap items-center gap-3">
                <label className="flex min-w-0 items-center gap-2 wrap-anywhere">
                  <input
                    type="checkbox"
                    checked={Object.hasOwn(choices.present, id)}
                    onChange={(event) => choose('present', id, event.target.checked ? '' : undefined)}
                  />
                  <bdi>{optionName(id)}</bdi>
                </label>
                {Object.hasOwn(choices.present, id) && (
                  <Input
                    className="max-w-56"
                    value={choices.present[id]}
                    maxLength={128}
                    placeholder={m.package_plan_label({}, o)}
                    aria-label={m.package_plan_label({}, o) + ' · ' + optionName(id)}
                    onChange={(event) => choose('present', id, event.target.value)}
                  />
                )}
              </div>
            ))}
          </fieldset>
        )}
        {pins.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">{m.package_plan_pins({}, o)}</legend>
            {pins.map((id) => {
              const pin = choices.pins[id];
              const releases =
                previous?.candidates.filter((item) => item.packageId === id).map((item) => item.releaseId) ?? [];
              if (pin && !releases.includes(pin)) releases.push(pin);
              return (
                <ChoiceField
                  key={id}
                  wrap
                  label={<bdi className="wrap-anywhere">{optionName(id)}</bdi>}
                  value={pin ?? ''}
                  disabled={busy}
                  onValueChange={(value) => choose('pins', id, value || undefined)}
                  items={[
                    { value: '', label: m.package_plan_auto({}, o) },
                    ...releases.map((value) => ({ value, label: optionName(value) })),
                  ]}
                />
              );
            })}
          </fieldset>
        )}
      </fieldset>
      {busy ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            controller.current?.abort();
            controller.current = null;
            setState('idle');
          }}
        >
          {m.action_cancel({}, o)}
        </Button>
      ) : (
        <Button type="button" variant="outline" onClick={calculate}>
          <GitFork aria-hidden />
          {m.package_plan_run({}, o)}
        </Button>
      )}
      {state === 'error' && <p role="alert">{m.package_plan_failed({}, o)}</p>}
      {plan && (
        <div className="space-y-3 border-s-2 ps-4 text-sm wrap-anywhere">
          <p role="status" className="font-semibold">
            {status[plan.result.status]({}, o)}
          </p>
          {plan.result.selected.length > 0 && !project && (
            <ol className="list-decimal space-y-3 ps-5">
              {plan.result.selected.map((row) => (
                <li key={row.releaseId}>
                  {show(row.releaseId)}{' '}
                  <ul className="ps-2 text-muted-foreground">
                    {plan.result.edges
                      .filter((edge) => edge.from?.releaseId === row.releaseId)
                      .map(({ requirement, to, via }, i) => (
                        <li key={i}>
                          → {show(requirement.releaseId ?? requirement.packageId)}{' '}
                          <bdi dir="ltr">{requirement.constraint}</bdi>
                          {to && <> · {show(to.releaseId)}</>}
                          {via === 'provides' && ' · ' + m.package_plan_provider({}, o)}
                          {via === 'replacesPackage' && ' · ' + m.package_plan_substitute({}, o)}
                        </li>
                      ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
          {plan.result.issues.length > 0 && <ul>{plan.result.issues.map(issue)}</ul>}
          {plan.result.cycles.map((cycle, index) => (
            <p key={index}>
              {m.package_plan_cycle({}, o)}{' '}
              {cycle.map((row) => (
                <span key={row.releaseId}> · {show(row.releaseId)}</span>
              ))}
            </p>
          ))}
          {plan.result.skipped.length > 0 && (
            <NativeDisclosure
              label={
                <>
                  {m.package_plan_skipped({}, o)} ({plan.result.skipped.length})
                </>
              }
            >
              <ul>{plan.result.skipped.map(issue)}</ul>
            </NativeDisclosure>
          )}
          {(plan.incomplete.length > 0 || plan.unavailable > 0) && <p>{m.package_plan_partial({}, o)}</p>}
          {lock && !project && <p role="alert">{m.package_project_failed({}, o)}</p>}
          {project && (
            <ProjectEvidence
              previous={baseline}
              proposed={project}
              locale={locale}
              name={entryName}
              show={show}
              current={current}
            />
          )}
          {lock && (
            <div className="flex flex-wrap items-center gap-2">
              {project && (
                <Button
                  type="button"
                  className="h-auto min-h-10 max-w-full whitespace-normal"
                  onClick={() => save(project, 'rezics-' + project.sha256 + '.project.json')}
                >
                  <Download aria-hidden />
                  {m.package_project_save({}, o)}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className="h-auto min-h-10 max-w-full whitespace-normal"
                onClick={() => save(lock, 'rezics-' + subject.id + '.lock.json')}
              >
                <Download aria-hidden />
                {m.package_plan_save({}, o)}
              </Button>
              {downloadFailed && <p role="alert">{m.package_project_download_error({}, o)}</p>}
            </div>
          )}
        </div>
      )}
    </details>
  );
}
