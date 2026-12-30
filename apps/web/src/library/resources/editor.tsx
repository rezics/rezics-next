import { DisclosureSection } from '@rezics/ui/native-disclosure';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import {
  isLibraryDraft,
  isLibraryRelativePath,
  isLibraryUrl,
  newLibraryId,
  prepareLibraryCopy,
  resourceKinds,
  targetKinds,
  type LibraryDraft,
  type LibraryResource,
  type LibraryResourceKind,
  type LibraryScope,
  type LibraryTarget,
  type LibraryWrite,
} from '@rezics/library-contract';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { CatalogueField } from '../library-identity-fields';
import { field, kindNames, link, muted, resourceHref } from './common';
import type { Access } from './operations';
import { TargetFields, type DraftTarget } from './target';
import { UsedBy } from './used-by';

function definition(form: FormData, kind: LibraryResourceKind, targets: DraftTarget[]): LibraryDraft | string {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const description = String(form.get('description') ?? '');
  const subjectId = text('subjectId');
  const tags = text('tags')
    .split(/\r?\n/)
    .map((tag) => tag.trim())
    .filter(Boolean);
  const draft: LibraryDraft = {
    kind,
    name: text('name'),
    targets: [],
    ...(description ? { description } : {}),
    ...(subjectId ? { subjectId } : {}),
    ...(tags.length ? { tags } : {}),
  };
  for (const target of targets) {
    const { id, name, kind, repositoryId } = target;
    const url = target.url?.trim();
    const relativePath = target.relativePath?.trim();
    if (target.chooseAgain) return m.library_resource_reselect();
    if (repositoryId && !isLibraryRelativePath(relativePath)) return name + ' · ' + m.library_resource_bad_path();
    if ((url || kind === 'link' || kind === 'roblox') && !isLibraryUrl(url, kind === 'roblox'))
      return name + ' · ' + (kind === 'roblox' ? m.library_resource_bad_roblox() : m.library_resource_url_hint());
    draft.targets.push({
      id,
      name: name.trim(),
      kind,
      ...(url ? { url } : {}),
      ...(repositoryId && relativePath ? { repositoryId, relativePath } : {}),
    });
  }
  return isLibraryDraft(draft) ? draft : m.library_resource_invalid();
}

