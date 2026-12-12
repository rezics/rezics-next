const frameSelector = '[data-slot="post-reading-frame"]';
const bodySelector = '.post-reading-document[data-slot="document-body"]';
const prose = 'p,h1,h2,h3,h4,h5,h6,blockquote,ul,ol,li,strong,b,em,i,u,s,del,sub,sup,code,span,br';
const excluded = [
  '[hidden]',
  '[inert]',
  '[aria-hidden="true" i]',
  '[contenteditable]',
  'form',
  'input',
  'textarea',
  'select',
  'button',
  '[role="textbox"]',
  '[data-document-component]',
  '.sr-only',
  '.document-spoiler',
  '.document-spoiler-revealed',
].join(',');

type Notify = (selected: boolean) => void;
type Subscribe = (frame: HTMLElement, notify: Notify) => () => void;
const subscriptions = new WeakMap<Document, Subscribe>();

/** Only the old and new frame need notification, even on long thread pages. */
function selectionHub(document: Document): Subscribe {
  const frames = new Map<HTMLElement, Notify>();
  let previous: Notify | undefined;
  function change() {
    const selection = document.getSelection();
    const owner = selection?.anchorNode?.parentElement?.closest<HTMLElement>(frameSelector);
    const next = owner && !selection?.isCollapsed ? frames.get(owner) : undefined;
    if (previous && previous !== next) previous(false);
    previous = next;
    next?.(true);
  }
  document.addEventListener('selectionchange', change);
  return (frame, notify) => {
    frames.set(frame, notify);
    return () => {
      if (previous === notify) previous = undefined;
      frames.delete(frame);
      if (!frames.size) {
        document.removeEventListener('selectionchange', change);
        subscriptions.delete(document);
      }
    };
  };
}

export function subscribePostSelection(frame: HTMLElement, notify: Notify) {
  const document = frame.ownerDocument;
  const subscribe = subscriptions.get(document) ?? selectionHub(document);
  subscriptions.set(document, subscribe);
  return subscribe(frame, notify);
}

function visible(element: Element) {
  if (element.matches(excluded)) return false;
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  return (
    style &&
    style.display !== 'none' &&
    style.visibility === 'visible' &&
    style.opacity !== '0' &&
    style.contentVisibility !== 'hidden' &&
    style.userSelect !== 'none'
  );
}

function allowed(element: Element) {
  return (
    element.matches(prose) &&
    !element.matches('[role],[data-slot],[tabindex]:not(h1,h2,h3,h4,h5,h6)') &&
    visible(element)
  );
}

export type PostQuote = Readonly<{ text: string; range: Range }>;

function selectionRange(frame: HTMLElement) {
  const document = frame.ownerDocument;
  const selection = document.getSelection();
  if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) return null;
  if (document.activeElement?.closest('input,textarea,select,[contenteditable],[role="textbox"]')) return null;
  return selection.getRangeAt(0);
}

export function selectedPostQuote(frame: HTMLElement, postId: string): string | null {
  const range = selectionRange(frame);
  return range && readQuote(frame, postId, range);
}

export function capturePostQuote(frame: HTMLElement, postId: string): PostQuote | null {
  const range = selectionRange(frame);
  const text = range && readQuote(frame, postId, range);
  return range && text ? { text, range: range.cloneRange() } : null;
}

/** Focusing a manual copy field can collapse the browser selection. Its source must still be readable. */
export function quoteIsCurrent(frame: HTMLElement, postId: string, quote: PostQuote, requireSelection: boolean) {
  const { range, text } = quote;
  if (requireSelection) {
    const selected = selectionRange(frame);
    if (
      !selected ||
      selected.startContainer !== range.startContainer ||
      selected.startOffset !== range.startOffset ||
      selected.endContainer !== range.endContainer ||
      selected.endOffset !== range.endOffset
    )
      return false;
  }
  return readQuote(frame, postId, range) === text;
}

/** Walk only the selected interval. Never stringify the selection, including its skipped descendants. */
function readQuote(frame: HTMLElement, postId: string, range: Range): string | null {
  if (!frame.isConnected || frame.id !== `post-${postId}` || range.collapsed) return null;
  const document = frame.ownerDocument;
  const start = range.startContainer;
  const end = range.endContainer;
  if (start.nodeType !== Node.TEXT_NODE || end.nodeType !== Node.TEXT_NODE) return null;
  const body = start.parentElement?.closest(bodySelector);
  if (
    !body ||
    end.parentElement?.closest(bodySelector) !== body ||
    body.closest(frameSelector) !== frame ||
    !body.matches('[data-slot="post-reading-frame"] > article > [data-slot="post-reading-body"] > .post-reading-body > *')
  )
    return null;

  // The walker starts inside any wrappers around the first text node. Check those separately.
  for (let parent: Element | null = body; parent; parent = parent.parentElement) {
    if (!visible(parent)) return null;
  }
  for (let parent = start.parentElement; parent && parent !== body; parent = parent.parentElement) {
    if (!allowed(parent)) return null;
  }

  const walker = document.createTreeWalker(body);
  walker.currentNode = start;
  let text = '';
  for (let remaining = 128; remaining > 0; remaining--) {
    const node = walker.currentNode;
    if (node instanceof Element) {
      if (!allowed(node)) return null;
      if (node.matches('br,p,h1,h2,h3,h4,h5,h6')) text += '\n';
    } else if (node instanceof Text) {
      if (!node.parentElement?.closest('p,h1,h2,h3,h4,h5,h6')) return null;
      const from = node === start ? range.startOffset : 0;
      const to = node === end ? range.endOffset : node.length;
      if (text.length + to - from > 1024) return null;
      text += node.substringData(from, to - from);
      if (node === end) return text.trim() && range.getClientRects().length ? text : null;
    } else if (node.nodeType !== Node.COMMENT_NODE) return null;
    if (!walker.nextNode()) break;
  }
  return null;
}
