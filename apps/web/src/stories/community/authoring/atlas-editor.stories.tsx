import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import type { AtlasDetail } from '@rezics/document/atlas';
import { StudioFrame, StudioEditor } from '../../../atlas/studio';
import { AtlasStatus } from '../../../atlas/gallery-parts';
import { Versions } from '../../../atlas/detail';
import { AtlasSourcePreview } from '../../../atlas/sources';
import { AuthoringDepartureBoundary } from '../../../threads/authoring-departure';
import { PreviewScope } from '../../../threads/subject-boards/preview-scope';
import { m } from '../../../paraglide/messages.js';
import { PatternStory } from '../../page';
import { atlas, drawings } from './lantern-atlas';

function Editor({ mode }: { mode: 'copy' | 'edit' | 'new' | 'conflict' }) {
  const [error, report] = useState<string | null>(null);
  const [saved, save] = useState<AtlasDetail | null>(null);
  const copy = mode === 'copy';
  const origin = mode === 'new' ? null : { ...atlas, editable: true, latest: 4, version: 4 };
  return (
    <PatternStory
      visitor="Signed In"
      path={origin ? '/atlases/' + atlas.id + (copy ? '/copy' : '/edit') + '?revision=3' : '/atlases/new'}
    >
      <AtlasSourcePreview value={mode === 'conflict' ? drawings.slice(1) : drawings}>
        {saved ? (
          <main className="mx-auto max-w-5xl space-y-3 p-6">
            <h1 className="text-xl font-semibold wrap-anywhere">{saved.title}</h1>
            <AtlasStatus atlas={saved} />
            <Versions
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
          </main>
        ) : (
          <StudioFrame id={origin?.id} copy={copy}>
            <AuthoringDepartureBoundary>
              <PreviewScope>
                <StudioEditor
                  reader={atlas.ownerId}
                  initial={{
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
                        if (mode === 'conflict') report(m.atlas_core_conflict());
                        else save({ ...atlas, ...command.draft, revision: 5, latest: 5, version: 5, editable: true });
                      }
                      if (command.action === 'create')
                        save({
                          ...atlas,
                          ...command.draft,
                          id: '0193f000-0000-7000-8000-000000000026',
                          source: command.source ?? null,
                          revision: 1,
                          latest: 1,
                          version: 1,
                          published: null,
                          editable: true,
                          visibility: 'private',
                        });
                      return null;
                    },
                  }}
                />
              </PreviewScope>
            </AuthoringDepartureBoundary>
          </StudioFrame>
        )}
      </AtlasSourcePreview>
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
