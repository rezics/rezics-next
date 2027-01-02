import { writingControlsCopy } from '../../../studio/writing-controls-copy';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { choiceCopy } from '../../../studio/narrata-choice-copy';
import { authorCopy } from '../../../studio/narrata-author-copy';
import { reportCopy } from '../../../studio/narrata-report-copy';
import { trialCopy } from '../../../studio/narrata-trial-copy';
import { trialMenuCopy } from '../../../studio/narrata-trial-menu';
import { workbenchCopy } from '../../../studio/workbench-copy';
import { sourceHash } from '../../../studio/narrata-source-address';
import { PageStory } from '../../page';
import { bookPath, manuscriptPreview, placedChapterPath, prepareManuscript } from './studio-manuscript-fixture';

const ready = { timeout: 20_000 };
const meta = {
  title: 'Studio/Gamebooks/Play a draft',
  id: 'connected-studio-narrata-trial',
  parameters: { layout: 'fullscreen' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findAllByRole('button', { name: choiceCopy[getLocale()].edit }, ready);
  },
} satisfies Meta;
export default meta;

const prepareTrial = prepareManuscript('trial');
const review = prepareManuscript('trial-review');

export const Draft: StoryObj<typeof meta> = {
  name: 'The signal desk, quay and rail junction',
  render: () => <PageStory {...manuscriptPreview} path={placedChapterPath} prepareFixture={prepareTrial} />,
};

async function trialActions(canvasElement: HTMLElement, name: string) {
  const page = within(canvasElement.ownerDocument.body);
  const controls = writingControlsCopy(getLocale());
  const phone = await waitFor(
    () => page.queryByRole('button', { name: controls.menu }) ?? page.getByRole('button', { name: controls.review }),
    ready,
  );
  await userEvent.click(phone);
  if (phone.getAttribute('aria-label') === controls.menu) {
    await userEvent.click(await page.findByRole('button', { name: controls.review }, ready));
    await userEvent.click(await page.findByRole('button', { name }, ready));
  } else {
    await userEvent.hover(await page.findByRole('menuitem', { name }, ready));
  }
}

async function openTrial(canvasElement: HTMLElement) {
  const page = within(canvasElement.ownerDocument.body);
  const copy = trialCopy(getLocale());
  await trialActions(canvasElement, copy.menu);
  await userEvent.click(await page.findByText(copy.play, {}, ready));
  const trial = within(await page.findByRole('dialog', { name: copy.trial }, ready));
  const choose = async (name: string) => {
    const button = await trial.findByRole('button', { name }, ready);
    await waitFor(() => expect(button).toBeEnabled(), ready);
    await userEvent.click(button);
  };
  return { trial, choose, copy };
}

export const ReportReview: StoryObj<typeof meta> = {
  name: 'Review an observation before requesting a playtest file',
  play: async ({ canvasElement }) => {
    const { trial, choose } = await openTrial(canvasElement);
    await choose('Keep it at the desk');
    await choose('Take the unlit stairs');
    await trial.findByRole('button', { name: 'Wait for another whistle' }, ready);
    await choose(reportCopy(getLocale()).save);
    const note = await trial.findByRole('textbox', {}, ready);
    await userEvent.type(note, 'The switch is locked on arrival. How many whistles should I wait for?');
  },
  render: () => <PageStory {...manuscriptPreview} path={placedChapterPath} prepareFixture={prepareTrial} />,
};

export const ComparePaths: StoryObj<typeof meta> = {
  name: 'Compare the stairs with a detour to the quay',
  play: async ({ canvasElement }) => {
    const { trial, choose, copy } = await openTrial(canvasElement);
    await choose('Lend him the lamp');
    await choose('Walk to the quay');
    await choose(copy.tryAnother + ' · ' + copy.step + ' 2');
    await choose(copy.tryAnother + ' · ' + copy.step + ' 1');
    await choose('Keep it at the desk');
    await choose('Take the unlit stairs');
    await trial.findByRole('button', { name: 'Wait for another whistle' }, ready);
    await userEvent.click(await trial.findByText(copy.compare, {}, ready));
  },
  render: () => <PageStory {...manuscriptPreview} path={placedChapterPath} prepareFixture={prepareTrial} />,
};

const opening = prepareManuscript('trial-opening');
export const DelayedOpening: StoryObj<typeof meta> = {
  name: 'Retry the published opening at the rail junction',
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const locale = getLocale();
    const copy = trialMenuCopy(locale);
    await trialActions(canvasElement, copy.menu);
    await userEvent.click(await page.findByText(copy.play, {}, ready));
    const retry = await page.findByRole('button', { name: m.studio_workspace_retry({}, { locale }) }, ready);
    await userEvent.click(retry);
    await page.findByRole('button', { name: 'Wait for another whistle' }, ready);
  },
  render: () => <PageStory {...manuscriptPreview} path={placedChapterPath} prepareFixture={opening} />,
};

export const TranslationJump: StoryObj<typeof meta> = {
  name: 'Open the French stairs rule from a source link',
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const editor = await page.findByRole('dialog', { name: choiceCopy[getLocale()].edit }, ready);
    const number = await within(editor).findByDisplayValue('2', {}, ready);
    await waitFor(() => expect(number).toHaveFocus(), ready);
  },
  render: () => (
    <PageStory
      path={
        placedChapterPath +
        sourceHash({
          occurrenceId: new URLSearchParams(placedChapterPath.split('?')[1]).get('chapter')!,
          choicePointId: 'choice-point:' + '2'.padStart(32, '0'),
          optionId: 'option:' + '4'.padStart(32, '0'),
          language: 'fr',
          field: 'rules',
          ruleGroup: 'enabledIf',
          ruleRow: 1,
          rulePart: 'value',
        })
      }
      {...manuscriptPreview}
      prepareFixture={review}
    />
  ),
};

export const VariantJump: StoryObj<typeof meta> = {
  name: 'Open the first condition on a French alternative',
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const editor = await page.findByRole('dialog', { name: authorCopy[getLocale()].edit }, ready);
    const value = await within(editor).findByRole('combobox', { name: choiceCopy[getLocale()].op }, ready);
    await waitFor(() => expect(value).toHaveFocus(), ready);
  },
  render: () => (
    <PageStory
      path={
        placedChapterPath +
        sourceHash({
          occurrenceId: new URLSearchParams(placedChapterPath.split('?')[1]).get('chapter')!,
          variantId: 'variant:' + '1'.padStart(32, '0'),
          alternativeId: 'alternative:' + '1'.padStart(32, '0'),
          language: 'fr',
          field: 'rules',
          ruleGroup: 'when',
          ruleRow: 0,
          rulePart: 'value',
        })
      }
      {...manuscriptPreview}
      prepareFixture={review}
    />
  ),
};

export const PublicationIssues: StoryObj<typeof meta> = {
  name: 'An omitted destination and an inconsistent translation',
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('button', { name: workbenchCopy[getLocale()].publication }, ready);
  },
  render: () => <PageStory {...manuscriptPreview} path={bookPath} prepareFixture={review} />,
};

const problems = prepareManuscript('trial-problems');
export const Warnings: StoryObj<typeof meta> = {
  name: 'An interrupted read, blocked return, missing chapter and loop',
  render: () => <PageStory {...manuscriptPreview} path={placedChapterPath} prepareFixture={problems} />,
};

const audit = prepareManuscript('trial-audit');
export const Preflight: StoryObj<typeof meta> = {
  name: 'Check a second outline page and a disconnected pair of lamps',
  render: () => <PageStory {...manuscriptPreview} path={placedChapterPath} prepareFixture={audit} />,
};
