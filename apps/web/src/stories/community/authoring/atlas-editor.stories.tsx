import { AppShell } from '../../../shell/shell';
import { useEffect, useState } from 'react';
import { author, prepareManuscript } from '../../content/studio/studio-manuscript-fixture';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { AtlasDetail, AtlasReference } from '@rezics/document/atlas';
import { StudioFrame, StudioEditor } from '../../../atlas/studio';
import { atlasHref } from '../../../atlas/address';
import { AtlasBody } from '../../../atlas/detail';
import { AtlasSourcePreview } from '../../../atlas/sources';
import { AuthoringDepartureBoundary } from '../../../threads/authoring-departure';
import { PreviewScope } from '../../../threads/subject-boards/preview-scope';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';
import { atlas as originalAtlas, drawings } from './lantern-atlas';

const atlas = { ...originalAtlas, ownerId: author.accountId };
const prepareBooks = prepareManuscript('trial');

function Editor({ mode }: { mode: 'copy' | 'edit' | 'new' | 'conflict' }) {
  useEffect(prepareBooks, []);
  const [error, report] = useState<string | null>(null);
  const [saved, save] = useState<AtlasDetail | null>(null);
  const [destination, arrive] = useState<AtlasReference>();
  const copy = mode === 'copy';
  const origin = mode === 'new' ? null : { ...atlas, editable: true, latest: 4, version: 4 };
  const view = origin
    ? {
        id: origin.id,
        revision: origin.revision,
        ...(copy ? { sheet: 'old-town', marker: 'hall', at: -5, branch: 'Ferry' } : {}),
      }
    : undefined;
  return (
    <PatternStory
      visitor="Signed In"
      accountId={author.accountId}
      path={view ? atlasHref(view, copy ? 'copy' : 'edit').replace(/^\/[^/]+/, '') : '/atlases/new'}
    >
      <AppShell>
        <AtlasSourcePreview value={mode === 'conflict' ? drawings.slice(1) : drawings}>
          {saved && destination ? (
            <article className="mx-auto grid w-full max-w-6xl gap-3 px-3 py-2 sm:px-6">
              <AtlasBody
                guest={false}
                view={destination}
                atlas={{
                  ...saved,
                  history: [{ revision: saved.revision, title: saved.title, createdAt: saved.updatedAt }],
                }}
                writable
                pending={false}
                before={undefined}
                turn={() => {}}
                refresh={() => {}}
                write={{
                  busy: false,
                  error: null,
                  submit: async (command) => {
                    if (command.action === 'publish')
                      save({
                        ...saved,
                        published: command.visibility === 'private' ? null : command.revision,
                        visibility: command.visibility,
                        version: saved.version + 1,
                      });
                    if (command.action === 'retire' || command.action === 'restore')
                      save({
                        ...saved,
                        retired: command.action === 'retire',
                        published: null,
                        visibility: 'private',
                        version: saved.version + 1,
                      });
                    return null;
                  },
                }}
              />
            </article>
          ) : (
            <StudioFrame view={view} copy={copy}>
              <AuthoringDepartureBoundary>
                <PreviewScope>
                  <StudioEditor
                    onSaved={arrive}
                    reader={atlas.ownerId}
                    initial={{
                      view,
                      atlas: origin,
                      copy,
                      realmId: undefined,
                      source: origin ? undefined : drawings[0]!.source,
                    }}
                    write={{
                      busy: false,
                      error,
                      submit: async (command) => {
                        if (command.action === 'edit') {
                          if (mode === 'conflict') {
                            report(m.atlas_core_conflict());
                            return null;
                          }
                          save({ ...atlas, ...command.draft, revision: 5, latest: 5, version: 5, editable: true });
                          return { id: atlas.id, revision: 5, version: 5 };
                        }
                        if (command.action === 'create') {
                          const id = '0193f000-0000-7000-8000-000000000026';
                          save({
                            ...atlas,
                            ...command.draft,
                            id,
                            source: command.source ?? null,
                            revision: 1,
                            latest: 1,
                            version: 1,
                            published: null,
                            editable: true,
                            visibility: 'private',
                          });
                          return { id, revision: 1, version: 1 };
                        }
                        return null;
                      },
                    }}
                  />
                </PreviewScope>
              </AuthoringDepartureBoundary>
            </StudioFrame>
          )}
        </AtlasSourcePreview>
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Community/Authoring/Atlas editor',
  id: 'pages-community-atlas-editor',
  component: Editor,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Editor>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Edit: Story = { args: { mode: 'edit' } };
export const Copy: Story = { args: { mode: 'copy' } };
export const FromPost: Story = { args: { mode: 'new' } };
export const MissingMapAndConflict: Story = { args: { mode: 'conflict' } };
