import { afterAll, expect, mock, test } from 'bun:test';
import { fireEvent, within } from '@testing-library/dom';
import { act } from 'react';
import { literaryGrainExample, literaryIds } from '../src/features/catalogue/literary-reader/examples';
import { defaultReader } from '../src/subject/reader';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
afterAll(dom.restore);

test('a new reading of the same revision retires withdrawn credits, the pinpoint and a pending copy', async () => {
  const { createRoot } = await import('react-dom/client');
  const { SubjectCitations } = await import('../src/features/catalogue/subject-citation');
  const { m } = await import('../src/paraglide/messages.js');
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  const ui = within(host);
  const work = literaryGrainExample('schema:Book');
  const pending = Promise.withResolvers<void>();
  const writeText = mock((_text: string) => pending.promise);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

  const show = async (publicSource: object | undefined, related = work.related) => {
    await act(async () =>
      root.render(
        <SubjectCitations
          {...work}
          subject={work.work}
          related={related}
          publicSource={publicSource}
          reader={defaultReader}
          admission={undefined}
          realm={undefined}
          routeLabel="Harbour work"
        />,
      ),
    );
    if (publicSource) {
      const disclosure = ui.getByText(m.subject_citation_open()).closest('details')!;
      await act(async () => {
        disclosure.open = true;
        disclosure.dispatchEvent(new Event('toggle'));
      });
    }
  };
  const preview = () => ui.getByLabelText<HTMLTextAreaElement>(m.subject_citation_preview()).value;
  const location = () => ui.getByLabelText<HTMLInputElement>(m.subject_citation_location());
  try {
    await show(work.source);
    await act(async () => {
      fireEvent.input(location(), { target: { value: 'pp. 38–39' } });
    });
    const original = preview();
    expect(original).toContain('Supplied author');
    expect(original).toContain(`${m.subject_citation_reader()} · pp. 38–39`);
    expect(original.split('\n').at(-1)).toBe(`https://site.test/en/subjects/${work.work.id}`);
    await act(async () => ui.getByRole('button', { name: m.subject_citation_copy() }).click());
    expect(writeText.mock.calls).toEqual([[original]]);

    const withheld = { ...work.related };
    delete withheld[literaryIds.author];
    await show({}, withheld);
    expect(location().value).toBe('');
    expect(preview()).not.toContain('Supplied author');
    await show(work.source);
    await act(async () => pending.resolve());
    expect(preview()).toContain('Supplied author');
    expect(preview()).not.toContain('pp. 38–39');
    expect(ui.queryByText(m.subject_citation_copied())).toBeNull();

    await show(undefined);
    expect(ui.queryByText(m.subject_citation_open())).toBeNull();
    expect(ui.getByRole('button', { name: m.literary_reader_citation_download() })).toBeDefined();
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
