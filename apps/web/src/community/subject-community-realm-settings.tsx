import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useEffect, useId, useRef, useState } from 'react';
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
  return <Settings key={`${props.subjectId}:${subject}`} {...props} reader={subject} csrfToken={csrfToken} />;
}

function Settings({ subjectId, realms, reader, csrfToken, onSaved }: Props & { reader: string; csrfToken: string }) {
  const queryClient = useQueryClient();
  const queryKey = ['subject-community-realm-settings', subjectId, reader] as const;
  const observation = useQuery({
    ...personalRead,
    queryKey,
    queryFn: ({ signal }) => readSubjectCommunityRealmSettings({ data: { subjectId, reader }, signal }),
    retry: false,
  });
  useEffect(() => {
    return () =>
      queryClient.removeQueries({ queryKey: ['subject-community-realm-settings', subjectId, reader], exact: true });
  }, [queryClient, subjectId, reader]);

  const [draft, setDraft] = useState<Configuration | null>(null);
  const [failure, setFailure] = useState<'conflict' | 'unavailable' | null>(null);
  const [pending, setPending] = useState(false);
  const running = useRef<AbortController | null>(null);
  const receipt = useRef<{ digest: string; key: string } | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  const config = observation.data?.kind === 'current' ? observation.data.configuration : null;
  if (!config) return null;
  const editor = draft ?? config;

  async function save() {
    if (editor.withheld || running.current) return;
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
    setFailure(null);
    try {
      const result = await saveSubjectCommunityRealmSettings({
        data: { subjectId, reader, configuration, key: receipt.current.key },
        headers: { 'X-CSRF-Token': csrfToken },
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      switch (result.kind) {
        case 'current':
          queryClient.setQueryData(queryKey, result);
          setDraft(null);
          receipt.current = null;
          await onSaved?.();
          break;
        case 'hidden':
          queryClient.setQueryData(queryKey, result);
          setDraft(null);
          break;
        default:
          setFailure(result.kind);
      }
    } catch {
      if (!request.signal.aborted) setFailure('unavailable');
    } finally {
      running.current = null;
      if (!request.signal.aborted) setPending(false);
    }
  }

  async function reload() {
    const result = await observation.refetch();
    if (result.data?.kind === 'current' && !result.isError) {
      setDraft(null);
      setFailure(null);
      receipt.current = null;
    }
  }

  return (
    <RealmSettingsForm
      editor={editor}
      realms={realms}
      pending={pending}
      dirty={draft !== null}
      failure={failure}
      onChange={setDraft}
      onSave={save}
      onReload={reload}
    />
  );
}

function RealmSettingsForm({
  editor,
  realms,
  pending,
  dirty,
  failure,
  onChange,
  onSave,
  onReload,
}: {
  editor: Configuration;
  realms: readonly Realm[];
  pending: boolean;
  dirty: boolean;
  failure: 'conflict' | 'unavailable' | null;
  onChange: (configuration: Configuration) => void;
  onSave: () => Promise<void>;
  onReload: () => Promise<void>;
}) {
  const selector = useId();
  const officialId = editor.officialRealmId ?? '';
  const outsideCount = editor.sourceRealmIds.filter((id) => !realms.some((realm) => realm.id === id)).length;
  return (
    <details className="mt-4">
      <summary className="w-fit cursor-pointer text-sm font-medium">{m.subject_realm_settings()}</summary>
      {editor.withheld ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm">{m.subject_realm_settings_withheld()}</p>
          <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={() => onChange({ ...editor, withheld: false })}>
            {m.subject_realm_settings_use_visible()}
          </Button>
        </div>
      ) : (
        <form
          className="mt-3 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void onSave();
          }}
        >
          <fieldset className="space-y-2" disabled={pending}>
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
                      onChange({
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
          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor={selector}>
              {m.subject_realm_settings_official()}
            </label>
            <NativeSelect
              id={selector}
              value={officialId}
              disabled={pending}
              onChange={(event) => onChange({ ...editor, officialRealmId: event.target.value || null })}
            >
              <NativeSelectOption value="">{m.subject_realm_settings_no_official()}</NativeSelectOption>
              {officialId && !realms.some((realm) => realm.id === officialId) && (
                <NativeSelectOption value={officialId}>{m.subject_realm_settings_keep_official()}</NativeSelectOption>
              )}
              {realms.map((realm) => (
                <NativeSelectOption key={realm.id} value={realm.id}>
                  {realm.title}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button className="ui-control-sm" type="submit" size="sm" disabled={!dirty || pending || failure === 'conflict'}>
              {m.subject_realm_settings_save()}
            </Button>
            {failure === 'conflict' && (
              <Button className="ui-control-sm" type="button" size="sm" variant="outline" onClick={() => void onReload()}>
                {m.subject_realm_settings_reload()}
              </Button>
            )}
          </div>
          {failure && (
            <p role="alert" className="text-sm">
              {failure === 'conflict' ? m.subject_realm_settings_conflict() : m.subject_realm_settings_unavailable()}
            </p>
          )}
        </form>
      )}
    </details>
  );
}
