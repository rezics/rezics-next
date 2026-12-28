import type { ClipTemplate } from './template';

export interface Quote {
  exact: string;
  prefix: string;
  suffix: string;
}

export type CaptureMode = 'article' | 'citation' | 'selection' | 'template';
export type PageCommand =
  | { kind: 'pick' }
  | { kind: 'find'; quote: Quote }
  | { kind: 'article' | 'citation' | 'selection' }
  | { kind: 'template'; template: ClipTemplate };

export type TextPart = {
  tag: string;
  text: string;
  href?: string;
};

export interface PageReading {
  kind: 'reading';
  mode: CaptureMode;
  title: string;
  author: string;
  published: string;
  site: string;
  metadata: string[];
  quote: Quote | null;
  parts: TextPart[];
}
export type PageResponse =
  | PageReading
  | { kind: 'picked'; selector: string; host: string }
  | { kind: 'found'; contextDiffers: boolean }
  | { kind: 'error'; message: string };

/**
 * Passed by value into the isolated main frame. Keep the body self-contained.
 * Only the caller admits the address. Re-check it before touching the DOM and on deferred picks.
 */
export async function visitPage(command: PageCommand, address: string): Promise<PageResponse> {
  function failure(message: string): PageResponse {
    return { kind: 'error', message };
  }
  const excluded =
    'script,style,noscript,template,svg,canvas,iframe,object,form,input,textarea,button,select,[contenteditable],[role=textbox],[hidden],[inert],[aria-hidden=true]';
  function eligible() {
    return (
      window.top === window &&
      document.visibilityState === 'visible' &&
      location.href === address &&
      !document.querySelector(
        'input[type=password],input[autocomplete~=one-time-code],input[autocomplete~=current-password]',
      )
    );
  }
  if (!eligible() || !document.body) return failure('Open a visible article outside the sign-in page, then try again.');
  function visible(element: Element) {
    if (element.closest(excluded) || (element instanceof HTMLElement && element.isContentEditable)) return false;
    const style = getComputedStyle(element);
    return style.display !== 'none' && style.visibility === 'visible' && style.opacity !== '0';
  }

  if (command.kind === 'pick') {
    function selector(element: Element) {
      const valid = /^[a-z_][a-z0-9_-]*$/i;
      let path = '';
      let node: Element | null = element;
      for (let level = 0; node && level < 20; level++, node = node.parentElement) {
        const tag = node.localName;
        if (!valid.test(tag)) break;
        const tail = path ? ' > ' + path : '';
        const choices = [
          tag,
          ...[...node.classList]
            .filter((name) => valid.test(name))
            .slice(0, 4)
            .map((name) => tag + '.' + name),
        ];
        if (valid.test(node.id)) choices.unshift('#' + node.id);
        for (const choice of choices) {
          const candidate = choice + tail;
          if (candidate.length <= 512 && document.querySelectorAll(candidate).length === 1) return candidate;
        }
        if (!node.parentElement) break;
        const siblings = [...node.parentElement.children].filter((item) => item.localName === tag);
        path = tag + (siblings.length > 1 ? ':nth-of-type(' + (siblings.indexOf(node) + 1) + ')' : '') + tail;
      }
    }

    return new Promise<PageResponse>((resolve) => {
      const controller = new AbortController();
      const box = document.createElement('div');
      box.style.cssText =
        'position:fixed;z-index:2147483647;pointer-events:none;outline:2px solid #1bb2a4;background:#1bb2a420';
      document.documentElement.append(box);
      const timer = setTimeout(cancel, 25_000);
      function finish(result: PageResponse) {
        clearTimeout(timer);
        controller.abort();
        box.remove();
        resolve(result);
      }
      function cancel() {
        finish(failure('Picker closed. Choose Pick to try again.'));
      }
      const options = { capture: true, signal: controller.signal };
      document.addEventListener('visibilitychange', cancel, options);
      window.addEventListener(
        'keydown',
        (event) => {
          if (event.key === 'Escape') cancel();
        },
        options,
      );
      window.addEventListener(
        'mousemove',
        (event) => {
          if (!eligible()) return cancel();
          if (!(event.target instanceof HTMLElement) || !visible(event.target)) {
            box.hidden = true;
            return;
          }
          box.hidden = false;
          const { x, y, width, height } = event.target.getBoundingClientRect();
          Object.assign(box.style, { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
        },
        options,
      );
      window.addEventListener(
        'click',
        (event) => {
          if (!event.isTrusted) return;
          event.stopImmediatePropagation();
          event.preventDefault();
          if (!eligible() || !(event.target instanceof HTMLElement) || !visible(event.target)) return cancel();
          box.remove();
          const value = selector(event.target);
          finish(
            value
              ? { kind: 'picked', selector: value, host: location.hostname }
              : failure('No unique selector. Try a surrounding element.'),
          );
        },
        options,
      );
    });
  }

  function meta(...names: string[]) {
    for (const name of names) {
      const value = document
        .querySelector<HTMLMetaElement>('meta[name="' + name + '" i],meta[property="' + name + '" i]')
        ?.content.trim();
      if (value && value.length <= 512) return value;
    }
    return '';
  }
  const parts: TextPart[] = [];
  let quote: Quote | null = null;
  let title = '';
  let author = '';

  if (command.kind === 'selection' || command.kind === 'find') {
    // Map one normalized text stream back to its DOM nodes. Wrapping a passage in spans,
    // moving it, or reflowing whitespace will not change its identity.
    const selection = window.getSelection();
    const range = command.kind === 'selection' && selection?.rangeCount === 1 ? selection.getRangeAt(0) : null;
    if (
      command.kind === 'selection' &&
      (!range || range.collapsed || !document.body.contains(range.commonAncestorContainer))
    )
      return failure('Select a passage in the page body first.');
    const spans: { node: Text; from: number; to: number }[] = [];
    let raw = '';
    let start = -1;
    let end = -1;
    let previousBlock: Element | null = null;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (node instanceof Element) {
          if (!visible(node)) return NodeFilter.FILTER_REJECT;
          return node.localName === 'br' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node instanceof HTMLBRElement) raw += ' ';
      if (!(node instanceof Text) || !node.length) continue;
      const block =
        node.parentElement?.closest('p,div,li,h1,h2,h3,h4,h5,h6,blockquote,pre,td,th,section,article') ?? null;
      if (previousBlock !== block && raw) raw += ' ';
      previousBlock = block;
      const from = raw.length;
      raw += node.data;
      if (raw.length > 1_000_000 || spans.length >= 40_000)
        return failure('This page is too large to anchor safely. Use a citation instead.');
      spans.push({ node, from, to: raw.length });
      if (range?.intersectsNode(node)) {
        const left = node === range.startContainer ? range.startOffset : 0;
        const right = node === range.endContainer ? range.endOffset : node.length;
        if (left >= right) continue;
        if (start < 0) start = from + left;
        end = from + right;
      }
    }
    const normalize = (value: string) => value.replace(/\s+/gu, ' ');
    if (command.kind === 'selection') {
      const exact = normalize(raw.slice(start, end)).trim();
      if (start < 0 || !exact) return failure('Select visible text outside form controls.');
      if (exact.length > 32_768) return failure('Select a shorter passage (up to 32,768 characters).');
      quote = {
        exact,
        prefix: normalize(raw.slice(0, start)).trimEnd().slice(-64),
        suffix: normalize(raw.slice(end)).trimStart().slice(0, 64),
      };
    } else {
      const { exact, prefix, suffix } = command.quote;
      const value = normalize(raw);
      let best = -1;
      let score = -1;
      let tied = false;
      let count = 0;
      if (!exact) return failure('No passage to locate.');
      for (let at = value.indexOf(exact); at !== -1; at = value.indexOf(exact, at + 1)) {
        if (++count > 2048) return failure('Too many matches. Try saving a longer passage.');
        const left = value.slice(Math.max(0, at - 65), at).trimEnd();
        const right = value.slice(at + exact.length, at + exact.length + 65).trimStart();
        const rank = Number(!!prefix && left.endsWith(prefix)) + Number(!!suffix && right.startsWith(suffix));
        if (rank > score) {
          best = at;
          score = rank;
          tied = false;
        } else if (score === rank) tied = true;
      }
      if (best < 0) return failure('This passage has changed or is missing. The saved text is intact.');
      if (tied) return failure('Several passages match. Use the saved text to check them on the page.');
      // Only map the two boundaries, without keeping an offset array for the entire page.
      let offset = 0;
      let space = false;
      for (let i = 0; i < raw.length; i++) {
        const blank = /\s/u.test(raw[i]!);
        if (!(blank && space)) {
          if (offset === best) start = i;
          if (offset === best + exact.length - 1) {
            end = i + 1;
            break;
          }
          offset++;
        }
        space = blank;
      }
      const first = spans.find(({ from, to }) => from <= start && start < to);
      const last = spans.find(({ from, to }) => from < end && end <= to);
      if (!first || !last || !selection) return failure('Unable to restore this passage.');
      const found = document.createRange();
      found.setStart(first.node, start - first.from);
      found.setEnd(last.node, end - last.from);
      selection.removeAllRanges();
      selection.addRange(found);
      first.node.parentElement?.scrollIntoView({ block: 'center' });
      const rect = found.getBoundingClientRect();
      window.scrollBy({ top: rect.top - innerHeight / 3 });
      return { kind: 'found', contextDiffers: score === 0 && !!(prefix || suffix) };
    }
  }

  if (command.kind === 'article' || command.kind === 'template') {
    const template = command.kind === 'template' ? command.template : null;
    if (template && template.host !== location.hostname) return failure('Open a page on ' + template.host + ' first.');
    function field(selector: string, label: string): Element {
      const matches = document.querySelectorAll(selector);
      if (matches.length !== 1 || !visible(matches[0]!) || !matches[0]!.checkVisibility({ checkOpacity: true }))
        throw Error('Choose one visible element for the ' + label + ' selector.');
      return matches[0]!;
    }

    let remaining = 250_000;
    let nodes = 0;
    const skip = 'nav,aside,footer,[role=navigation],[role=banner],[role=complementary]';
    function read(element: Element, depth: number, inline = false) {
      if (depth > 80 || ++nodes > 30_000) throw Error('Page too complex. Select a passage or use a narrower template.');
      if (!visible(element) || (!template && element.matches(skip))) return;
      const tag = element.localName;
      if (tag === 'br') {
        parts.push({ tag: 'br', text: '' });
        return;
      }
      const block = /^(p|section|div|article|main|figure|figcaption|tr|ul|ol|dl|h[1-6]|li|blockquote|pre|hr)$/.test(
        tag,
      );
      if (block && !inline) parts.push({ tag, text: '' });
      const format = /^(strong|b|em|i|code|a|pre)$/.test(tag);
      const start = parts.length;
      for (const node of element.childNodes) {
        if (node instanceof Text) {
          if ((remaining -= node.length) < 0 || parts.length >= 40_000)
            throw Error('Article too large. Select a passage or use a narrower template.');
          parts.push({ tag: 'text', text: node.data });
        } else if (node instanceof Element) read(node, depth + 1, inline || format);
      }
      if (format) {
        const text = parts
          .splice(start)
          .map((part) => part.text)
          .join('');
        const href = element instanceof HTMLAnchorElement && element.href.length <= 2048 ? element.href : '';
        if ((remaining -= href.length) < 0) throw Error('Article too large. Try a narrower template.');
        parts.push({ tag, text, ...(href ? { href } : {}) });
      }
      if (block && !inline) parts.push({ tag: 'end', text: '' });
    }

    try {
      function textField(selector: string, label: string) {
        read(field(selector, label), 0);
        return parts
          .splice(0)
          .map((part) => part.text)
          .join('')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 512);
      }
      if (template?.title) title = textField(template.title, 'title');
      if (template?.author) author = textField(template.author, 'author');
      const root = template
        ? field(template.body, 'body')
        : (document.querySelector('article, [itemprop=articleBody]') ??
          document.querySelector('main,[role=main]') ??
          document.body);
      read(root, 0);
      if (!parts.some((part) => part.text.trim()))
        return failure('No article text here. Select a passage or try a template.');
    } catch (error) {
      return failure(error instanceof Error ? error.message : 'Check the template selectors.');
    }
  }

  return {
    kind: 'reading',
    mode: command.kind,
    quote,
    parts,
    title: title || meta('citation_title', 'og:title') || document.title.trim().slice(0, 512) || location.hostname,
    author: author || meta('citation_author', 'author', 'article:author'),
    site: meta('og:site_name', 'citation_journal_title') || location.hostname,
    published: meta('citation_publication_date', 'article:published_time', 'date'),
    metadata: [meta('citation_doi'), meta('citation_isbn'), meta('book:isbn'), meta('dc.identifier')].filter(Boolean),
  };
}
