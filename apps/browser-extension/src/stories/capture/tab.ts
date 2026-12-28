import { clip, readTemplate, type Quote } from '@rezics/web-clipper';
import { ficTab } from '../../capture/browser';
import type { CaptureServices } from '../../capture/services';
import { reading, wiki, type Source } from './fixtures';

// One isolated document fragment supplies the displayed text, field picker and capture data.
export function createTab(source: Source = wiki, selected = true) {
  const root = document.createElement('div');
  const article = document.createElement('article');
  root.append(article);
  const host = new URL(source.url).hostname;
  const blocks: HTMLElement[] = [];
  function block(parent: HTMLElement, tag: string, id: string, text: string) {
    const node = document.createElement(tag);
    node.id = id;
    node.textContent = text;
    parent.append(node);
    blocks.push(node);
    return node;
  }
  block(article, 'h1', 'firstHeading', source.title);
  block(article, 'span', 'author', source.author).className = 'byline';
  const body = document.createElement('section');
  body.id = 'mw-content-text';
  article.append(body);
  block(body, 'p', 'lead', source.intro);
  block(body, 'h2', 'section', source.heading);
  block(body, 'p', 'passage', source.passage + ' ' + source.detail);
  block(body, 'p', 'closing', source.closing);

  const text = blocks.map((node) => node.textContent).join(' ');
  let quote: Quote | null = null;
  function highlight(exact: string, at: number) {
    quote = {
      exact,
      prefix: text.slice(0, at).trimEnd().slice(-64),
      suffix: text
        .slice(at + exact.length)
        .trimStart()
        .slice(0, 64),
    };
    let start = 0;
    for (const node of blocks) {
      const value = node.textContent!;
      const from = Math.max(0, at - start);
      const to = Math.min(value.length, at + exact.length - start);
      if (from < to) {
        const mark = document.createElement('mark');
        mark.textContent = value.slice(from, to);
        node.replaceChildren(value.slice(0, from), mark, value.slice(to));
      } else node.textContent = value;
      start += value.length + 1;
    }
  }
  if (selected) highlight(source.passage, text.indexOf(source.passage));
  function rememberSelection() {
    const selection = window.getSelection();
    if (
      !selection ||
      selection.isCollapsed ||
      !root.contains(selection.anchorNode) ||
      !root.contains(selection.focusNode)
    )
      return;
    const exact = selection.toString().replace(/\s+/gu, ' ').trim();
    if (!exact) return;
    const range = selection.getRangeAt(0);
    let offset = 0;
    for (const node of blocks) {
      if (node.contains(range.startContainer)) {
        const before = document.createRange();
        before.selectNodeContents(node);
        before.setEnd(range.startContainer, range.startOffset);
        const at = text.indexOf(exact, offset + before.toString().length);
        if (at >= 0) highlight(exact, at);
        return;
      }
      offset += node.textContent!.length + 1;
    }
  }
  root.onmouseup = root.onkeyup = rememberSelection;

  function field(selector: string, name: string) {
    const matches = root.querySelectorAll<HTMLElement>(selector);
    if (matches.length !== 1) throw Error('Choose one visible element for the ' + name + ' selector.');
    return matches[0]!;
  }
  const readPage: CaptureServices['readPage'] = async (command) => {
    const input = reading(source);
    input.mode = command.kind;
    if (command.kind === 'selection') {
      if (!quote) throw Error('Select a passage in the page body first.');
      input.quote = quote;
    }
    if (command.kind === 'article' || command.kind === 'template') {
      let content = body;
      if (command.kind === 'template') {
        const template = readTemplate(command.template);
        if (template.host !== host) throw Error('Open a page on ' + template.host + ' first.');
        content = field(template.body, 'body');
        if (template.title) input.title = field(template.title, 'title').textContent!;
        if (template.author) input.author = field(template.author, 'author').textContent!;
      }
      for (const node of blocks.filter((node) => content.contains(node))) {
        input.parts.push({ tag: node.localName, text: '' }, { tag: 'text', text: node.textContent! });
      }
    }
    return clip(input, source.url, '2026-05-16T09:45:00Z');
  };
  const locate: CaptureServices['locate'] = async (url, savedQuote) => {
    if (url !== source.url) throw Error('Open the saved source address first, then choose Find passage.');
    const { exact, prefix, suffix } = savedQuote;
    const matches: number[] = [];
    for (let at = text.indexOf(exact); exact && at >= 0; at = text.indexOf(exact, at + 1)) matches.push(at);
    if (!matches.length) throw Error('This passage has changed or is missing. The saved text is intact.');
    const rank = (at: number) =>
      Number(!!prefix && text.slice(0, at).trimEnd().endsWith(prefix)) +
      Number(
        !!suffix &&
          text
            .slice(at + exact.length)
            .trimStart()
            .startsWith(suffix),
      );
    const score = Math.max(...matches.map(rank));
    const nearby = matches.filter((at) => rank(at) === score);
    if (nearby.length !== 1) throw Error('Several passages match. Use the saved text to check them on the page.');
    highlight(exact, nearby[0]!);
    root.querySelector('mark')?.scrollIntoView({ block: 'nearest' });
    return { kind: 'found', contextDiffers: score === 0 && !!(prefix || suffix) };
  };

  let cancelPick: (() => void) | undefined;
  const pickField: CaptureServices['pickField'] = async () => {
    if (!root.isConnected) throw Error('Open the page beside Connect to pick an element.');
    cancelPick?.();
    return new Promise<Awaited<ReturnType<typeof pickField>>>((resolve, reject) => {
      root.classList.add('picking');
      const events = new AbortController();
      const timer = setTimeout(cancel, 25_000);
      function close() {
        events.abort();
        clearTimeout(timer);
        root.classList.remove('picking');
        cancelPick = undefined;
      }
      function cancel() {
        close();
        reject(Error('Picker closed. Choose Pick to try again.'));
      }
      cancelPick = cancel;
      document.addEventListener(
        'keydown',
        (event) => {
          if (event.key === 'Escape') cancel();
        },
        { signal: events.signal },
      );
      root.addEventListener(
        'click',
        (event) => {
          const node = event.target instanceof Element && event.target.closest('[id]');
          if (!node || !root.contains(node)) return cancel();
          close();
          resolve({ kind: 'picked', host, selector: '#' + node.id });
        },
        { signal: events.signal },
      );
    });
  };
  const readFicTab: CaptureServices['readFicTab'] = async (expected) =>
    ficTab({ id: 1, windowId: 1, url: source.url }, expected);
  return { root, readFicTab, readPage, locate, pickField, dispose: () => cancelPick?.() };
}
