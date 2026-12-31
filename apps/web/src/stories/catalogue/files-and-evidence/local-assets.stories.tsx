import { sampleImageFile } from '../../../../../../fixtures/storybook/images';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { draftAssetIntake } from '@rezics/distribution/intake';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import foxUrl from './Fox.glb?url';
import { linkedLantern, localLantern } from './local-lantern';
import { incompleteModel, localModels, repeatedModel } from './local-models';
import { CatalogueFileCreateSession } from '../../../features/catalogue/catalogue-file-create-session';
import { CatalogueCreatePage } from '../../../features/catalogue/create-subject-layout';
import { allowedCreateAuthority } from '../../../features/catalogue/identity-intake';
import { CatalogueFileSources } from '../../../features/catalogue/catalogue-file-sources';
import { catalogueFileProfileFixture, withFileLocations } from '../../../kernel/fake/catalogue-file-profile';
import { AppShell } from '../../../shell/shell';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, PatternStory } from '../../page';
import { chooseSelectOptionByName } from '../../support/select-option';

const meta = {
  title: 'Catalogue/Files and Evidence/Local assets',

  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const InspectModel: Story = {
  name: 'Inspect a fox rig and its three animation clips',
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=model" />,
  parameters: {
    docs: {
      description: {
        story: `Start with Run paused in side view. Compare Walk and Survey, then turn on the skeleton and scrub to inspect the joints.

[Fox](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/Fox)
is an unmodified, self-contained GLB. Model by PixelMannen (2014, [CC0](https://creativecommons.org/publicdomain/zero/1.0/)).
Rig and animation © 2014 tomkranis, glTF conversion © 2017 @AsoboStudio and @scurest
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).`,
      },
    },
  },
  play: async ({ canvasElement, canvas, abortSignal }) => {
    const response = await fetch(foxUrl, { signal: abortSignal });
    if (!response.ok) throw new Error(`Fox.glb returned HTTP ${response.status}`);
    await chooseFiles(canvasElement, new File([await response.blob()], 'Fox.glb', { type: 'model/gltf-binary' }));
    await canvas.findByText(m.asset_model_scene_counts(), {}, { timeout: 15_000 });
    if (canvas.queryByText(m.asset_model_graphics())) return;
    await userEvent.click(canvas.getByRole('button', { name: m.asset_model_side() }));
    await chooseSelectOptionByName(canvas.getByRole('combobox', { name: m.asset_model_clips() }), /Run$/);
    canvas.getByLabelText(m.asset_model_view(), { selector: 'canvas' }).scrollIntoView({ block: 'center' });
  },
};

export const CompareModels: Story = {
  ...InspectModel,
  name: 'Compare a glTF lighthouse and an OBJ sailboat',
  parameters: {
    docs: {
      description: {
        story:
          'Two original local files selected through the ordinary pickers. Orbit either model, switch views or replace the second file. On a phone, use Go to B and Go to A to switch views. Close pane B leaves the lighthouse open.',
      },
    },
  },
  play: ({ canvasElement }) => chooseFiles(canvasElement, ...localModels()),
};

export const RepeatedMesh: Story = {
  ...InspectModel,
  name: 'One GLB mesh, 20 life rings',
  parameters: {
    docs: {
      description: {
        story:
          'A catalogue draft for this GLB records 3,000 triangles. That fits a search limit of 35,000. Pane A measures the default scene with 20 placements, or 60,000 triangles. Pane B opens an independent OBJ sailboat.',
      },
    },
  },
  play: async ({ canvasElement, canvas }) => {
    const rings = repeatedModel();
    const draft = await draftAssetIntake([{ path: rings.name, bytes: new Uint8Array(await rings.arrayBuffer()) }], {
      version: '1.0',
    });
    const version = draft.records.find(({ id }) => id === draft.files[0]?.versionId);
    await expect(version?.item.statements['rezics:triangleCount']?.[0]?.value.content).toEqual({
      amount: '+3000',
      unit: '1',
    });
    await chooseFiles(canvasElement, rings, localModels()[1]);
    const first = within(canvas.getByRole('region', { name: m.asset_tool_model() + ' A' }));
    const second = within(canvas.getByRole('region', { name: m.asset_tool_model() + ' B' }));
    await first.findByText((60_000).toLocaleString(getLocale()), { selector: 'dd' }, { timeout: 15_000 });
    await expect(first.getByText(m.asset_model_scene_counts())).toBeVisible();
    await expect(first.queryByText(m.asset_search_triangles())).toBeNull();
    await second.findByText('48', { selector: 'dd' }, { timeout: 15_000 });
    await expect(second.queryByText(m.asset_model_scene_counts())).toBeNull();
  },
};

export const SecondModelUnavailable: Story = {
  ...InspectModel,
  name: 'Replace an unreadable second model',
  parameters: {
    docs: {
      description: {
        story:
          'The lighthouse stays in A. Replace incomplete.gltf in B using another local model, or close B to keep working on A.',
      },
    },
  },
  play: ({ canvasElement }) => chooseFiles(canvasElement, localModels()[0], incompleteModel()),
};

async function chooseFiles(canvasElement: HTMLElement, firstFile: File, secondFile?: File) {
  const page = within(canvasElement);
  const first = await page.findByLabelText(m.asset_tool_file(), {}, { timeout: 15_000 });
  await userEvent.upload(first, firstFile);
  if (secondFile) await userEvent.upload(await addReference(canvasElement), secondFile);
}

async function addReference(canvasElement: HTMLElement) {
  const page = within(canvasElement);
  await userEvent.click(await page.findByRole('button', { name: m.asset_tool_compare_visual() }));
  const second = within(await page.findByRole('region', { name: m.asset_tool_visual() + ' B' }));
  return second.getByLabelText(m.asset_tool_file());
}

export const CompareImages: Story = {
  render: () => <PageStory visitor="Signed Out" path="/catalogue/tools?tool=image" />,
};

// The two backgrounds have the same red component. Only the lighter one separates from the star in grayscale.
export const Grayscale: Story = {
  ...CompareImages,
  name: 'Compare a red star on two green backgrounds',
  parameters: {
    docs: {
      description: {
        story:
          'Only B keeps the star visible in grayscale. Select the centre of A to read the original red pixel. Compare Red in each pane, then return to RGBA to see both greens.',
      },
    },
  },
  play: async ({ canvasElement, canvas }) => {
    await chooseFiles(canvasElement, await sampleImageFile('star-forest.png'), await sampleImageFile('star-lime.png'));
    for (const side of ['A', 'B']) {
      const pane = within(await canvas.findByRole('region', { name: m.asset_tool_image() + ' ' + side }));
      await pane.findByText('256 × 256 px', {}, { timeout: 15_000 });
      const channel = pane.getByRole('combobox', { name: m.asset_media_channel() });
      await chooseSelectOptionByName(channel, m.asset_media_grayscale());
    }
    const back = canvas.queryByRole('button', { name: m.asset_tool_jump({ pane: 'A' }) });
    if (back) await userEvent.click(back);
    else canvas.getAllByRole('group', { name: m.asset_media_inspect() })[0]!.scrollIntoView({ block: 'center' });
  },
};

export const ClearMargins: Story = {
  ...CompareImages,
  name: 'Check the clear border before ordering stickers',
  parameters: {
    docs: {
      description: {
        story:
          'Two exports of the same sticker. Compare the left margins. Choose the 23 px edge in A, inspect the alpha value and return with Fit. The stray pixel is absent in B.',
      },
    },
  },
  play: async ({ canvasElement, canvas }) => {
    await chooseFiles(
      canvasElement,
      await sampleImageFile('paper-boat.png'),
      await sampleImageFile('paper-boat-revised.png'),
    );
    for (const side of ['A', 'B']) {
      const pane = within(await canvas.findByRole('region', { name: m.asset_tool_image() + ' ' + side }));
      const summary = await pane.findByText(m.asset_media_margins(), {}, { timeout: 15_000 });
      await userEvent.click(summary);
    }
    const left = await canvas.findByRole('button', { name: m.asset_media_margins_left({ count: 23 }) });
    left.scrollIntoView({ block: 'center' });
  },
};

// An original walking parcel. The smaller export is missing the last pose of its fourth direction.
export const WalkingRows: Story = {
  ...CompareImages,
  name: 'Compare a walk with a missing pose in row four',
  play: async ({ canvasElement, canvas }) => {
    await chooseFiles(canvasElement, await sampleImageFile('courier-48.png'), await sampleImageFile('courier-32.png'));
    for (const side of ['A', 'B']) {
      const pane = within(await canvas.findByRole('region', { name: m.asset_tool_image() + ' ' + side }));
      await pane.findByText(side === 'A' ? '144 × 192 px' : '96 × 128 px', {}, { timeout: 15_000 });
      await chooseSelectOptionByName(pane.getByRole('combobox', { name: m.asset_media_view() }), m.asset_media_sheet());
      for (const [name, value] of [
        [m.asset_media_cols(), '3'],
        [m.asset_media_rows(), '4'],
        [m.asset_media_fps(), '4'],
      ] as const) {
        const input = pane.getByRole('spinbutton', { name });
        await userEvent.clear(input);
        await userEvent.type(input, value);
      }
      pane.getByRole('slider').focus();
      await userEvent.keyboard('{End}{ArrowLeft>2/}');
      await userEvent.click(pane.getByRole('checkbox'));
      pane.getByRole('img', { name: m.asset_media_cell() }).scrollIntoView({ block: 'center' });
    }
  },
};

export const LanternReference: Story = {
  ...InspectModel,
  name: 'Compare a lantern pose with its inventory icon',
  parameters: {
    docs: {
      description: {
        story:
          'Scrub Swing to move the handle in A. Compare the silhouette with the transparent PNG in B, or replace it with a screenshot. On a phone use Go to A and Go to B.',
      },
    },
  },
  play: async ({ canvasElement, canvas }) => {
    await chooseFiles(canvasElement, localLantern());
    const time = await canvas.findByRole('slider', { name: m.asset_model_time() }, { timeout: 15_000 });
    time.focus();
    await userEvent.keyboard('{ArrowRight>50/}');
    const pose = canvas.getByText('0.50 / 4.00 s');
    await userEvent.upload(await addReference(canvasElement), await sampleImageFile('signal-lantern.png'));
    const image = within(await canvas.findByRole('region', { name: m.asset_tool_image() + ' B' }));
    await image.findByText('512 × 512 px', {}, { timeout: 15_000 });
    await expect(canvas.getByText('0.50 / 4.00 s')).toBe(pose);
  },
};

export const IllustrationReference: Story = {
  ...CompareImages,
  tags: ['!dev', 'interaction'],
  name: 'Keep an inspected pixel while replacing a linked model',
  play: async ({ canvasElement, canvas }) => {
    const icon = await sampleImageFile('signal-lantern.png');
    await chooseFiles(canvasElement, icon);
    await canvas.findByText('512 × 512 px', {}, { timeout: 15_000 });
    await userEvent.click(canvas.getByRole('button', { name: '1:1' }));
    const view = canvas.getByRole('group', { name: m.asset_media_inspect() });
    view.focus();
    await userEvent.keyboard('{ArrowRight}');
    const pixel = canvas.getByText('(1, 0) RGBA', { exact: false });
    const second = await addReference(canvasElement);
    await userEvent.upload(second, icon);
    const image = within(canvas.getByRole('region', { name: m.asset_tool_image() + ' B' }));
    await image.findByText('512 × 512 px');
    await userEvent.upload(second, linkedLantern());
    const model = within(canvas.getByRole('region', { name: m.asset_tool_model() + ' B' }));
    await expect(await model.findByRole('alert', {}, { timeout: 15_000 })).toHaveTextContent(m.asset_model_external());
    await expect(canvas.getByText('(1, 0) RGBA', { exact: false })).toBe(pixel);
    await userEvent.upload(second, localLantern());
    await model.findByRole('slider', { name: m.asset_model_time() }, { timeout: 15_000 });
    await userEvent.click(canvas.getByRole('button', { name: m.asset_tool_single() }));
    await expect(canvas.queryByRole('slider', { name: m.asset_model_time() })).toBeNull();
    await expect(canvas.getByRole('group', { name: m.asset_media_inspect() })).toBe(view);
    await expect(canvas.getByText('100%')).toBeVisible();
    await expect(canvas.getByText('(1, 0) RGBA', { exact: false })).toBe(pixel);
  },
};

function FileLocations() {
  const locale = getLocale();
  const { subject, release } = useMemo(() => {
    const fixture = catalogueFileProfileFixture('ready', locale);
    return { subject: withFileLocations(fixture.publicRead).subject, release: fixture.release };
  }, [locale]);
  return (
    <PatternStory path={`/subjects/${subject.id}/lantern`} visitor="Signed Out">
      <AppShell>
        <div className="mx-auto max-w-3xl p-4 sm:p-8">
          <CatalogueFileSources subject={subject} definitions={release} locale={locale} />
        </div>
      </AppShell>
    </PatternStory>
  );
}

export const CompareLocalFile: Story = { render: () => <FileLocations /> };

function FileDraft() {
  const locale = getLocale();
  const initial = useMemo(() => {
    const { release, digest } = catalogueFileProfileFixture('ready', locale);
    return { ok: true as const, release, digest };
  }, [locale]);
  return (
    <PatternStory path="/catalogue/file" visitor="Signed In">
      <AppShell>
        <CatalogueCreatePage locale={locale}>
          <CatalogueFileCreateSession
            locale={locale}
            initial={initial}
            transport={{
              eligibility: async () => allowedCreateAuthority,
              submit: async () => ({ ok: false, reason: 'unavailable' }),
              read: async () => ({ state: 'unavailable' }),
            }}
          />
        </CatalogueCreatePage>
      </AppShell>
    </PatternStory>
  );
}

export const FileCreationUnavailable: Story = { render: () => <FileDraft /> };
