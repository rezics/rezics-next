import {
  isLibraryDraft,
  newLibraryId,
  prepareLibraryCopy,
  type LibraryDesktopApi,
  type LibraryDraft,
  type LibraryRef,
  type LibraryResource,
  type LibraryResourceKind,
  type LibraryScope,
  type LibraryTarget,
  type LibraryWrite,
} from '@rezics/library-contract';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { DialogFooter } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Failure, useAction } from '../actions';
import { Identifier } from '../identifier';
import {
  Destination,
  type TeamChoice,
  ResourceDialog,
  Source,
  resourceNames,
  scopeName,
  targetNames,
  typeOptions,
  useCurrentVisit,
} from './shared';
import { TargetEditor } from './targets';

export type EditRequest = { scope: LibraryScope } & (
  | { mode: 'create'; kind: LibraryResourceKind; locationKind?: 'folder' | 'file' }
  | { mode: 'edit' | 'copy' | 'delete'; resource: LibraryResource; targetId?: string }
);

function newTarget(kind: LibraryTarget['kind']): LibraryTarget {
  return { id: newLibraryId(), kind, name: targetNames[kind] };
}

export function ResourceEditor({
  api,
  connected,
  request,
  close,
  saved,
}: {
  api: LibraryDesktopApi;
  connected: boolean;
  request: EditRequest;
  close: () => void;
  saved: (destination: LibraryRef | null, team?: TeamChoice) => void;
}) {
  const { mode } = request;
  const original = 'resource' in request ? request.resource : undefined;
  const [scope, setScope] = useState<LibraryScope | undefined>(mode === 'copy' ? undefined : request.scope);
  const [team, setTeam] = useState<TeamChoice>();
  const [kind, setKind] = useState<LibraryResourceKind>(
    request.mode === 'create' ? request.kind : request.resource.kind,
  );
  const [name, setName] = useState(original?.name ?? '');
  const [description, setDescription] = useState(original?.description ?? '');
  const [tags, setTags] = useState(original?.tags?.join('\n') ?? '');
  const [subject, setSubject] = useState(original?.subjectId ?? '');
  const [targets, setTargets] = useState<LibraryTarget[]>(() => {
    if (request.mode !== 'create') return request.resource.targets;
    if (request.kind === 'repository') return [newTarget('repository')];
    return request.locationKind ? [newTarget(request.locationKind)] : [];
  });
  const [editing, setEditing] = useState<LibraryTarget>();
  const unconfirmed = targets
    .filter((target) => target.relativePath && !target.repositoryId)
    .map((target) => target.id);
  const [copy, setCopy] = useState<{ id: string; ids: Map<string, string> }>();
  const [createdId] = useState(newLibraryId);
  const last = useRef<LibraryWrite | null>(null);
  const action = useAction();
  const visit = useCurrentVisit();
  const title = {
    create: 'New resource',
    edit: 'Edit resource',
    copy: 'Copy to another library',
    delete: 'Delete resource',
  }[mode];
  const deleting = mode === 'delete';
  const editingExisting = mode === 'edit' || deleting;
  const from = mode === 'copy' ? request.scope : undefined;
  function choose(next: LibraryScope, choice?: TeamChoice) {
    setTeam(choice);
    setScope(next);
    if (from && original) {
      const nextCopy = prepareLibraryCopy({ id: original.id, targets }, from, next);
      // Keep editor keys stable across destination changes. Use only the final destination's IDs on save.
      const ids = new Map<string, string>();
      setTargets(
        nextCopy.targets.map((target, index) => {
          const key = targets[index]!.id;
          ids.set(key, target.id);
          return { ...target, id: key };
        }),
      );
      setCopy({ id: nextCopy.id, ids });
    } else {
      setTargets(targets.map(({ repositoryId: _repository, ...target }) => target));
    }
  }
  function changeKind(next: LibraryResourceKind) {
    setKind(next);
    if (next === 'repository') setTargets([...targets, newTarget('repository')]);
    else if (kind === 'repository') setTargets(targets.filter((target) => target.kind !== 'repository'));
  }
  if (!scope)
    return (
      <ResourceDialog
        title={title}
        close={close}
        description={
          original ? (
            <>
              Copy <bdi>{original.name}</bdi> from{' '}
              {request.scope === 'local' ? 'this device' : scopeName(request.scope)}. Files and device links stay here.
            </>
          ) : (
            'Choose where to save this resource.'
          )
        }
      >
        <div className="resource-body">
          <Destination api={api} from={from} connected={connected} onChoose={choose} />
        </div>
      </ResourceDialog>
    );
  if (editing)
    return (
      <ResourceDialog
        title={targets.includes(editing) ? 'Edit target' : 'Add a target'}
        description={
          <>
            <bdi>{name || resourceNames[kind]}</bdi>
            <br />
            <Source scope={scope} choice={team} />
          </>
        }
        close={() => setEditing(undefined)}
      >
        <TargetEditor
          api={api}
          scope={scope}
          initial={editing}
          cancel={() => setEditing(undefined)}
          fixed={mode === 'edit' && !!original?.targets.some((target) => target.id === editing.id)}
          onDone={(item) => {
            setTargets(
              targets.includes(editing)
                ? targets.map((target) => (target.id === item.id ? item : target))
                : [...targets, item],
            );
            setEditing(undefined);
          }}
        />
      </ResourceDialog>
    );

  async function persist(destination: LibraryScope) {
    const labels = tags
      .split('\n')
      .map((label) => label.trim())
      .filter(Boolean);
    const draft: LibraryDraft = {
      kind,
      name: name.trim(),
      targets: copy ? targets.map((target) => ({ ...target, id: copy.ids.get(target.id) ?? target.id })) : targets,
      ...(description && { description }),
      ...(subject.trim() && { subjectId: subject.trim() }),
      ...(labels.length && { tags: labels }),
    };
    if (!deleting) {
      if (!draft.name) throw new Error('Enter a resource name.');
      if (unconfirmed.length)
        throw new Error(
          'Review each component in the destination library. Choose an existing repository or detach it.',
        );
      if (labels.length > 32 || labels.some((label) => label.length > 64) || new Set(labels).size !== labels.length)
        throw new Error('Use up to 32 distinct tags, each at most 64 characters.');
      if (!isLibraryDraft(draft))
        throw new Error(
          draft.subjectId
            ? 'Check the Catalogue Subject ID and target details.'
            : 'Check the name, tags and target details.',
        );
    }
    const change = {
      id: copy?.id ?? original?.id ?? createdId,
      scope: destination,
      expectedRevision: editingExisting && original ? original.revision : 0,
      draft: deleting ? null : draft,
    };
    if (mode === 'copy' && original) {
      const current = await api.get(request.scope, original.id);
      if (!visit.current) return;
      if (current?.revision !== original.revision)
        throw new Error('The source changed or became unavailable. Reopen it before copying.');
    }
    // Keep the same command ID when retrying after a lost response.
    if (
      !last.current ||
      JSON.stringify({ ...change, commandId: last.current.commandId }) !== JSON.stringify(last.current)
    ) {
      last.current = { ...change, commandId: newLibraryId() };
    }
    const receipt = await api.save(last.current);
    if (!visit.current) return;
    const retained = request.mode === 'edit' && targets.find((target) => target.id === request.targetId);
    saved(
      deleting ? null : { scope: destination, resourceId: receipt.id, ...(retained && { targetId: retained.id }) },
      team,
    );
  }

  const explanation = deleting ? (
    <>
      Delete <bdi>{name}</bdi> from{' '}
      {scope === 'local'
        ? 'this device'
        : scope === 'personal'
          ? 'your personal library'
          : 'the team library for everyone with access'}
      ? This cannot be undone. Local files and installations stay in place.
    </>
  ) : mode === 'copy' ? (
    scope.startsWith('organization:') ? (
      'Review what team members will see. Files, installations and device links stay private.'
    ) : (
      'Review the details and targets to copy. Files, installations and device links stay on this computer.'
    )
  ) : scope === 'local' ? (
    'Private to this device. You can copy the definition to an account later.'
  ) : scope === 'personal' ? (
    'Private to your account. Device links stay on this computer.'
  ) : (
    'Shared with the team. Leave local paths and private details out of the definition.'
  );
  const label = deleting
    ? 'Delete resource'
    : mode === 'copy'
      ? 'Save copy'
      : mode === 'edit'
        ? 'Save changes'
        : 'Create resource';
  return (
    <ResourceDialog close={close} title={title} description={explanation} busy={action.pending}>
      <form
        className="resource-form"
        onSubmit={(event) => {
          event.preventDefault();
          void action.run(() => persist(scope));
        }}
      >
        <div className="resource-body stack">
          <div className="actions">
            <Source scope={scope} choice={team} />
            {editingExisting && original && (
              <span className="muted">
                Resource ID <Identifier label="Resource" value={original.id} />
              </span>
            )}
            {!editingExisting && (
              <Button variant="ghost" size="sm" disabled={action.pending} onClick={() => setScope(undefined)}>
                Change destination
              </Button>
            )}
          </div>
          {!deleting && (
            <fieldset className="stack" disabled={action.pending}>
              <div className="resource-fields">
                <label className="resource-field">
                  Name
                  <Input
                    autoFocus
                    value={name}
                    autoComplete="off"
                    maxLength={160}
                    placeholder="Resource name"
                    onChange={(event) => setName(event.currentTarget.value)}
                  />
                </label>
                {original ? (
                  <div className="resource-field">
                    Type<strong>{resourceNames[kind]}</strong>
                  </div>
                ) : (
                  <ChoiceField
                    label="Type"
                    items={typeOptions(resourceNames).map((item) => ({
                      ...item,
                      disabled: kind !== 'repository' && item.value === 'repository' && targets.length === 64,
                    }))}
                    value={kind}
                    onValueChange={changeKind}
                    disabled={action.pending}
                  />
                )}
              </div>
              <label className="resource-field">
                Description
                <Textarea
                  maxLength={2048}
                  value={description}
                  onChange={(event) => setDescription(event.currentTarget.value)}
                />
              </label>
              <section>
                <div className="section-heading">
                  <h3>Targets</h3>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={targets.length >= 64}
                    onClick={() =>
                      setEditing({
                        ...newTarget(kind === 'game' ? 'game' : kind === 'software' ? 'tool' : 'folder'),
                        name: '',
                      })
                    }
                  >
                    <Plus /> Add target
                  </Button>
                </div>
                {!targets.length && <p className="muted">Add a folder, file, instance, world, tool or page to open.</p>}
                {targets.map((item) => (
                  <div className="resource-option" key={item.id}>
                    <div>
                      <strong>
                        <bdi>{item.name}</bdi>
                      </strong>
                      <p className="muted">
                        {[targetNames[item.kind], item.relativePath ?? item.url].filter(Boolean).join(' · ')}
                      </p>
                      {unconfirmed.includes(item.id) && (
                        <p className="resource-warning">Review the destination repository or detach this component.</p>
                      )}
                    </div>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={'Edit ' + item.name}
                      onClick={() => setEditing(item)}
                    >
                      <Pencil />
                    </Button>
                    {item.kind !== 'repository' && (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={'Remove ' + item.name}
                        onClick={() => {
                          setTargets(targets.filter((target) => target.id !== item.id));
                        }}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                ))}
                {mode === 'edit' &&
                  original?.targets.some((old) => !targets.some((target) => target.id === old.id)) && (
                    <p className="resource-warning">Saving retires the removed targets and their references.</p>
                  )}
              </section>
              <label className="resource-field">
                Tags (one per line)
                <Textarea value={tags} onChange={(event) => setTags(event.currentTarget.value)} />
              </label>
              <label className="resource-field">
                Catalogue Subject ID (optional)
                <Input
                  value={subject}
                  placeholder="Subject UUID"
                  autoComplete="off"
                  onChange={(event) => setSubject(event.currentTarget.value)}
                />
              </label>
            </fieldset>
          )}
          <Failure error={action.error} reveal />
          {action.error && original && (
            <p className="muted">Cancel to reload the latest version, or retry the same change.</p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={action.pending} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant={deleting ? 'destructive' : 'default'} disabled={action.pending}>
            {action.pending ? 'Saving…' : label}
          </Button>
        </DialogFooter>
      </form>
    </ResourceDialog>
  );
}
