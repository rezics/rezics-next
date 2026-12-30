import { DisclosureSection } from '@rezics/ui/native-disclosure';
import { useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import type { LibraryScope, LibraryTarget } from '@rezics/library-contract';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { Browse } from './browse';
import { field, kindNames, muted, Notice, useRead } from './common';
import type { Access } from './operations';

export type DraftTarget = LibraryTarget & { chooseAgain?: boolean; repositoryName?: string };

function ExistingRepository({ access, scope, id }: { access: Access; scope: LibraryScope; id: string }) {
  const { result, status, retry } = useRead(access, { op: 'get', scope, id });
  return result ? (
    result.value?.kind === 'repository' ? (
      <bdi>{result.value.name}</bdi>
    ) : (
      <p role="alert">{m.library_resource_missing_repository()}</p>
    )
  ) : (
    <Notice status={status} retry={retry} />
  );
}

export function TargetFields({
  target,
  locked,
  access,
  scope,
  update,
  remove,
}: {
  target: DraftTarget;
  locked: boolean;
  access: Access;
  scope: LibraryScope;
  update: (next: DraftTarget) => void;
  remove: () => void;
}) {
  const { name, kind, repositoryId, relativePath, repositoryName, chooseAgain } = target;
  const [selecting, select] = useState(false);
  const label = kindNames[kind]();
  const url = kind === 'repository' || kind === 'link' || kind === 'roblox';
  const component = kind === 'folder' || kind === 'file';
  return (
    <fieldset className="grid min-w-0 gap-3 border-t py-4">
      <legend className="pe-3 text-sm font-semibold">{label}</legend>
      <div className="flex min-w-0 flex-wrap items-end gap-2">
        <label className={field + ' flex-1 basis-48'}>
          {m.library_resource_target_name()}
          <Input
            data-target-name={target.id}
            required
            maxLength={160}
            value={name}
            onChange={(event) => update({ ...target, name: event.target.value })}
          />
        </label>
        {kind !== 'repository' && (
          <Button className="ui-control" type="button" variant="ghost" onClick={remove}>
            {m.library_remove()}
          </Button>
        )}
      </div>
      {url && (
        <label className={field}>
          {m.editor_url()}
          <Input
            type="url"
            dir="ltr"
            maxLength={2048}
            autoComplete="off"
            spellCheck={false}
            placeholder={kind === 'roblox' ? 'https://www.roblox.com/games/123456' : 'https://'}
            value={target.url ?? ''}
            required={kind !== 'repository'}
            onChange={(event) => update({ ...target, url: event.target.value })}
          />
          <span className={muted}>{m.library_resource_url_hint()}</span>
        </label>
      )}
      {component && (
        <>
          {chooseAgain && (
            <p role="status" className={muted}>
              {m.library_resource_reselect()}
            </p>
          )}
          {repositoryId && (
            <div className="grid min-w-0 gap-2">
              {repositoryName ? (
                <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                  <bdi>{repositoryName}</bdi>
                  <ResourceIdentifier value={repositoryId} />
                </div>
              ) : (
                <DisclosureSection
                  label={m.library_resource_repository()}
                  hint={relativePath}
                  className="text-sm"
                  onToggle={(event) => select(event.currentTarget.open)}
                >
                  {selecting && <ExistingRepository access={access} scope={scope} id={repositoryId} />}
                </DisclosureSection>
              )}
            </div>
          )}
          {!locked && (
            <div>
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                aria-expanded={selecting}
                onClick={() => select(!selecting)}
              >
                {m.library_resource_find_repository()}
              </Button>
              {(repositoryId || chooseAgain) && (
                <Button
                  type="button"
                  variant="ghost"
                  className="ui-control"
                  onClick={() => {
                    update({ id: target.id, kind, name });
                    select(false);
                  }}
                >
                  {m.library_resource_detach()}
                </Button>
              )}
              {selecting && (
                <div className="pt-3">
                  <Browse
                    access={access}
                    scope={scope}
                    choose={(repository) => {
                      update({
                        id: target.id,
                        name,
                        kind,
                        repositoryId: repository.id,
                        repositoryName: repository.name,
                        relativePath: relativePath ?? '',
                      });
                      select(false);
                    }}
                  />
                </div>
              )}
            </div>
          )}
          {(repositoryId || chooseAgain) && (
            <label className={field}>
              {m.library_resource_relative_path()}
              <Input
                dir="ltr"
                spellCheck={false}
                autoComplete="off"
                placeholder="apps/web"
                required
                maxLength={512}
                value={relativePath ?? ''}
                onChange={(event) => update({ ...target, relativePath: event.target.value })}
              />
            </label>
          )}
        </>
      )}
    </fieldset>
  );
}
