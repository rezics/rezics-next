import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLayoutEffect, useRef, useState } from 'react';
import { parseLaunchLink } from '../../../../../desktop/src/protocol';
import { Button } from '@rezics/ui/shadcn/button';
import { mountShell } from '../../../../../desktop/src/shell-view';
import markup from '../../../../../desktop/src/shell.html?raw';
import styles from '../../../../../desktop/src/shell.css?raw';

const webOrigin = 'https://rezics.com';
const id = (suffix: number) => '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e0' + suffix;
const chapter =
  webOrigin +
  '/en/books/' +
  id(1) +
  '/read?' +
  new URLSearchParams({
    release: id(2),
    occurrence: id(3),
    bodyPost: id(4),
    bodyRevision: id(5),
    bodySha256: 'a'.repeat(64),
    bodyLanguage: 'ja',
  });

const clipboardLinks = {
  Chapter: chapter,
  Subject: webOrigin + '/en/subjects/' + id(1) + '/kokoro',
  Incomplete: chapter.split('&bodySha256')[0]!,
  External: 'https://example.invalid/en/subjects/' + id(1),
};

type ClipboardExample = keyof typeof clipboardLinks;

function DesktopVisit({ dark, clipboard }: { dark: boolean; clipboard: ClipboardExample }) {
  const host = useRef<HTMLDivElement>(null);
  const [destination, setDestination] = useState('');
  useLayoutEffect(() => {
    if (destination) return;
    const container = host.current!;
    const shadow = container.shadowRoot ?? container.attachShadow({ mode: 'open' });
    const sheet = document.createElement('style');
    sheet.textContent = styles;
    const shell = document.createElement('div');
    shell.className = 'desktop-shell';
    shell.style.colorScheme = dark ? 'dark' : 'light';
    shell.append(new DOMParser().parseFromString(markup, 'text/html').querySelector('main')!);
    shadow.replaceChildren(sheet, shell);
    let target = '';
    const show = mountShell(shell, {
      async paste() {
        const field = shell.querySelector('input')!;
        field.value = clipboardLinks[clipboard];
        field.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste' }));
      },
      async openLink(value) {
        const route = parseLaunchLink(value, webOrigin);
        if (!route) return false;
        target = 'chapter' in route ? 'Chapter opened in Web' : 'Subject opened in Web';
        show({ webOrigin, entry: false, recovery: true, canGoBack: true });
        return true;
      },
      async retry() {
        setDestination(target);
      },
      async back() {
        setDestination('Library');
      },
      async cancelLink() {
        setDestination('Library');
      },
    });
    show({ webOrigin, entry: true, recovery: false, canGoBack: true });
  }, [dark, destination, clipboard]);
  if (!destination) return <div key="shell" ref={host} />;
  return (
    <div className="grid min-h-screen place-content-center gap-4">
      <output>{destination}</output>
      <Button autoFocus onClick={() => setDestination('')}>
        Open REZICS Link…
      </Button>
    </div>
  );
}

const meta = {
  title: 'Site Shell/Desktop/Shared Link',
  args: { clipboard: 'Chapter' },
  argTypes: { clipboard: { options: Object.keys(clipboardLinks), control: 'select' } },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Choose the fictional clipboard in Controls. Opening a valid link simulates a connection failure. Retry or go back to see which destination the shell hands to Web. No clipboard or network access.',
      },
    },
  },
  render: ({ clipboard }, context) => <DesktopVisit clipboard={clipboard} dark={context.globals.theme === 'dark'} />,
} satisfies Meta<{ clipboard: ClipboardExample }>;
export default meta;
export const OpenAndRecover: StoryObj<typeof meta> = {};
