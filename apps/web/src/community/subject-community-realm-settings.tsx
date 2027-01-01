import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { RealmEditorComparison } from './realm-management/editor-recovery';
import { DisclosureSection } from '@rezics/ui/native-disclosure';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { ChoiceField } from '@rezics/ui/choice-field';
import { useLayoutEffect, useRef, useState } from 'react';
import { personalRead } from '../kernel/query';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session/query';
import {
  readSubjectCommunityRealmSettings,
  saveSubjectCommunityRealmSettings,
  type RealmSettingsResult,
} from './subject-community-realm-settings-actions';

type Configuration = Extract<RealmSettingsResult, { kind: 'current' }>['configuration'];
type Realm = { id: string; title: string };
type Props = {
  subjectId: string;
  realms: readonly Realm[];
  onSaved?: () => void | Promise<void>;
};

export function SubjectCommunityRealmSettings(props: Props) {
  const { state, subject, csrfToken } = useSession();
  if (state !== 'signed-in' || !subject || !csrfToken) return null;
  return (
    <SubjectRealmSettingsEditor
      key={`${props.subjectId}:${subject}`}
      {...props}
      reader={subject}
      read={(signal) =>
        readSubjectCommunityRealmSettings({ data: { subjectId: props.subjectId, reader: subject }, signal })
      }
      save={({ configuration, key }, signal) =>
        saveSubjectCommunityRealmSettings({
          data: { subjectId: props.subjectId, reader: subject, configuration, key },
          headers: { 'X-CSRF-Token': csrfToken },
          signal,
        })
      }
    />
  );
}

type Save = { configuration: Omit<Configuration, 'withheld'>; key: string };
type Failure = { reason: 'conflict' | 'unavailable'; check: 'waiting' | 'checking' | 'settings' | 'unavailable' };
type ReadWrite = {
  reader: string;
  read: (signal: AbortSignal) => Promise<RealmSettingsResult>;
  save: (command: Save, signal: AbortSignal) => Promise<RealmSettingsResult>;
};

function sameSources(a: Configuration, b: Configuration) {
  return (
    a.sourceRealmIds.length === b.sourceRealmIds.length && a.sourceRealmIds.every((id) => b.sourceRealmIds.includes(id))
  );
}

