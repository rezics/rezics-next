import {
  isLibraryRelativePath,
  isLibraryTarget,
  isLibraryUrl,
  type LibraryDesktopApi,
  type LibraryScope,
  type LibraryTarget,
} from '@rezics/library-contract';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { DialogFooter } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowLeft, GitBranch } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Failure, Pending, useCatalogueRead } from '../actions';
import { Identifier } from '../identifier';
import { PageList, SearchField, Source, targetNames, typeOptions, useSearch } from './shared';

type Context = { api: LibraryDesktopApi; scope: LibraryScope };

function RepositoryPicker({ api, scope, choose, back }: Context & { choose: (id: string) => void; back: () => void }) {
  const { query, text, setText } = useSearch();
  const read = useCallback(
    (cursor?: string) => api.find({ scope, kind: 'repository', query, limit: 8, ...(cursor && { cursor }) }),
    [api, query, scope],
  );
  return (
    <div className="resource-body stack">
      <Button variant="ghost" className="self-start" size="sm" onClick={back}>
        <ArrowLeft /> Back to target
      </Button>
      <Source scope={scope} />
      <SearchField label="Search repositories" value={text} onChange={setText} />
      <PageList
        read={read}
        name="repositories"
        empty={
          <p>
            {query
              ? 'No matching repositories.'
              : 'Create a repository in this library first. You can also link a folder or file directly.'}
          </p>
        }
      >
        {(repositories) =>
          repositories.map((item) => (
            <div className="resource-option" key={item.id}>
              <div>
                <strong>
                  <bdi>{item.name}</bdi>
                </strong>
                <p className="muted">{item.targets.find((target) => target.kind === 'repository')?.url}</p>
                <Identifier value={item.id} peers={repositories.map((entry) => entry.id)} />
              </div>
              <Button size="sm" variant="outline" aria-label={'Choose ' + item.name} onClick={() => choose(item.id)}>
                Choose
              </Button>
            </div>
          ))
        }
      </PageList>
    </div>
  );
}

export function RepositoryName({
  api,
  scope,
  id,
  verify,
}: Context & { id: string; verify?: (id: string | undefined) => void }) {
  const { data, pending, error, reload } = useCatalogueRead(useCallback(() => api.get(scope, id), [api, scope, id]));
  useEffect(() => {
    verify?.(!pending && !error && data?.kind === 'repository' ? id : undefined);
  }, [pending, error, data, id, verify]);
  if (pending) return <Pending>Checking repository…</Pending>;
  if (error) return <Failure error={error} retry={reload} />;
  return (
    <span className="resource-source">
      <GitBranch aria-hidden="true" />
      {data?.kind === 'repository' ? <bdi>{data.name}</bdi> : 'Repository unavailable'}
      <Identifier label="Repository" value={id} />
    </span>
  );
}

