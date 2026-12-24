import { useCallback, useRef, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fromMarkdown } from '@rezics/document';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PostLanguages, rememberTranslation, type TranslationWriter } from '../../../threads/post-languages';
import type { ExactRevision, ExactRevisionIdentity, ExactRevisionState } from '../../../threads/exact-revision';
import { PostReadingFrame } from '../../../threads/post-reading-frame';
import { PostQuoteCopy } from '../../../threads/post-quote-copy';
import { PostReadingBody } from '../../../threads/reading-body';
import { getLocale } from '../../../paraglide/runtime.js';
import { preparedPostReading } from '../post-reading-fixtures';

const meta = {
  title: 'Community/Posts/Post languages',
  id: 'community-post-languages',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const source = '01a17a3b-09b4-77c0-86c5-123438ddb821';
const correction = '01a17a3b-09b4-77c0-86c5-123438ddb822';
const published = '01a17a3b-09b4-77c0-86c5-123438ddb823';
const updated = '01a17a3b-09b4-77c0-86c5-123438ddb824';
const pin = { sourceRevisionId: source, revisionId: published, language: 'fr' };
const translatedBody = fromMarkdown(
  'Le quai disparaît à marée haute. Le phare reste visible au-dessus des toits.\n\nComparez [le plan de 1910](https://example.org/1910) avec [la carte du port](https://example.org/1952).',
  'text',
);

function Example({
  first = false,
  older = false,
  author = false,
  withdrawn = false,
}: {
  first?: boolean;
  older?: boolean;
  author?: boolean;
  withdrawn?: boolean;
}) {
  const [client] = useState(() => new QueryClient());
  const [fixture] = useState(() => preparedPostReading(1));
  const [post, setPost] = useState<ExactRevision>(() => ({
    ...fixture.post,
    licence: 'CC-BY-4.0',
    mediaIds: [],
    revisionId: first ? source : older ? correction : published,
    body: fromMarkdown(
      'The pier disappears at high tide. The lighthouse is still visible above the rooftops.\n\nCompare [the 1910 plan](https://example.org/1910) with [the harbour map](https://example.org/' +
        (older ? '1953' : '1952') +
        ').',
      'blocks',
    ),
    ...(!first
      ? { translations: { sourceLanguage: 'en', sourceRevisionId: older ? correction : source, choices: [pin] } }
      : {}),
  }));
  const translation = useRef<NonNullable<ExactRevision['translation']>>({
    ...pin,
    title: 'Le quai de la vieille ville',
    body: translatedBody,
  });
  const read = useCallback(
    async (identity: ExactRevisionIdentity): Promise<ExactRevisionState> => {
      if (withdrawn || identity.revisionId !== translation.current.revisionId || fixture.revision.state !== 'ready')
        return { state: 'unavailable', status: 404 };
      return {
        ...fixture.revision,
        revision: { ...post, revisionId: translation.current.revisionId, translation: translation.current },
      };
    },
    [fixture, post, withdrawn],
  );
  const frame = useRef<HTMLLIElement>(null);
  const pending = useRef<string | null>(null);
  const writer: TranslationWriter = {
    current: () => true,
    currentHref: '#current',
    opening: true,
    async write(command) {
      if (!pending.current) {
        pending.current = JSON.stringify(command);
        return { ok: false, reason: 'unavailable' };
      }
      if (pending.current !== JSON.stringify(command) || !command.translation) return { ok: false, reason: 'invalid' };
      const sourceRevisionId = first ? source : correction;
      const choice = { language: command.translation.language, revisionId: updated, sourceRevisionId };
      translation.current = {
        ...choice,
        body: command.body,
        ...(command.translation.title ? { title: command.translation.title } : {}),
      };
      return {
        ok: true,
        post: {
          ...post,
          revisionId: updated,
          translations: { sourceLanguage: command.translation.sourceLanguage, sourceRevisionId, choices: [choice] },
        },
      };
    },
    committed(value) {
      if (value.availability !== 'available' || !value.translations) return;
      rememberTranslation(value.id, value.translations.choices[0]!);
      setPost(value);
    },
  };
  return (
    <QueryClientProvider client={client}>
      <main className="mx-auto max-w-2xl px-4 py-8">
        <h1 className="mb-4 text-2xl font-semibold">The old town pier</h1>
        <ol>
          <PostReadingFrame
            anchorId={'post-' + post.id}
            itemRef={frame}
            actions={null}
            byline={<p className="text-sm text-muted-foreground">Mira Chen · CC BY 4.0</p>}
          >
            <PostLanguages post={post} locale={getLocale()} read={read} author={author ? writer : undefined}>
              <PostReadingBody document={post.body} documentLanguage="en" locale={getLocale()} mentions={{}} />
            </PostLanguages>
            <PostQuoteCopy frame={frame} postId={post.id} revisionId={post.revisionId} isCurrent={() => true} />
          </PostReadingFrame>
        </ol>
      </main>
    </QueryClientProvider>
  );
}

export const Reader: Story = { render: () => <Example /> };
export const ChangedSource: Story = { render: () => <Example older /> };
export const AuthorRetry: Story = { render: () => <Example older author /> };
export const Withdrawn: Story = { render: () => <Example withdrawn /> };
export const FirstTranslation: Story = { render: () => <Example first author /> };