export function SubjectRealmSettingsEditor({ subjectId, realms, reader, read, save, onSaved }: Props & ReadWrite) {
  const queryClient = useQueryClient();
  const queryKey = ['subject-community-realm-settings', subjectId, reader] as const;
  const observation = useQuery({
    ...personalRead,
    queryKey,
    queryFn: ({ signal }) => read(signal),
    retry: false,
  });
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Configuration | null>(null);
  const baseline = useRef<Configuration | null>(null);
  const [failure, setFailure] = useState<Failure>();
  const [pending, setPending] = useState(false);
  const running = useRef<AbortController | null>(null);
  const receipt = useRef<{ digest: string; key: string } | null>(null);
  useLayoutEffect(
    () => () => {
      running.current?.abort();
      queryClient.removeQueries({ queryKey: ['subject-community-realm-settings', subjectId, reader], exact: true });
    },
    [queryClient, subjectId, reader],
  );

  // Checking the current projection never grants authority to retry the write.
  useVisibleRead(
    failure,
    open && failure?.check === 'waiting' && !pending && observation.data?.kind !== 'hidden' ? 0 : null,
    () => {
      if (!failure || running.current) return;
      const request = new AbortController();
      running.current = request;
      setFailure({ ...failure, check: 'checking' });
      const finish = (result: RealmSettingsResult) => {
        if (request.signal.aborted || running.current !== request) return;
        running.current = null;
        if (result.kind === 'hidden') {
          setDraft(null);
          baseline.current = null;
          receipt.current = null;
          setFailure(undefined);
          return;
        }
        setFailure({ ...failure, check: result.kind === 'current' ? 'settings' : 'unavailable' });
      };
      void observation.refetch().then(
        ({ data, isError }) => finish(data && !isError ? data : { kind: 'unavailable' }),
        () => finish({ kind: 'unavailable' }),
      );
    },
  );

  const config = observation.data?.kind === 'current' ? observation.data.configuration : null;
  const section = {
    label: m.subject_realm_settings(),
    className: 'mt-4',
    onToggle: (event: React.ToggleEvent<HTMLDetailsElement>) => setOpen(event.currentTarget.open),
  };
  if (!config)
    return failure && observation.data?.kind !== 'hidden' ? (
      <DisclosureSection {...section}>
        <RealmEditorComparison
          state={{ kind: failure.check === 'settings' ? 'unavailable' : failure.check }}
          check={() => setFailure({ ...failure, check: 'waiting' })}
          matches={false}
        >
          {null}
        </RealmEditorComparison>
      </DisclosureSection>
    ) : null;
  const current = config;
  const reviewing = !!failure || (!!draft && draft.revision !== current.revision);
  const editor = current.withheld && reviewing ? current : (draft ?? current);
  const matches = editor.officialRealmId === current.officialRealmId && sameSources(editor, current);
  const uncertain = failure?.reason === 'unavailable';
  const retry = uncertain && failure.check === 'settings' && !editor.withheld;
  function edit(next: Configuration) {
    if (running.current || (reviewing && !editor.withheld)) return;
    if (!draft || editor.withheld) {
      baseline.current = current;
      receipt.current = null;
      setFailure(undefined);
    }
    setDraft(next);
  }

  function review(keep: boolean) {
    if (running.current || editor.withheld || (failure && failure.check !== 'settings')) return;
    const initial = baseline.current;
    setDraft(
      keep && initial && !matches
        ? {
            ...current,
            officialRealmId:
              editor.officialRealmId === initial.officialRealmId ? current.officialRealmId : editor.officialRealmId,
            sourceRealmIds: sameSources(editor, initial) ? current.sourceRealmIds : editor.sourceRealmIds,
          }
        : null,
    );
    baseline.current = current;
    receipt.current = null;
    setFailure(undefined);
  }

  async function submit() {
    if (editor.withheld || !draft || running.current || (reviewing && !retry)) return;
    const configuration = {
      revision: editor.revision,
      officialRealmId: editor.officialRealmId,
      sourceRealmIds: [...editor.sourceRealmIds].sort(),
    };
    const digest = JSON.stringify(configuration);
    if (receipt.current?.digest !== digest) receipt.current = { digest, key: crypto.randomUUID() };
    const request = new AbortController();
    running.current = request;
    setPending(true);
    setFailure(undefined);
    try {
      const result = await save({ configuration, key: receipt.current.key }, request.signal);
      if (request.signal.aborted) return;
      if (result.kind !== 'current' && result.kind !== 'hidden') {
        setFailure({ reason: result.kind, check: 'waiting' });
        return;
      }
      queryClient.setQueryData(queryKey, result);
      baseline.current = null;
      setDraft(null);
      receipt.current = null;
      if (result.kind === 'current') await onSaved?.();
    } catch {
      if (!request.signal.aborted && receipt.current) setFailure({ reason: 'unavailable', check: 'waiting' });
    } finally {
      running.current = null;
      if (!request.signal.aborted) setPending(false);
    }
  }

  const official = current.officialRealmId
    ? (realms.find((r) => r.id === current.officialRealmId)?.title ?? m.subject_realm_settings_other_page({ count: 1 }))
    : m.subject_realm_settings_no_official();
  const outsideCurrent = current.sourceRealmIds.filter((id) => !realms.some((r) => r.id === id)).length;
  const locked = pending || reviewing;
  const officialId = editor.officialRealmId ?? '';
  const outsideCount = editor.sourceRealmIds.filter((id) => !realms.some((realm) => realm.id === id)).length;
  return (
    <DisclosureSection {...section}>
      {editor.withheld ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm">{m.subject_realm_settings_withheld()}</p>
          <Button
            className="ui-control-sm"
            type="button"
            size="sm"
            variant="outline"
            disabled={pending || (!!failure && failure.check !== 'settings')}
            onClick={() => edit({ ...editor, withheld: false })}
          >
            {m.subject_realm_settings_use_visible()}
          </Button>
        </div>
      ) : (
        <form
          className="mt-3 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <fieldset className="space-y-2" disabled={locked}>
            <legend className="text-sm font-medium">{m.subject_realm_settings_sources()}</legend>
            <p className="text-sm text-muted-foreground">{m.subject_realm_settings_sources_hint()}</p>
            {realms.map((realm) => {
              const checked = editor.sourceRealmIds.includes(realm.id);
              return (
                <label key={realm.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    aria-label={realm.title}
                    checked={checked}
                    disabled={!checked && editor.sourceRealmIds.length >= 4}
                    onCheckedChange={(selected) =>
                      edit({
                        ...editor,
                        sourceRealmIds:
                          selected === true
                            ? [...editor.sourceRealmIds, realm.id]
                            : editor.sourceRealmIds.filter((id) => id !== realm.id),
                      })
                    }
                  />
                  {realm.title}
                </label>
              );
            })}
            {outsideCount > 0 && (
              <p className="text-sm text-muted-foreground">
                {m.subject_realm_settings_other_page({ count: outsideCount })}
              </p>
            )}
          </fieldset>
          <ChoiceField
            label={m.subject_realm_settings_official()}
            value={officialId}
            disabled={locked}
            onValueChange={(value) => edit({ ...editor, officialRealmId: value || null })}
            items={[
              { value: '', label: m.subject_realm_settings_no_official() },
              ...(officialId && !realms.some((realm) => realm.id === officialId)
                ? [{ value: officialId, label: m.subject_realm_settings_keep_official() }]
                : []),
              ...realms.map((realm) => ({ value: realm.id, label: realm.title })),
            ]}
          />
          {(!reviewing || retry) && (
            <Button className="ui-control-sm" type="submit" size="sm" disabled={!draft || pending}>
              {retry ? m.realm_appearance_retry() : m.subject_realm_settings_save()}
            </Button>
          )}
        </form>
      )}
      {reviewing && (
        <div className="mt-4 space-y-3">
          <p role="alert" className="text-sm">
            {uncertain
              ? retry
                ? m.realm_appearance_uncertain()
                : m.board_answer_unknown()
              : m.subject_realm_settings_conflict()}
          </p>
          {(!editor.withheld || failure?.check !== 'settings') && (
            <RealmEditorComparison
              state={{ kind: failure?.check ?? 'settings' }}
              check={() => failure && setFailure({ ...failure, check: 'waiting' })}
              matches={matches}
              resolve={review}
            >
              <p>
                {m.subject_realm_settings_official()} · {official}
              </p>
              <p>{m.subject_realm_settings_sources()}</p>
              {current.sourceRealmIds.length ? (
                <ul className="list-disc ps-5">
                  {realms
                    .filter((realm) => current.sourceRealmIds.includes(realm.id))
                    .map((realm) => (
                      <li key={realm.id}>{realm.title}</li>
                    ))}
                  {outsideCurrent > 0 && <li>{m.subject_realm_settings_other_page({ count: outsideCurrent })}</li>}
                </ul>
              ) : (
                <p>{m.subject_realm_settings_no_official()}</p>
              )}
            </RealmEditorComparison>
          )}
        </div>
      )}
    </DisclosureSection>
  );
}