export function TargetEditor({
  api,
  scope,
  initial,
  fixed,
  onDone,
  cancel,
}: Context & {
  initial: LibraryTarget;
  fixed: boolean;
  onDone: (target: LibraryTarget) => void;
  cancel: () => void;
}) {
  const [kind, setKind] = useState(initial.kind);
  const [name, setName] = useState(initial.name);
  const [url, setUrl] = useState(initial.url ?? '');
  const [repositoryId, setRepositoryId] = useState(initial.repositoryId);
  const [verified, setVerified] = useState<string>();
  const [path, setPath] = useState(initial.relativePath ?? '');
  const [choosing, setChoosing] = useState(false);
  const [problem, setProblem] = useState('');
  const component = kind === 'file' || kind === 'folder';
  const web = kind === 'link' || kind === 'roblox' || kind === 'repository';
  const requiredUrl = kind === 'link' || kind === 'roblox';
  const linked = component && !!repositoryId;
  const needsRepository = component && !repositoryId && !!path;
  const target: LibraryTarget = {
    id: initial.id,
    kind,
    name: name.trim(),
    ...(web && url.trim() && { url: url.trim() }),
    ...(component && repositoryId && { repositoryId, relativePath: path.trim() }),
  };
  if (choosing)
    return (
      <RepositoryPicker
        api={api}
        scope={scope}
        choose={(id) => {
          setRepositoryId(id);
          setChoosing(false);
        }}
        back={() => setChoosing(false)}
      />
    );
  function submit() {
    if (needsRepository) return setProblem('Choose a repository here or detach this component.');
    if (linked && verified !== repositoryId) return setProblem('Check the repository before keeping this component.');
    if (!name.trim()) return setProblem('Name this target.');
    if (web && (requiredUrl || url.trim()) && !isLibraryUrl(url.trim(), kind === 'roblox')) {
      return setProblem(
        kind === 'roblox'
          ? 'Use an official https://www.roblox.com/games/123456 page without tracking parameters.'
          : 'Enter an HTTPS address without credentials, query parameters or a fragment.',
      );
    }
    if (linked && !isLibraryRelativePath(path.trim()))
      return setProblem(
        'Enter a path from the repository root, such as apps/web. Use forward slashes and stay inside the repository.',
      );
    if (!isLibraryTarget(target)) return setProblem('Check the target name and destination.');
    onDone(target);
  }
  return (
    <form
      className="resource-form"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="resource-body stack">
        {fixed || kind === 'repository' ? (
          <strong>{targetNames[kind]}</strong>
        ) : (
          <ChoiceField
            label="Target type"
            items={typeOptions(targetNames).filter((option) => option.value !== 'repository')}
            value={kind}
            onValueChange={setKind}
          />
        )}
        <label className="resource-field">
          Target name
          <Input
            autoFocus
            autoComplete="off"
            maxLength={160}
            value={name}
            placeholder={targetNames[kind]}
            onChange={(event) => setName(event.currentTarget.value)}
          />
        </label>
        {web && (
          <label className="resource-field">
            {kind === 'roblox' ? 'Official Roblox URL' : requiredUrl ? 'Page URL' : 'Repository URL (optional)'}
            <Input
              type="url"
              maxLength={2048}
              placeholder={kind === 'roblox' ? 'https://www.roblox.com/games/123456' : 'https://…'}
              value={url}
              onChange={(event) => setUrl(event.currentTarget.value)}
            />
            <span className="muted">
              {kind === 'roblox'
                ? 'Roblox handles joining the game.'
                : 'Use a public HTTPS address without query parameters.'}
            </span>
          </label>
        )}
        {component && (
          <>
            {needsRepository && (
              <p className="resource-warning">
                Choose a repository in this library for <bdi>{path}</bdi> or detach the component.
              </p>
            )}
            {repositoryId && (
              <>
                <RepositoryName api={api} scope={scope} id={repositoryId} verify={setVerified} />
                <label className="resource-field">
                  Path in repository
                  <Input
                    maxLength={512}
                    placeholder={kind === 'folder' ? 'apps/web' : 'apps/web/README.md'}
                    value={path}
                    onChange={(event) => setPath(event.currentTarget.value)}
                  />
                </label>
              </>
            )}
            {!fixed && (
              <div className="actions">
                <Button variant="outline" onClick={() => setChoosing(true)}>
                  <GitBranch />
                  {repositoryId ? 'Change repository' : 'Use a repository'}
                </Button>
                {(repositoryId || needsRepository) && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setRepositoryId(undefined);
                      setPath('');
                      setVerified(undefined);
                    }}
                  >
                    Detach
                  </Button>
                )}
              </div>
            )}
            {fixed && <p className="muted">To change the repository, add a new target.</p>}
          </>
        )}
        {!requiredUrl && (
          <p className="muted">
            {kind === 'world'
              ? 'Choose a Minecraft instance and then its world on each device after saving.'
              : 'Choose a local copy on this device after saving. Its location stays private.'}
          </p>
        )}
        <Failure error={problem} reveal />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={cancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={needsRepository || (linked && verified !== repositoryId)}>
          Keep target
        </Button>
      </DialogFooter>
    </form>
  );
}
