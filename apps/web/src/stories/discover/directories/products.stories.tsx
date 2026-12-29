import { env } from 'cloudflare:workers';
import { pickZoneName } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { prepareStoryServerRequests, setStoryRequestContext } from '../../../../.storybook/react-start';
import { prepareCollectionDirectory } from '../../../kernel/fake/a-collection-review';
import {
  knowledgeCreateAccount,
  knowledgeCreateAdmission,
  prepareKnowledgeCreateFixture,
} from '../../../kernel/fake/knowledge-create-entry';
import { prepareNotebookDirectory } from '../../../kernel/fake/knowledge-notebook-directory';
import { selectAnimeShowcase } from '../../../kernel/fake/anime-showcase';
import { setCopiesStoryMode } from '../../../kernel/fake/copies-page-stories';
import { prepareFicShelf } from '../../../kernel/fake/fic';
import { resetLoansStoryMode, setLoansStoryMode } from '../../../kernel/fake/loans';
import { holdZoneDirectoryStoryRead, prepareZoneDirectoryStory } from '../../../kernel/fake/zone-directory';
import { editions } from '../../../kernel/fake/zone-static-editions';
import { planCopy } from '../../../library/reading-plan';
import { m } from '../../../paraglide/messages.js';
import { getLocale, localizeHref } from '../../../paraglide/runtime.js';
import { directoryCopy } from '../../../products/copy';
import { productName, productsPath } from '../../../shell/product-navigation';
import { PageStory, type PageStoryContext } from '../../page';
import { prepareBenchmarks } from '../benchmark-fixture';

function directories() {
  const releaseCollections = prepareCollectionDirectory();
  const releaseZones = prepareZoneDirectoryStory();
  return () => {
    releaseZones();
    releaseCollections();
  };
}

const mainOrigin = 'https://rezics.example';
const entries = [
  { origin: 'https://notes.example', product: 'notes', mode: 'site' },
  { origin: 'https://journal.example', product: 'notes', mode: 'site' },
  { origin: 'https://dialogue.example', product: 'dialogue', mode: 'site' },
  { origin: 'https://archive-for-long-running-research-projects.example', product: 'research', mode: 'site' },
  { origin: 'https://lists.example', product: 'lists', mode: 'site' },
  { origin: 'https://unused.example', product: 'studio', mode: 'redirect' },
  { origin: 'https://unlisted.example', zoneId: editions.book.id, mode: 'site' },
];

function websites() {
  const release = directories();
  const previous = ['SITE_ORIGINS', 'PRODUCT_ENTRIES'].map(
    (key) => [key, Object.getOwnPropertyDescriptor(env, key)] as const,
  );
  const origins = entries.filter(({ mode }) => mode === 'site').map(({ origin }) => origin);
  Object.defineProperties(env, {
    SITE_ORIGINS: { configurable: true, value: [mainOrigin, ...origins].join(',') },
    PRODUCT_ENTRIES: { configurable: true, value: JSON.stringify(entries) },
  });
  return () => {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(env, key, descriptor);
      else Reflect.deleteProperty(env, key);
    }
    release();
  };
}

// The preview runs on loopback. Give its recorded requests the approved Main origin.
function mainRequests({ router }: PageStoryContext) {
  const atMain = (url: string) => setStoryRequestContext({ visitor: 'Signed Out', url: new URL(url, mainOrigin).href });
  const release = router.subscribe('onBeforeLoad', ({ toLocation }) => atMain(toLocation.publicHref));
  atMain(router.state.location.publicHref);
  void router.invalidate();
  return release;
}

function websiteDirectory() {
  return <PageStory visitor="Signed Out" path={productsPath} prepareFixture={websites} onReady={mainRequests} />;
}

function unavailableDirectory() {
  const worker = env as { ZONES_DIRECTORY_ZONE_ID?: string };
  const previous = worker.ZONES_DIRECTORY_ZONE_ID;
  worker.ZONES_DIRECTORY_ZONE_ID = '';
  return () => {
    if (previous === undefined) delete worker.ZONES_DIRECTORY_ZONE_ID;
    else worker.ZONES_DIRECTORY_ZONE_ID = previous;
  };
}

const meta = {
  title: 'Discover/Products',
  id: 'discover-products',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Choose a product, copy a direct link or explore fictional guides from the public Zone directory.',
      },
    },
  },
  render: () => <PageStory visitor="Signed Out" path={productsPath} prepareFixture={directories} />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function sharedSheet() {
  const release = directories();
  const close = prepareBenchmarks('sheets');
  return () => {
    close();
    release();
  };
}

export const Guest: Story = {
  render: () => <PageStory visitor="Signed Out" path={productsPath} prepareFixture={sharedSheet} />,
};

