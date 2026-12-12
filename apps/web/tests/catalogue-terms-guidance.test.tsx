import { chooseSelect, selectOptions, selectValue } from './support/select';
import { expect, test } from 'bun:test';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { act } from 'react';
import type {
  TermField,
  TermsCommand,
  TermsFailure,
  TermsSnapshot,
  TermsTransport,
} from '../src/features/catalogue/subject-terms';

test('Multilingual terms show actionable field-specific corrections without changing invalid admission or command recovery', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/en/subjects/example/terms' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLButtonElement: window.HTMLButtonElement,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    NodeFilter: window.NodeFilter,
    ShadowRoot: window.ShadowRoot,
    ResizeObserver: window.ResizeObserver,
    HTMLInputElement: window.HTMLInputElement,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    Element: window.Element,
    Node: window.Node,
    MutationObserver: window.MutationObserver,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { SubjectTermsPage } = await import('../src/features/catalogue/subject-terms-page');
  const { patchedTerms } = await import('../src/features/catalogue/subject-terms');
  const { m } = await import('../src/paraglide/messages.js');
  const require = createRequire(createRequire(import.meta.url).resolve('storybook/test'));
  const { default: userEvent } = await import(require.resolve('@testing-library/user-event'));
  const user = userEvent.setup({ document: window.document });
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  let retiredCorrection: (() => unknown) | undefined;
  let retiredLanguage: (() => unknown) | undefined;

  try {
    // Data language and interface language are independent in the actual default page.
    for (const locale of ['en', 'zh-Hant']) {
      const options = { locale: locale as never };
      const snapshot: TermsSnapshot = {
        subject: {
          id: '00000000-0000-4000-8000-00000000c003',
          type: 'schema:Movie',
          revision: 7,
          labels: { en: 'Original film', ja: '元の映画' },
          descriptions: { en: 'Original description', ja: '元の説明' },
          aliases: { en: ['Working title'], ja: ['別名'] },
        },
        etag: '"7"',
        href: `/${locale}/subjects/example`,
        session: 'terms-read',
      };
      const commands: TermsCommand[] = [];
      let serverFailure: TermsFailure | undefined;
      let lost = false;
      let hold: Promise<void> | undefined;
      const transport: TermsTransport = {
        read: async () => ({ state: 'ready', snapshot }),
        readAuthority: async () => ({
          viewer: 'signed-in',
          actions: { state: 'ready', actions: [{ action: 'statement:propose', operations: ['subject.terms'] }] },
        }),
        submit: async (command) => {
          commands.push(structuredClone(command));
          if (hold) await hold;
          if (serverFailure) return serverFailure;
          if (!lost) {
            lost = true;
            return { ok: false, reason: 'unavailable' };
          }
          return {
            ok: true,
            id: command.id,
            revision: 8,
            reader: {
              state: 'ready',
              snapshot: {
                ...snapshot,
                etag: '"8"',
                subject: { ...snapshot.subject, ...patchedTerms(snapshot.subject, command.patch), revision: 8 },
              },
            },
          };
        },
      };
      client.setQueryData(['catalogue-terms', snapshot.subject.id, locale], { state: 'ready', snapshot });
      const publishSnapshot = (next: TermsSnapshot) =>
        act(async () => {
          client.setQueriesData(
            { queryKey: ['catalogue-terms', snapshot.subject.id, locale] },
            { state: 'ready', snapshot: next },
          );
        });
      await act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <SubjectTermsPage
              key={locale}
              id={snapshot.subject.id}
              locale={locale}
              session="signed-in"
              transport={transport}
            />
          </QueryClientProvider>,
        ),
      );
      const findControl = (part: string) => {
        const field = part.replace(/^terms-/, '').replace(/-mode$/, '');
        const label =
          field === 'language'
            ? m.catalogue_create_language({}, options)
            : field === 'new-language'
              ? m.catalogue_terms_new_language({}, options)
              : field === 'labels'
                ? m.catalogue_create_label({}, options)
                : field === 'descriptions'
                  ? m.catalogue_create_description({}, options)
                  : m.catalogue_create_aliases({}, options);
        const scope = ['labels', 'descriptions', 'aliases'].includes(field)
          ? [...host.querySelectorAll('fieldset')].find(
              (fieldset) => fieldset.querySelector('legend')?.textContent === label,
            )!
          : host;
        const associated = [...scope.querySelectorAll('label')].find(
          (element) => element.textContent === (part.endsWith('-mode') ? m.catalogue_terms_action({}, options) : label),
        );
        return document.getElementById(associated?.htmlFor ?? '');
      };
      const control = (part: string) => {
        const element = findControl(part);
        if (
          element instanceof HTMLInputElement ||
          element instanceof HTMLTextAreaElement ||
          element instanceof HTMLButtonElement
        )
          return element;
        throw new Error(`Missing control for ${part}`);
      };
      const selectedAlias = () => {
        const aliases = control('terms-aliases');
        if (!(aliases instanceof HTMLTextAreaElement)) throw new Error('Expected alias textarea');
        return [aliases.selectionStart, aliases.selectionEnd];
      };
      const findButton = (text: string) =>
        [...host.querySelectorAll('button')].find((button) => button.textContent === text);
      const button = (text: string) => findButton(text)!;
      const click = (text: string) =>
        act(async () => {
          await user.click(button(text));
        });
      const clickElement = (element: Element) => act(async () => user.click(element));
      const dialog = () => window.document.querySelector('[role="alertdialog"]')!;
      const dialogButton = (text: string) =>
        [...dialog().querySelectorAll('button')].find((candidate) => candidate.textContent === text)!;
      const select = (id: string, value: string) => chooseSelect(control(id), value);
      const languageOptions = async () =>
        (await selectOptions(control('terms-language'))).map((option) => option.dataset.value);
      const replace = (id: string, value: string) =>
        act(async () => {
          await user.clear(control(id));
          if (value) await user.type(control(id), value);
        });
      const mode = (field: TermField, value: string) => select(`terms-${field}-mode`, value);
      const language = (value: string) => select('terms-language', value);
      const save = () => click(m.catalogue_terms_save({}, options));
      for (let attempt = 0; attempt < 50; attempt++) {
        const saveButton = findButton(m.catalogue_terms_save({}, options));
        if (saveButton && !saveButton.disabled) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
      }
      expect(button(m.catalogue_terms_save({}, options)).disabled).toBe(false);
      const described = (id: string) => {
        const ids = control(id).getAttribute('aria-describedby')?.split(' ') ?? [];
        expect(ids.length).toBeGreaterThan(0);
        return ids
          .map((id) => {
            const element = window.document.getElementById(id);
            expect(element).not.toBeNull();
            return element!.textContent;
          })
          .join(' ');
      };
      const correction = (id: string, message: string) => {
        expect(control(id).getAttribute('aria-invalid')).toBe('true');
        expect(described(id)).toContain(message);
      };
      const queued = (element: object) => {
        const key = Object.keys(element).find((key) => key.startsWith('__reactProps$'))!;
        const props = Reflect.get(element, key) as { onClick: (event: unknown) => unknown };
        return () => props.onClick({ currentTarget: element, detail: 0, preventDefault() {} });
      };
      const keyboardClick = (element: HTMLElement) =>
        act(async () => {
          element.focus();
          await user.keyboard('{Enter}');
        });
      if (retiredCorrection) {
        const focused = window.document.activeElement;
        await act(async () => {
          retiredCorrection!();
          retiredLanguage!();
        });
        expect(selectValue(control('terms-language'))).toBe(locale);
        expect(window.document.activeElement).toBe(focused);
      }

      const queuedChange = (element: object, value: string) => {
        const keys = Object.getOwnPropertyNames(element);
        const props = keys
          .filter((key) => key.startsWith('__reactProps$'))
          .map((key) => Reflect.get(element, key) as { onChange?: (event: unknown) => unknown } | undefined)
          .find((candidate) => typeof candidate?.onChange === 'function');
        const fiberKey = keys.find((key) => key.startsWith('__reactFiber$'));
        const fiber = fiberKey
          ? (Reflect.get(element, fiberKey) as
              | {
                  memoizedProps?: { onChange?: (event: unknown) => unknown };
                  pendingProps?: { onChange?: (event: unknown) => unknown };
                }
              | undefined)
          : undefined;
        const onChange = props?.onChange ?? fiber?.memoizedProps?.onChange ?? fiber?.pendingProps?.onChange;
        if (!onChange) throw new Error('Expected a mounted Terms control change handler');
        const currentTarget = element as { value: string };
        return () => {
          const previousValue = currentTarget.value;
          currentTarget.value = value;
          try {
            onChange({ target: { value }, currentTarget });
          } finally {
            currentTarget.value = previousValue;
          }
        };
      };
      await language('en');
      await mode('labels', 'set');
      await replace('terms-labels', 'Current draft');
      const retiredEdit = queuedChange(control('terms-labels'), 'Retired edit');
      await language('ja');
      await act(async () => {
        retiredEdit();
      });
      expect(selectValue(control('terms-language'))).toBe('ja');
      await language('en');
      await act(async () => retiredEdit());
      expect(control('terms-labels').value).toBe('Current draft');
      const liveInput = control('terms-labels');
      await replace('terms-labels', 'Current editing continues');
      expect(control('terms-labels')).toBe(liveInput);
      await mode('labels', 'keep');
      await language(locale);

      await replace('terms-new-language', 'english!');
      await keyboardClick(button(m.catalogue_create_add_language({}, options)));
      correction('terms-new-language', m.catalogue_terms_validation_language({}, options));
      expect(window.document.activeElement).toBe(control('terms-new-language'));
      expect(selectValue(control('terms-language'))).toBe(locale);
      const languageErrorId = control('terms-new-language').getAttribute('aria-describedby')!;
      await replace('terms-new-language', 'en-US');
      await keyboardClick(button(m.catalogue_create_add_language({}, options)));
      expect(window.document.getElementById(languageErrorId)).toBeNull();
      expect(window.document.activeElement).toBe(control('terms-labels-mode'));
      expect(control('terms-new-language').value).toBe('');
      await mode('aliases', 'set');
      await replace('terms-aliases', 'Retained alias');
      await language('en');
      expect(window.document.activeElement).toBe(control('terms-language'));
      await replace('terms-new-language', 'en-US');
      await keyboardClick(button(m.catalogue_create_add_language({}, options)));
      expect(window.document.activeElement).toBe(control('terms-aliases'));
      expect(control('terms-aliases').value).toBe('Retained alias');
      expect((await languageOptions()).filter((value) => value === 'en-US')).toHaveLength(1);
      const resume = `en-US: ${m.catalogue_create_aliases({}, options)}`;
      await language('en');
      await keyboardClick(button(resume));
      expect(window.document.activeElement).toBe(control('terms-aliases'));
      await language('en');
      await click(resume);
      expect(window.document.activeElement).toBe(button(resume));
      expect(control('terms-aliases').value).toBe('Retained alias');
      await language('en');
      await act(async () => {
        const opener = button(resume);
        opener.focus();
        queued(opener)();
        control('terms-new-language').focus();
        opener.focus();
      });
      expect(selectValue(control('terms-language'))).toBe('en-US');
      expect(window.document.activeElement).toBe(button(resume));

      // A populated added language stays local through Cancel and Escape, then only its tab and draft are removed.
      await language('ja');
      await mode('descriptions', 'set');
      await replace('terms-descriptions', '日本語の草稿');
      await language('en-US');
      await mode('aliases', 'set');
      await replace('terms-aliases', 'Added alias');
      const removeLanguage = m.catalogue_create_remove_language({}, options);
      const removeOpener = button(removeLanguage);
      await click(removeLanguage);
      expect(dialog().textContent).toContain(m.catalogue_terms_discard_help({}, options));
      const cancelLabel = m.candidate_cancel({}, options);
      expect(dialog().querySelector('button')?.textContent).toBe(cancelLabel);
      expect(window.document.activeElement).toBe(dialogButton(cancelLabel));
      expect(control('terms-aliases').closest('fieldset')?.disabled).toBe(true);
      expect(control('terms-language').disabled).toBe(true);
      expect(button(m.catalogue_terms_save({}, options)).disabled).toBe(true);
      await act(async () => user.keyboard('{Escape}'));
      expect(window.document.activeElement).toBe(removeOpener);
      expect(control('terms-aliases').value).toBe('Added alias');
      await click(removeLanguage);
      await publishSnapshot({ ...snapshot, session: 'replacement-reader' });
      expect(window.document.querySelector('[role="alertdialog"]')?.getAttribute('data-state') === 'open').toBe(false);
      expect(control('terms-aliases').value).toBe('Added alias');
      await publishSnapshot(snapshot);
      expect(window.document.querySelector('[role="alertdialog"]')?.getAttribute('data-state') === 'open').toBe(false);
      expect(control('terms-aliases').value).toBe('Added alias');
      await click(removeLanguage);
      await clickElement(dialogButton(cancelLabel));
      expect(window.document.activeElement).toBe(removeOpener);
      expect(control('terms-aliases').value).toBe('Added alias');
      await click(removeLanguage);
      await clickElement(dialogButton(removeLanguage));
      expect(selectValue(control('terms-language'))).toBe(locale);
      expect(window.document.activeElement).toBe(control('terms-language'));
      expect(findControl('terms-aliases')).toBeNull();
      expect(commands).toHaveLength(0);
      await language('ja');
      expect(control('terms-descriptions').value).toBe('日本語の草稿');

      // A blank added scaffold is still removable immediately.
      await replace('new-language', 'en-US');
      await click(m.catalogue_create_add_language({}, options));
      await click(removeLanguage);
      expect(window.document.querySelector('[role="alertdialog"]')).toBeNull();
      expect(selectValue(control('terms-language'))).toBe(locale);
      expect(window.document.activeElement).toBe(control('terms-language'));
      await replace('new-language', 'en-US');
      await click(m.catalogue_create_add_language({}, options));

      // Explicit removal edits and populated stored-language corrections require confirmation too.
      await language('en');
      const discardEnglish = m.catalogue_terms_discard_language({ language: 'en' }, options);
      const discardOpener = button(discardEnglish);
      await mode('labels', 'remove');
      await click(discardEnglish);
      await clickElement(dialogButton(cancelLabel));
      expect(selectValue(control('terms-labels-mode'))).toBe('remove');
      expect(window.document.activeElement).toBe(discardOpener);
      await mode('labels', 'keep');
      await mode('labels', 'set');
      await replace('terms-labels', 'Temporary title');
      const beforeDiscard = queuedChange(control('terms-labels'), 'Retired draft');
      await click(discardEnglish);
      await clickElement(dialogButton(cancelLabel));
      expect(control('terms-labels').value).toBe('Temporary title');
      await click(discardEnglish);
      await act(async () => user.keyboard('{Escape}'));
      expect(window.document.activeElement).toBe(discardOpener);
      expect(control('terms-labels').value).toBe('Temporary title');
      await click(discardEnglish);
      await clickElement(dialogButton(discardEnglish));
      await act(async () => beforeDiscard());
      expect(window.document.activeElement).toBe(control('terms-language'));
      await mode('labels', 'set');
      expect(control('terms-labels').value).toBe('Original film');
      expect(commands).toHaveLength(0);
      await language('en-US');

      await mode('labels', 'set');
      await save();
      correction('terms-labels', m.catalogue_terms_validation_name({}, options));
      expect(commands).toHaveLength(0);
      await language('en');
      await mode('labels', 'set');
      // /labels/en-US must never mark /labels/en by prefix coincidence.
      await save();
      expect(control('terms-labels').getAttribute('aria-invalid')).toBe('false');
      await language('en-US');
      correction('terms-labels', m.catalogue_terms_validation_name({}, options));
      await mode('labels', 'keep');
      await language('ja');
      await mode('descriptions', 'set');
      await replace('terms-descriptions', ' 日本語の草稿');
      await save();
      correction('terms-descriptions', m.catalogue_terms_validation_description({}, options));
      await replace('terms-descriptions', '日本語の草稿');
      await language('en');
      await replace('terms-labels', '');
      await save();
      correction('terms-labels', m.catalogue_terms_validation_name({}, options));
      await replace('terms-labels', 'Corrected title');
      await mode('aliases', 'set');
      for (const [value, message] of [
        ['Same\nSame', m.catalogue_terms_validation_alias_unique({}, options)],
        ['First\n', m.catalogue_terms_validation_alias({}, options)],
        ['x'.repeat(251), m.catalogue_terms_validation_alias({}, options)],
        [
          Array.from({ length: 33 }, (_, i) => `Alias ${i}`).join('\n'),
          m.catalogue_terms_validation_alias_count({}, options),
        ],
      ]) {
        await replace('terms-aliases', value!);
        await save();
        correction('terms-aliases', message!);
        expect(described('terms-aliases')).toContain(m.catalogue_terms_alias_limits({}, options));
        expect(control('terms-aliases').value).toBe(value!);
        if (value === 'First\n') {
          await keyboardClick(button(`en: ${m.rwaliasentry_line({ line: '2' }, options)} — ${message}`));
          expect(window.document.activeElement).toBe(control('terms-aliases'));
          expect(selectedAlias()).toEqual([6, 6]);
          expect(control('terms-aliases').value).toBe('First\n');
        }
        expect(commands).toHaveLength(0);
      }
      await replace('terms-aliases', 'First\nSecond');
      await language('ja');
      await keyboardClick(button(m.rwaliasentry_review({}, options)));
      expect(window.document.activeElement?.textContent).toBe(m.catalogue_terms_unsaved_languages({}, options));
      await keyboardClick(button(`en: ${m.catalogue_create_aliases({}, options)}`));
      expect(window.document.activeElement).toBe(control('terms-aliases'));
      expect(control('terms-aliases').value).toBe('First\nSecond');
      expect(control('terms-labels').value).toBe('Corrected title');
      expect(commands).toHaveLength(0);
      await mode('labels', 'remove');
      await language('ja');
      expect(control('terms-descriptions').value).toBe('日本語の草稿');
      await mode('labels', 'remove');
      await save();
      expect(findControl('terms-labels')).toBeNull();
      correction('terms-labels-mode', m.catalogue_terms_validation_name_required({}, options));
      expect(commands).toHaveLength(0);
      await mode('labels', 'keep');
      await language('en');
      await mode('labels', 'set');
      expect(control('terms-labels').value).toBe('Corrected title');

      // English stays open when a different language's aliases fail admission.
      await language('ja');
      await mode('aliases', 'set');
      await replace('terms-aliases', 'Same\nSame');
      await language('en');
      await save();
      const aliasMessage = m.catalogue_terms_validation_alias_unique({}, options);
      const line = (index: number) => m.rwaliasentry_line({ line: String(index) }, options);
      const route = button(`ja: ${line(2)} — ${aliasMessage}`);
      expect(route).toBeDefined();
      expect(control('terms-aliases').getAttribute('aria-invalid')).toBe('false');
      await act(async () => {
        await user.click(route);
      });
      expect(selectValue(control('terms-language'))).toBe('ja');
      expect(window.document.activeElement).toBe(control('terms-aliases'));
      expect(selectedAlias()).toEqual([5, 9]);
      correction('terms-aliases', aliasMessage);
      expect(control('terms-aliases').className).toContain('focus:outline-2');
      const replacedCorrection = queued(route);
      await replace('terms-aliases', '映画🎬\n別名改');
      await language('en');
      const focused = window.document.activeElement;
      await act(async () => {
        replacedCorrection();
      });
      expect(selectValue(control('terms-language'))).toBe('en');
      expect(window.document.activeElement).toBe(focused);
      expect(control('terms-labels').value).toBe('Corrected title');
      serverFailure = {
        ok: false,
        reason: 'invalid',
        detail: 'Native diagnostic',
        errors: [
          { pointer: '/aliases/ja/0', code: 'unsupported' },
          { pointer: '/aliases/ja/1', code: 'unsupported' },
          { pointer: '/aliases/ja/1', code: 'unsupported' },
          { pointer: '/labels/ja', code: 'unsupported' },
          ...[
            '/aliases/ja/99',
            '/aliases/ja/00',
            '/aliases/ja/0/extra',
            '/labels/ja/extra',
            '/other/ja',
            '/aliases/xx',
            '/aliases/~2ja',
          ].map((pointer) => ({ pointer, code: 'invalid_format' as const })),
        ],
      };
      await save();
      expect(host.querySelector('[role="alert"]')?.querySelectorAll('button')).toHaveLength(3);
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('Native diagnostic');
      const unsupported = m.catalogue_terms_validation_unsupported({}, options);
      await click(`ja: ${m.catalogue_create_label({}, options)} — ${unsupported}`);
      expect(window.document.activeElement).toBe(control('terms-labels-mode'));
      correction('terms-labels-mode', unsupported);
      await keyboardClick(button(`ja: ${line(1)} — ${unsupported}`));
      expect(selectedAlias()).toEqual([0, 4]);
      const aliasRoute = button(`ja: ${line(2)} — ${unsupported}`);
      retiredCorrection = queued(aliasRoute);
      await act(async () => {
        await user.click(aliasRoute);
      });
      expect(window.document.activeElement).toBe(control('terms-aliases'));
      expect(control('terms-aliases').value).toBe('映画🎬\n別名改');
      expect(selectedAlias()).toEqual([5, 8]);
      expect(control('terms-descriptions').value).toBe('日本語の草稿');
      await mode('aliases', 'keep');
      await language('en');
      serverFailure = {
        ok: false,
        reason: 'invalid',
        errors: [{ pointer: '/labels/en/extra', code: 'invalid_format' }],
      };
      await save();
      expect(host.querySelector('[role="alert"]')?.querySelectorAll('button')).toHaveLength(0);
      expect(control('terms-labels').getAttribute('aria-invalid')).toBe('false');

      // Do not reinterpret an unsupported or unexplained server reason as a local text error.
      for (const [code, message] of [
        ['unsupported', m.catalogue_terms_validation_unsupported({}, options)],
        ['invalid_format', m.catalogue_terms_validation_unknown({}, options)],
      ] as const) {
        serverFailure = { ok: false, reason: 'invalid', errors: [{ pointer: '/labels/en', code }] };
        await save();
        correction('terms-labels', message);
        await replace('terms-labels', 'Corrected title');
      }
      serverFailure = undefined;
      await replace('terms-new-language', 'fr');
      const beforeSeal = queuedChange(control('terms-labels'), 'After sealing');
      const refusedAdd = queued(button(m.catalogue_create_add_language({}, options)));
      retiredLanguage = queued(button(`ja: ${m.catalogue_create_description({}, options)}`));
      let release!: () => void;
      hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      await save();
      await act(async () => beforeSeal());
      expect(control('terms-labels').value).toBe('Corrected title');
      await act(async () => release());
      hold = undefined;
      await act(async () => beforeSeal());
      expect(control('terms-labels').value).toBe('Corrected title');
      expect(host.textContent).toContain(m.catalogue_terms_uncertain({}, options));
      expect(control('terms-labels').closest('fieldset')?.disabled).toBe(true);
      const beforeRefusal = window.document.activeElement;
      await act(async () => {
        refusedAdd();
        retiredLanguage!();
      });
      expect(selectValue(control('terms-language'))).toBe('en');
      expect(window.document.activeElement).toBe(beforeRefusal);
      expect(await languageOptions()).not.toContain('fr');
      const uncertain = commands.at(-1)!;
      expect(uncertain).toMatchObject({
        etag: snapshot.etag,
        session: snapshot.session,
        patch: {
          labels: { en: 'Corrected title' },
          descriptions: { ja: '日本語の草稿' },
          aliases: { en: ['First', 'Second'] },
        },
      });
      await click(m.catalogue_create_retry({}, options));
      expect(commands.at(-1)).toEqual(uncertain);
      expect(host.textContent).toContain(m.catalogue_terms_saved({}, options));
      expect(host.textContent).toContain('元の映画');
      expect(host.textContent).toContain('日本語の草稿');
      expect(host.textContent).toContain('別名');
    }
  } finally {
    await act(async () => root.unmount());
    await new Promise((resolve) => setTimeout(resolve, 0));
    client.clear();
    window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}, 60_000);