export function Editor({
  access,
  scope,
  resource,
  source,
  selected,
  cancel,
  complete,
}: {
  access: Access;
  scope: LibraryScope;
  resource?: LibraryResource;
  source?: LibraryResource;
  selected?: string | undefined;
  cancel: () => void;
  complete: (change: LibraryWrite) => void;
}) {
  const initial = resource ?? source;
  const [copy] = useState(() => source && prepareLibraryCopy(source, 'personal', scope));
  const [id] = useState(() => resource?.id ?? copy?.id ?? newLibraryId());
  const [kind, changeKind] = useState<LibraryResourceKind>(initial?.kind ?? 'project');
  const [targets, changeTargets] = useState<DraftTarget[]>(() =>
    copy
      ? copy.targets.map((target) => ({ ...target, chooseAgain: !!target.relativePath }))
      : (resource?.targets ?? []),
  );
  const [targetKind, chooseKind] = useState<Exclude<LibraryTarget['kind'], 'repository'>>('folder');
  const [confirm, deleting] = useState(false);
  const [failure, fail] = useState<string>();
  const [retry, uncertain] = useState<LibraryWrite>();
  const [busy, wait] = useState(false);
  const active = useRef<AbortController | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const focus = useRef<string | null>(selected ?? null);
  const locked = !!retry || busy;
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (focus.current) {
      const field = form.current?.querySelector<HTMLInputElement>(`[data-target-name="${focus.current}"]`);
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: 'center' });
    }
    focus.current = null;
  }, [targets]);
  function setKind(next: LibraryResourceKind) {
    if (resource || next === kind) return;
    if (next === 'repository') {
      changeTargets([{ id: newLibraryId(), name: kindNames.repository(), kind: 'repository' }, ...targets]);
    } else if (kind === 'repository') changeTargets(targets.filter((row) => row.kind !== 'repository'));
    changeKind(next);
    chooseKind(next === 'game' ? 'roblox' : 'folder');
  }
  async function save(write: LibraryWrite) {
    if (!access.current() || !access.writable || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    fail(undefined);
    wait(true);
    if (source && !retry) {
      const latest = await access
        .send({ op: 'get', scope: 'personal', id: source.id }, controller.signal)
        .catch(() => ({ op: 'failed', status: 503 }) as const);
      if (!access.current() || controller.signal.aborted) return;
      if (latest.op !== 'get' || latest.value?.revision !== source.revision) {
        active.current = null;
        wait(false);
        fail(m.library_resource_conflict());
        return;
      }
    }
    const result = await access
      .send({ op: 'save', change: write }, controller.signal)
      .catch(() => ({ op: 'failed', status: 503 }) as const);
    if (!access.current() || controller.signal.aborted) return;
    if (result.op === 'save') {
      complete(write);
      return;
    }
    active.current = null;
    wait(false);
    if (result.op !== 'failed' || result.status === 0 || result.status >= 500) {
      uncertain(write);
      return;
    }
    uncertain(undefined);
    if (!write.draft && kind === 'repository' && result.status === 409) fail(m.library_resource_delete_conflict());
    else
      fail(
        result.status === 409 || result.status === 422 ? m.library_resource_conflict() : m.library_resource_invalid(),
      );
  }
  function send(remove: boolean) {
    if (!form.current || locked) return;
    const draft = remove ? null : definition(new FormData(form.current), kind, targets);
    if (typeof draft === 'string') return fail(draft);
    void save({ id, commandId: newLibraryId(), scope, expectedRevision: resource?.revision ?? 0, draft });
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!confirm) send(false);
  }
  return (
    <form ref={form} className="grid min-w-0 gap-5" onSubmit={submit}>
      <h2 className="text-xl font-semibold">
        {source
          ? m.library_resource_copy_to_team()
          : resource
            ? m.library_collection_edit() + ' · ' + resource.name
            : m.library_resource_new()}
      </h2>
      {source && <p className={muted}>{m.library_resource_copy_review()}</p>}
      <fieldset disabled={locked || confirm} className="grid min-w-0 gap-4">
        <div className="grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <label className={field}>
            {m.library_label_name()}
            <Input name="name" maxLength={160} autoComplete="off" required defaultValue={initial?.name} />
          </label>
          <ChoiceField
            label={m.library_column_type()}
            value={kind}
            disabled={!!resource || confirm || locked}
            items={resourceKinds.map((value) => ({
              value,
              label: kindNames[value](),
              disabled: value === 'repository' && kind !== 'repository' && targets.length >= 64,
            }))}
            onValueChange={setKind}
          />
        </div>
        <label className={field}>
          {m.library_copy_note()}
          <Textarea rows={2} name="description" maxLength={2048} defaultValue={initial?.description} />
        </label>
        <DisclosureSection
          label={
            <>
              {m.subject_tags()} · {m.publication_work_link()}
            </>
          }
          open={source && (!!source.subjectId || !!source.tags?.length) ? true : undefined}
        >
          <div className="grid min-w-0 gap-4 pt-2">
            <label className={field}>
              {m.library_resource_tags()}
              <Textarea name="tags" rows={2} defaultValue={initial?.tags?.join('\n')} />
            </label>
            <CatalogueField label={m.publication_work_link()} name="subjectId" current={initial?.subjectId} />
          </div>
        </DisclosureSection>
        <div className="space-y-1">
          <h3 className="font-semibold">{m.library_resource_targets()}</h3>
          <p className={muted}>{m.library_resource_target_hint()}</p>
        </div>
        {targets.map((target, index) => (
          <TargetFields
            key={target.id}
            access={access}
            scope={scope}
            target={target}
            locked={!!resource?.targets.some((row) => row.id === target.id)}
            update={(next) => changeTargets(targets.with(index, next))}
            remove={() => changeTargets(targets.filter((row) => row.id !== target.id))}
          />
        ))}
        {targets.length < 64 && (
          <div className="flex min-w-0 flex-wrap items-end gap-2">
            <ChoiceField
              aria-label={m.library_resource_target_kind()}
              className="min-w-0 flex-1 basis-40"
              value={targetKind}
              disabled={locked || confirm}
              items={targetKinds
                .filter((value) => value !== 'repository')
                .map((value) => ({ value, label: kindNames[value]() }))}
              onValueChange={chooseKind}
            />
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => {
                const target = { id: newLibraryId(), name: '', kind: targetKind };
                focus.current = target.id;
                changeTargets([...targets, target]);
              }}
            >
              {m.library_resource_add_target()}
            </Button>
          </div>
        )}
      </fieldset>
      {failure && (
        <div role="alert" className="text-sm">
          <p className="text-destructive">{failure}</p>
          {resource && (
            <a
              href={resourceHref({ scope, ref: { scope, resourceId: resource.id } })}
              className={link + ' underline'}
              target="_blank"
              rel="noopener noreferrer"
            >
              {m.library_resource_view_latest()}
            </a>
          )}
        </div>
      )}
      {busy ? (
        <p role="status">{m.library_copy_editor_pending()}</p>
      ) : retry ? (
        <div className="grid justify-items-start gap-2">
          <p role="alert" className="text-sm">
            {m.library_copy_editor_uncertain()}
          </p>
          <Button className="ui-control" type="button" onClick={() => save(retry)}>
            {retry.draft ? m.library_copy_editor_retry_save() : m.library_copy_editor_retry_delete()}
          </Button>
        </div>
      ) : confirm && resource ? (
        <div className="space-y-3 border-t pt-4">
          <p>{m.library_resource_delete({ name: resource.name })}</p>
          <ResourceIdentifier full value={resource.id} />
          {resource.kind === 'repository' && (
            <div>
              <p className={muted}>{m.library_resource_delete_repository()}</p>
              <UsedBy access={access} repository={{ scope, resourceId: resource.id }} />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button className="ui-control" type="button" variant="destructive" onClick={() => send(true)}>
              {m.library_copy_delete()}
            </Button>
            <Button className="ui-control" type="button" variant="outline" onClick={() => deleting(false)}>
              {m.library_copy_cancel()}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button className="ui-control" type="submit">
            {source ? m.library_resource_copy_to_team() : m.library_copy_save()}
          </Button>
          <Button className="ui-control" type="button" variant="outline" onClick={cancel}>
            {m.library_copy_cancel()}
          </Button>
          {resource && (
            <Button
              className="ui-control ms-auto text-destructive"
              type="button"
              variant="ghost"
              onClick={() => {
                fail(undefined);
                deleting(true);
              }}
            >
              {m.library_copy_delete()}
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