export const ReadingPlan: Story = {
  name: 'Choose chapters or open a plan',
  parameters: {
    docs: {
      description: {
        story:
          'The sample visit starts in Products as a guest. Open Reading plan to choose chapters or follow the JSON link with a file. Go back to the same result. Try Shortcuts to add the start to this browser’s menu.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const locale = getLocale();
    const phrase = locale === 'zh-Hans' ? '读书计划' : locale === 'zh-Hant' ? '閱讀計劃' : planCopy[locale].plan;
    const field = await canvas.findByRole('searchbox', { name: directoryCopy[locale].find });
    await userEvent.type(field, phrase + '{Enter}');
    const main = within(await canvas.findByRole('main'));
    await main.findByText(phrase, { selector: 'bdi' });
    const reading = within(main.getByRole('region', { name: directoryCopy[locale].reading }));
    await reading.findByText(planCopy[locale].plan);
    const files = within(main.getByRole('region', { name: directoryCopy[locale].openFile }));
    await files.findByText(planCopy[locale].plan);
  },
};

export const Websites: Story = {
  render: websiteDirectory,
};

export const WithdrawnWebsite: Story = {
  tags: ['!dev', 'interaction'],
  render: websiteDirectory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const locale = getLocale();
    const notes = localizeHref('/knowledge', { locale });
    const lists = productName('lists', locale);
    const directory = within(await canvas.findByRole('main'));
    const origin = 'https://notes.example';
    await expect(await directory.findByRole('link', { name: 'notes.example' })).toHaveAttribute('href', origin + notes);
    // Import sources also start with Notes. Choose the main product link in the Products navigation.
    const products = within(directory.getByRole('navigation', { name: productName('products', locale) }));
    const start = (product: 'studio' | 'notes' | 'dialogue') =>
      within(products.getByRole('link', { name: (name) => name.startsWith(productName(product, locale)) }));
    const { signIn } = directoryCopy[locale];
    await start('studio').findByText(signIn);
    await expect(start('notes').queryByText(signIn)).toBeNull();
    await expect(start('dialogue').queryByText(signIn)).toBeNull();
    const mainLink = products.getByRole('link', { name: (name) => name.startsWith(lists) });
    await expect(mainLink).toHaveAttribute('href', localizeHref('/collections', { locale }));
    mainLink.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: m.collection_discovery_heading() }, { timeout: 10_000 });
    Object.defineProperty(env, 'PRODUCT_ENTRIES', {
      configurable: true,
      value: JSON.stringify(entries.filter((entry) => entry.origin !== origin)),
    });
    canvasElement.ownerDocument.defaultView!.history.back();
    const current = within(await canvas.findByRole('main'));
    const retained = await current.findByRole('link', { name: 'journal.example' });
    await expect(retained).toHaveAttribute('href', 'https://journal.example' + notes);
    await expect(current.queryByRole('link', { name: 'notes.example' })).toBeNull();
    const returned = within(current.getByRole('navigation', { name: productName('products', locale) }));
    await waitFor(() => expect(returned.getByRole('link', { name: (name) => name.startsWith(lists) })).toHaveFocus());
  },
};

function privateFiles() {
  const release = directories();
  const requests = prepareStoryServerRequests();
  setCopiesStoryMode('walk-afternoon');
  setLoansStoryMode('inventory');
  selectAnimeShowcase('episode-file');
  return () => {
    selectAnimeShowcase();
    resetLoansStoryMode();
    setCopiesStoryMode('many');
    requests();
    release();
  };
}

export const Member: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={productsPath} prepareFixture={privateFiles} />
  ),
};

function writingTools() {
  const release = directories();
  const requests = prepareStoryServerRequests();
  const notebooks = prepareNotebookDirectory({ shared: false });
  const writing = prepareKnowledgeCreateFixture(true);
  const releaseFic = prepareFicShelf();
  return () => {
    releaseFic();
    writing();
    notebooks();
    requests();
    release();
  };
}

export const WritingShortcuts: Story = {
  parameters: {
    admitted: [
      ...knowledgeCreateAdmission,
      'knowledge_notebook.owned_list',
      'knowledge_notebook.metadata',
      'reading_progress',
    ],
    docs: {
      description: {
        story:
          'Choose Dialogue and New private note in Shortcuts. Open Dialogue, then use its Products menu to start a private page. Try fanfiction tracker, open My shelf, then go back to the same filtered choice.',
      },
    },
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      accountId={knowledgeCreateAccount}
      credentialMode="session"
      path={productsPath}
      prepareFixture={writingTools}
    />
  ),
};

export const UnavailableGuides: Story = {
  render: () => <PageStory visitor="Signed Out" path={productsPath} prepareFixture={unavailableDirectory} />,
};

// Back can restore the product links before a secondary Zone read settles.
export const WithdrawnGuide: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const locale = getLocale();
    const title = pickZoneName({ labels: editions.book.name, primaryLanguage: 'en' }, locale).text;
    const directory = within(await canvas.findByRole('main'));
    const guide = await directory.findByRole('link', { name: title }, { timeout: 10_000 });
    guide.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 1, name: title }, { timeout: 10_000 });
    const read = holdZoneDirectoryStoryRead(editions.book.id);
    try {
      canvasElement.ownerDocument.defaultView!.history.back();
      await read.requested;
      const main = within(await canvas.findByRole('main'));
      const product = main.getByRole('link', { name: (text) => text.startsWith(productName('lists', locale)) });
      await expect(product).toBeVisible();
      await expect(main.queryByRole('link', { name: title })).toBeNull();
      product.focus();
      read.release();
      await waitFor(() => expect(main.getAllByRole('article')).toHaveLength(3));
      await expect(main.queryByRole('link', { name: title })).toBeNull();
      await expect(product).toHaveFocus();
    } finally {
      read.dispose();
    }
  },
};
