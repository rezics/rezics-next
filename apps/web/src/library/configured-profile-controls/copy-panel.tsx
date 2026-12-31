import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, type CursorPage } from '../../search/visited-pages';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { CopyPlatform, copyPlatformPeers } from '../copy-platform';
import { useId, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { Exposure, type GatedOperation } from '../../kernel/exposure';
import { CopyForm, type CopiesOrigin } from '../copies-page';
import { readCopyDetail, readCopySubject } from '../copies-actions';
import type { CopyItem, CopyRemoved } from '../copies-read';
import type { CopyProfile } from '../copies-profiles';
import { Button } from '@rezics/ui/shadcn/button';
import { csrfHeaders } from '../../session/browser-state';

const controlWrap = 'ui-control';
const compactWrap = 'ui-control-sm';

export type ConfiguredCopyOrigin = CopiesOrigin;

export function configuredCopyOrigin(options: {
  isCurrent: (operation?: GatedOperation) => boolean;
  headers?: (operation?: GatedOperation) => HeadersInit | null;
  profile: CopyProfile;
  subjectId: string;
  subjectLabel: string;
  subjectType: string;
}): ConfiguredCopyOrigin {
  return {
    isCurrent: options.isCurrent,
    headers: (operation) => (options.headers ? options.headers(operation) : csrfHeaders()),
    readDetail: (id) => readCopyDetail({ data: { id } }),
    readSubject: async (id) =>
      id === options.subjectId
        ? {
            state: 'ready',
            subject: {
              id: options.subjectId,
              type: options.subjectType,
              types: [options.subjectType],
              label: options.subjectLabel,
              cover: null,
            },
            profile: options.profile,
          }
        : readCopySubject({ data: id }),
  };
}

export function ConfiguredCopyPanel({
  subjectId,
  subjectType,
  subjectLabel,
  profile,
  items,
  next,
  addKey,
  originating,
  pages,
  reading,
  onPage,
  onCreated,
  onSaved,
  onRemoved,
}: {
  subjectId: string;
  subjectType: string;
  subjectLabel: string;
  profile: CopyProfile;
  items: CopyItem[];
  next: string | null;
  addKey: string;
  originating: ConfiguredCopyOrigin;
  pages: CursorPage[];
  reading: boolean;
  onPage: (pages: CursorPage[]) => void;
  onCreated: (copy: CopyItem) => void;
  onSaved: (copy: CopyItem) => void;
  onRemoved: (id: string, result: CopyRemoved, deadline: number) => void;
}): ReactNode {
  const headingId = useId();
  const [editing, setEditing] = useState<CopyItem | null | undefined>(undefined);
  const [editorKey, setEditorKey] = useState(addKey);
  const addKeyRef = useRef(addKey);
  if (addKeyRef.current !== addKey) {
    addKeyRef.current = addKey;
    setEditorKey(addKey);
  }
  const platforms = copyPlatformPeers(items);
  const peers = identityPeers(
    items,
    (copy) => copy.id,
    (copy) => [
      copy.kindLabel ?? copy.kind ?? m.library_other(),
      copy.statusLabel ?? copy.status,
      // Same-name platforms have their own visible discriminator.
      copy.platformId,
    ],
  );
  const writable = profile.kinds.some((kind) => kind.statuses.length);
  const close = () => originating.isCurrent() && setEditing(undefined);
  return (
    <section
      className="min-w-0 space-y-3"
      aria-labelledby={headingId}
      data-library-identity={subjectType}
      data-library-subject={subjectLabel}
    >
      <h3 id={headingId} className="text-base font-medium">
        {m.library_configured_copies_heading()}
      </h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{m.library_configured_copies_empty()}</p>
      ) : (
        <ul className="min-w-0 space-y-2">
          {items.map((copy) => (
            <li key={copy.id} className="flex min-w-0 items-center gap-3">
              <span id={headingId + '-' + copy.id} className="min-w-0 flex-1 text-sm wrap-anywhere">
                {copy.kindLabel ?? copy.kind ?? m.library_other()}
                {' · '}
                {copy.statusLabel ?? copy.status}
                {copy.platformId ? (
                  <>
                    {' · '}
                    {!copy.platformLabel?.trim() && m.library_copy_platform() + ' '}
                    <CopyPlatform
                      platformId={copy.platformId}
                      platformLabel={copy.platformLabel}
                      peers={platforms.get(copy.platformId)}
                    />
                  </>
                ) : null}
                {peers.has(copy.id) && (
                  <>
                    {' '}
                    <ResourceIdentifier
                      value={copy.id}
                      peers={peers.get(copy.id)}
                      label={m.library_copy_compare_id()}
                    />
                  </>
                )}
              </span>
              <Exposure operation="copy.get">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className={compactWrap}
                  aria-describedby={headingId + '-' + copy.id}
                  onClick={() => originating.isCurrent('copy.get') && setEditing(copy)}
                >
                  {m.library_configured_open_copy()}
                </Button>
              </Exposure>
            </li>
          ))}
        </ul>
      )}
      <VisitedPageNavigation
        section={m.library_configured_copies_heading()}
        busy={reading}
        {...cursorPageNavigation(pages, next, (target) => {
          if (originating.isCurrent('copy.list')) onPage(target);
        })}
      />
      {editing === undefined ? (
        writable ? (
          <Exposure operation="copy.create">
            <Button
              type="button"
              variant="outline"
              className={controlWrap}
              onClick={() => originating.isCurrent('copy.create') && setEditing(null)}
            >
              {m.library_configured_add_copy()}
            </Button>
          </Exposure>
        ) : null
      ) : (
        <CopyForm
          key={editing?.id ?? editorKey}
          originating={originating}
          {...(editing ? { copy: editing } : {})}
          profile={profile}
          inline
          subjectId={subjectId}
          addKey={editorKey}
          onClose={close}
          onCreated={(copy) => {
            onCreated(copy);
            close();
          }}
          onSaved={(copy) => {
            onSaved(copy);
            close();
          }}
          onRemoved={(id, result, deadline) => {
            onRemoved(id, result, deadline);
            close();
          }}
          onKey={(key) => setEditorKey(key)}
        />
      )}
    </section>
  );
}
