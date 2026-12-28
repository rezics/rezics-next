import { mapDefinition } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useMemo, useState } from 'react';
import { PreviewImages } from '../../../editor/preview-images';
import { m } from '../../../paraglide/messages.js';
import { ThreadPostReadingBody } from '../../../threads/post-reading-body';
import { MapWorkshop } from '../../../threads/subject-boards/map-workshop';
import { PreviewScope } from '../../../threads/subject-boards/preview-scope';
import { PatternStory } from '../../page';
import { preparedPostReading } from '../post-reading-fixtures';

import { town, upload } from './lantern-bay';

function MapStory({ mode }: { mode: 'reading' | 'editing' | 'missing' | 'pair' }) {
  const [map, save] = useState(town);
  const [editing, edit] = useState(mode === 'editing');
  const visit = useMemo(() => {
    const prepared = preparedPostReading(1);
    const image = {
      id: upload,
      containerId: prepared.post.threadId,
      digest: '169a5b8948240996c312be618bfb8fa7dcbef267fa056ee07c955d91c6c9bf43',
      width: 1280,
      height: 800,
      variants: [{ format: 'webp' as const, width: 1280, height: 800 }],
      placeholder: null,
      focalPoint: null,
      credit: null,
    };
    const post = {
      ...prepared.post,
      mediaIds: [upload],
      body: {
        ...prepared.post.body,
        doc: {
          type: 'doc',
          content: (mode === 'pair' ? [map, { ...map, title: 'Lantern Bay · Morning service' }] : [map]).map(
            (payload, i) => ({
              type: 'extensionBlock',
              attrs: {
                id: i ? 'morning' : 'lantern-bay',
                definition: mapDefinition,
                version: '1',
                payload,
                fallback: payload.title,
              },
            }),
          ),
        },
      },
    };
    const documentMedia = {
      kind: 'ready' as const,
      images: [image],
      documents: [
        {
          pageIndex: 0,
          threadId: post.threadId,
          postId: post.id,
          revisionId: post.revisionId,
          sha256: post.sha256,
          mediaIds: post.mediaIds,
        },
      ],
    };
    return { post, image, documentMedia };
  }, [map, mode]);
  return (
    <PatternStory visitor="Signed Out" path="/en/threads/lantern-bay">
      <main className="mx-auto w-full max-w-4xl space-y-3 px-3 py-6">
        <h1 className="text-xl font-semibold">Where did Mira change trains?</h1>
        <PreviewScope>
          {mode === 'editing' ? (
            <Button type="button" onClick={() => edit(true)}>
              {m.board_preview_edit({ name: m.subject_map_title() })}
            </Button>
          ) : null}
          {editing ? (
            <PreviewImages.Provider value={(id) => (id === upload ? visit.image : null)}>
              <MapWorkshop
                initial={map}
                upload={undefined}
                cancel={() => edit(false)}
                save={(next) => {
                  save(next);
                  edit(false);
                  return true;
                }}
              />
            </PreviewImages.Provider>
          ) : null}
          <ThreadPostReadingBody
            post={visit.post}
            documentMedia={mode === 'missing' ? undefined : visit.documentMedia}
            mentions={{}}
          />
        </PreviewScope>
      </main>
    </PatternStory>
  );
}

const meta = {
  title: 'Community/Authoring/Interactive map',
  id: 'pages-community-interactive-map',
  component: MapStory,
  parameters: { layout: 'fullscreen' },
  args: { mode: 'reading' },
} satisfies Meta<typeof MapStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const LanternBay: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pin = await waitFor(
      () => within(canvas.getByRole('region', { name: town.title })).getByRole('button', { name: 'Old Town' }),
      { timeout: 6500 },
    );
    const drawing = within(canvas.getByRole('region', { name: town.title }));
    const index = within(canvas.getByRole('group', { name: m.subject_map_markers() }));
    await expect(index.queryByText('Mira’s reunion')).toBeNull();
    await userEvent.click(pin);
    await expect(index.getByRole('button', { name: /Old Town/ })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(canvas.getByRole('checkbox', { name: m.subject_map_visited() }));
    await userEvent.click(canvas.getByRole('checkbox', { name: m.subject_map_hide_visited() }));
    await expect(drawing.queryByRole('button', { name: 'Old Town' })).toBeNull();
    async function chooseLayer(name: string | RegExp) {
      const trigger = () => canvas.getByRole('button', { name: (text) => text.startsWith(m.subject_map_layers()) });
      await userEvent.click(trigger());
      const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', {
        name: m.subject_map_layers(),
      });
      await userEvent.click(within(dialog).getByRole('button', { name }));
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(trigger()).toHaveFocus());
    }
    await chooseLayer(/Final chapter/);
    await userEvent.click(index.getByRole('button', { name: /Mira’s reunion/ }));
    await expect(drawing.getByRole('button', { name: 'Mira’s reunion' })).toHaveAttribute('aria-pressed', 'true');
    await chooseLayer(m.board_discussion_reset());
    await expect(index.queryByText('Mira’s reunion')).toBeNull();
  },
};
export const EditDrawing: Story = { args: { mode: 'editing' } };
export const MissingImage: Story = {
  args: { mode: 'missing' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('checkbox', { name: m.subject_map_hide_visited() });
    await userEvent.click(await canvas.findByRole('button', { name: /West Hill/ }));
    await expect(canvas.getByText('Mira boards the last eastbound train at 23:40.')).toBeVisible();
    await expect(canvas.queryByRole('img', { name: town.title })).toBeNull();
  },
};
export const TwoDepartures: Story = { args: { mode: 'pair' } };
