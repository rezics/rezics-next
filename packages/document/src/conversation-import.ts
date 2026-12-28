// SPDX-License-Identifier: Apache-2.0
import {
  parseConversation,
  type Conversation,
  type ConversationMessage,
  type ConversationParticipant,
} from './conversation.ts';
import { fromConversationMarkdown } from './markdown.ts';
import { fromPlainText } from './input.ts';
import { normalizeDocument, type DocumentNode, type DocumentSnapshot } from './snapshot.ts';

type Row = Record<string, unknown>;
type Speaker = Pick<ConversationParticipant, 'kind' | 'displayName'> & { key: string };
type Turn = {
  speaker: Speaker;
  text: string;
  parent?: string | undefined;
  reply?: string | undefined;
  timestamp?: unknown;
  model?: unknown;
  references?: { title: string; url: string }[] | undefined;
};
export type ConversationImport = { conversation: Conversation; warnings: string[]; currentId?: string };
type ArchiveFile = (messageId: string, fileId: string) => void;

function record(value: unknown): Row | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Row;
  return undefined;
}

function requiredRow(value: unknown): Row {
  const item = record(value);
  if (!item) throw new TypeError('Expected a conversation object.');
  return item;
}

function label(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  return undefined;
}

function isoInstant(value: unknown): string | undefined {
  const millis =
    typeof value === 'number'
      ? value * 1000
      : typeof value === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(value)
        ? Date.parse(value)
        : NaN;
  if (Number.isFinite(millis) && Math.abs(millis) <= 8.64e15) return new Date(millis).toISOString();
  return undefined;
}

function webLink(raw: unknown): string | undefined {
  if (typeof raw !== 'string' || raw.length > 2048 || !/^https?:\/\//i.test(raw)) return undefined;
  try {
    const url = new URL(raw);
    if (!url.username && !url.password) return raw;
  } catch {
    return undefined;
  }
  return undefined;
}

// Document-generated IDs are fresh per edit. Import retries need the same serialized bytes.
function stableBody(body: DocumentSnapshot): DocumentSnapshot {
  let index = 0;
  const visit = (node: DocumentNode): DocumentNode => {
    if (node.type === 'image' || node.marks?.some((mark) => mark.type === 'link' && !webLink(mark.attrs?.href)))
      throw new TypeError('Unsupported rich text link.');
    return {
      ...node,
      ...(node.attrs?.id ? { attrs: { ...node.attrs, id: 'b' + ++index } } : {}),
      ...(node.content ? { content: node.content.map(visit) } : {}),
    };
  };
  return normalizeDocument({ ...body, doc: visit(body.doc) });
}

class Transcript {
  private readonly identities = new Map<string, ConversationParticipant>();
  private readonly warnings = new Set<string>();
  private readonly messages: ConversationMessage[] = [];
  private bytes = 0;

  constructor(
    private readonly source: string,
    private readonly title: string,
  ) {}

  warn(message: string) {
    this.warnings.add(message);
  }

  last() {
    return this.messages.at(-1)?.id;
  }

  private body(text: string) {
    if (text.length > 2 * 1024 * 1024 || (text.match(/[\r\n]/g)?.length ?? 0) > 20000)
      throw new RangeError('Choose a shorter message.');
    if (this.source !== 'Telegram' && this.source !== 'Discord') {
      try {
        return stableBody(fromConversationMarkdown(text));
      } catch {
        this.warn('Some formatting or media was preserved as literal text.');
      }
    }
    return stableBody(fromPlainText(text));
  }

  add(turn: Turn): string {
    if (this.messages.length >= 2000) throw new RangeError('Choose at most 2,000 messages.');
    const { speaker, parent, reply, references } = turn;
    let participant = this.identities.get(speaker.key);
    if (!participant) {
      if (this.identities.size >= 128) throw new RangeError('Choose at most 128 speakers.');
      participant = { id: 'p' + (this.identities.size + 1), kind: speaker.kind, displayName: speaker.displayName };
      this.identities.set(speaker.key, participant);
    }
    const createdAt = isoInstant(turn.timestamp);
    const model = label(turn.model);
    if (participant.kind === 'agent' && !model)
      this.warn('Some answers have no recorded model. Do not infer one from the app or another answer.');
    const message: ConversationMessage = {
      id: 'm' + (this.messages.length + 1),
      participantId: participant.id,
      body: this.body(turn.text),
      ...(parent ? { parentId: parent } : {}),
      ...(reply ? { replyTo: reply } : {}),
      ...(createdAt ? { createdAt } : {}),
      ...(references?.length ? { references } : {}),
      ...(model && participant.kind === 'agent'
        ? { generation: { sourceModelName: model, provenance: 'imported' } }
        : {}),
    };
    this.bytes += new TextEncoder().encode(JSON.stringify(message)).length;
    if (this.bytes > 2 * 1024 * 1024) throw new RangeError('Select a shorter conversation.');
    this.messages.push(message);
    return message.id;
  }

  finish(): ConversationImport {
    if (!this.messages.length) throw new TypeError('No visible text messages to import.');
    const conversation = parseConversation({
      version: 'rezics-conversation-v1',
      title: this.title,
      source: this.source,
      participants: [...this.identities.values()],
      messages: this.messages,
    });
    return { conversation, warnings: [...this.warnings] };
  }
}

function partsText(parts: unknown, chat: Transcript): string {
  if (typeof parts === 'string') return parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .flatMap((part) => {
      if (typeof part === 'string') return [part];
      const item = record(part);
      if (item && ['text', 'input_text', 'output_text'].includes(String(item.type)) && typeof item.text === 'string')
        return [item.text];
      chat.warn('Non-text content, tool output or private reasoning was omitted.');
      return [];
    })
    .join('\n');
}

function citations(metadata: Row, chat: Transcript) {
  const links = new Map<string, string>();
  for (const source of [metadata.citations, metadata.content_references]) {
    if (!Array.isArray(source)) continue;
    for (const item of source) {
      const data = record(record(item)?.metadata) ?? record(item);
      const entries = Array.isArray(data?.items) ? data.items : [data];
      for (const entry of entries) {
        const ref = record(entry);
        const url = webLink(ref?.url);
        if (!url || links.size >= 32) {
          chat.warn('Some citations could not be imported.');
          continue;
        }
        const title = label(ref?.title) ?? new URL(url).hostname;
        links.set(url, title.slice(0, 512).replace(/[\uD800-\uDBFF]$/u, ''));
      }
    }
  }
  return Array.from(links, ([url, title]) => ({ url, title }));
}

// Walk by parent edges, independent of mapping insertion order. Invisible nodes transmit
// ancestry only. Avoid turning two alternate answers into a single linear transcript.
function mappedTranscript(
  chat: Transcript,
  mapping: Row,
  selected: unknown,
  append: (message: Row, parent: string | undefined) => string | undefined,
) {
  const resolved = new Map<string, string | undefined>();
  const visiting = new Set<string>();
  const ids = Object.keys(mapping);
  if (ids.length > 10000) throw new RangeError('Too many source nodes.');
  for (const start of ids) {
    let next: string | undefined = start;
    const chain: string[] = [];
    while (next && !resolved.has(next)) {
      if (visiting.has(next)) throw new TypeError('Cycle in conversation parents.');
      if (!Object.hasOwn(mapping, next)) throw new TypeError('Missing conversation parent.');
      visiting.add(next);
      chain.push(next);
      next = label(requiredRow(mapping[next]).parent);
    }
    let parent = next ? resolved.get(next) : undefined;
    while (chain.length) {
      const id = chain.pop()!;
      visiting.delete(id);
      const message = record(requiredRow(mapping[id]).message);
      if (message) parent = append(message, parent);
      resolved.set(id, parent);
    }
  }
  const result = chat.finish();
  const current = label(selected);
  if (current) {
    const currentId = resolved.get(current);
    if (currentId) result.currentId = currentId;
    else result.warnings.push('The current branch could not be identified.');
  }
  return result;
}

export const skippedWritingBlocks =
  'ChatGPT writing blocks were skipped. Check your saved draft before quoting a reply.';

function hasWritingBlockText(blocks: unknown) {
  const hasText = (block: unknown) => {
    const content = record(block)?.content;
    return typeof content === 'string' && /\S/.test(content);
  };
  return Array.isArray(blocks) ? blocks.some(hasText) : hasText(blocks);
}

function chatGpt(root: Row, mapping: Row, file?: ArchiveFile) {
  const chat = new Transcript('ChatGPT', label(root.title) ?? 'ChatGPT');
  return mappedTranscript(chat, mapping, root.current_node, (message, parent) => {
    const metadata = record(message.metadata) ?? {};
    const role = record(message.author)?.role;
    const content = record(message.content);
    if (
      (role === 'user' || role === 'assistant') &&
      !metadata.is_visually_hidden_from_conversation &&
      (!message.recipient || message.recipient === 'all') &&
      (!message.channel || message.channel === 'final') &&
      (content?.content_type === 'text' || content?.content_type === 'multimodal_text')
    ) {
      if (role === 'assistant' && hasWritingBlockText(metadata.writing_blocks)) chat.warn(skippedWritingBlocks);
      const text = partsText(content.parts, chat);
      const files = new Set<string>();
      for (const item of Array.isArray(metadata.attachments) ? metadata.attachments : []) {
        const id = label(record(item)?.id);
        if (id) files.add(id);
      }
      for (const part of Array.isArray(content.parts) ? content.parts : []) {
        const data = record(part);
        if (data?.content_type === 'image_asset_pointer' || data?.content_type === 'audio_asset_pointer') {
          const id = label(data.asset_pointer)?.match(/^(?:file-service|sediment):\/\/([^/]+)$/)?.[1];
          if (id) files.add(id);
        }
      }
      if (text.trim() || files.size) {
        const speaker: Speaker =
          role === 'user'
            ? { key: 'user', kind: 'human', displayName: 'User' }
            : { key: 'assistant', kind: 'agent', displayName: 'ChatGPT' };
        parent = chat.add({
          speaker,
          text: text.trim() ? text : '[Attachment]',
          parent,
          model: metadata.model_slug,
          timestamp: message.create_time,
          references: citations(metadata, chat),
        });
        for (const id of files) file?.(parent, id);
      } else chat.warn('Empty or unsupported messages were omitted.');
      if (Array.isArray(metadata.attachments) && metadata.attachments.length)
        chat.warn('Source files are excluded from the conversation record.');
    } else chat.warn('Hidden context, tools or unsupported messages were omitted.');
    return parent;
  });
}

function deepSeek(root: Row, mapping: Row) {
  const chat = new Transcript('DeepSeek', label(root.title) ?? 'DeepSeek');
  return mappedTranscript(chat, mapping, root.current_node, (message, parent) => {
    if (!Array.isArray(message.fragments) || record(message.metadata)?.is_visually_hidden_from_conversation) {
      chat.warn('Hidden context or unsupported messages were omitted.');
      return parent;
    }
    // One node may hold both a prompt and its answer. Descendants
    // continue the final visible fragment, even if reasoning follows it.
    const turns: { role: 'REQUEST' | 'RESPONSE'; parts: string[] }[] = [];
    for (const raw of message.fragments) {
      const fragment = record(raw);
      const role = fragment?.type;
      if ((role !== 'REQUEST' && role !== 'RESPONSE') || typeof fragment?.content !== 'string') {
        chat.warn('Reasoning and unsupported fragments were omitted.');
        continue;
      }
      const last = turns.at(-1);
      if (last?.role === role) last.parts.push(fragment.content);
      else turns.push({ role, parts: [fragment.content] });
    }
    for (const { role, parts } of turns) {
      const text = parts.join('\n');
      if (!text.trim()) continue;
      const speaker: Speaker =
        role === 'REQUEST'
          ? { key: role, kind: 'human', displayName: 'User' }
          : { key: role, kind: 'agent', displayName: 'DeepSeek' };
      parent = chat.add({ speaker, text, parent, timestamp: message.inserted_at, model: message.model });
    }
    return parent;
  });
}

function grok(meta: Row, responses: unknown[]) {
  const chat = new Transcript('Grok', label(meta.title) ?? 'Grok');
  if (responses.length > 10000) throw new RangeError('Too many source responses.');
  const mapping: Row = Object.create(null);
  for (const raw of responses) {
    const response = requiredRow(requiredRow(raw).response);
    const id = label(response._id);
    if (!id || Object.hasOwn(mapping, id)) throw new TypeError('Missing or duplicate Grok response ID.');
    mapping[id] = { parent: response.parent_response_id, message: response };
  }
  return mappedTranscript(chat, mapping, meta.leaf_response_id, (response, parent) => {
    const sender = label(response.sender)?.toLowerCase();
    if (
      (sender !== 'human' && sender !== 'assistant') ||
      typeof response.message !== 'string' ||
      !response.message.trim()
    ) {
      chat.warn('Tools and empty or unsupported responses were omitted.');
      return parent;
    }
    if (
      [
        response.thinking_trace,
        response.agent_thinking_traces,
        response.steps,
        response.file_attachments,
        response.generated_image_urls,
      ].some((value) => (Array.isArray(value) ? value.length > 0 : Boolean(value)))
    )
      chat.warn('Reasoning, tool context or files were omitted.');
    const speaker: Speaker =
      sender === 'human'
        ? { key: sender, kind: 'human', displayName: 'User' }
        : { key: sender, kind: 'agent', displayName: 'Grok' };
    const date = record(response.create_time)?.$date;
    const millis = record(date)?.$numberLong;
    const timestamp =
      typeof millis === 'number' || (typeof millis === 'string' && /^-?\d+$/.test(millis))
        ? Number(millis) / 1000
        : (date ?? response.create_time);
    const cited = response.cited_web_search_results;
    const results = Array.isArray(cited) && cited.length ? cited : response.web_search_results;
    return chat.add({
      speaker,
      text: response.message,
      parent,
      timestamp,
      model: response.model,
      references: sender === 'assistant' ? citations({ citations: results }, chat) : undefined,
    });
  });
}

function agentTranscript(root: Row, claude: boolean, rows: unknown[]) {
  const source = claude ? 'Claude' : 'Chat completion';
  const chat = new Transcript(source, label(root.title) ?? label(root.name) ?? source);
  for (const raw of rows) {
    const item = requiredRow(raw);
    const role = claude ? item.sender : item.role;
    if (role !== 'assistant' && role !== 'user' && role !== 'human') {
      chat.warn('System, tool or unsupported messages were omitted.');
      continue;
    }
    const text = partsText(item.content, chat) || (claude && typeof item.text === 'string' ? item.text : '');
    if (item.tool_calls || (Array.isArray(item.attachments) && item.attachments.length))
      chat.warn('Tools or attachments were omitted.');
    if (!text.trim()) {
      chat.warn('Empty or unsupported messages were omitted.');
      continue;
    }
    const agent = role === 'assistant';
    const name = label(item.name) ?? (agent ? (claude ? 'Claude' : 'Assistant') : 'User');
    const speaker: Speaker = { key: role + ':' + name, kind: agent ? 'agent' : 'human', displayName: name };
    chat.add({ speaker, text, parent: chat.last(), timestamp: item.created_at, model: item.model });
  }
  return chat.finish();
}

function gemini(root: Row, rows: unknown[]) {
  const chat = new Transcript('Gemini', label(root.title) ?? 'Gemini');
  for (const row of rows) {
    const item = requiredRow(row);
    const role = item.role;
    if ((role !== 'user' && role !== 'model') || !Array.isArray(item.parts)) {
      chat.warn('System or unsupported messages were omitted.');
      continue;
    }
    const text = item.parts
      .flatMap((raw) => {
        const part = record(raw);
        if (part && !part.thought && typeof part.text === 'string') return [part.text];
        chat.warn('Tools, non-text content or private reasoning was omitted.');
        return [];
      })
      .join('\n');
    if (!text.trim()) continue;
    const speaker: Speaker =
      role === 'user'
        ? { key: role, kind: 'human', displayName: 'User' }
        : { key: role, kind: 'agent', displayName: 'Gemini' };
    chat.add({ speaker, text, parent: chat.last(), model: item.modelVersion, timestamp: item.time });
  }
  return chat.finish();
}

// Only import selected, visible message events. Never include tool arguments,
// environment metadata, reasoning records or arbitrary private session fields.
function codex(text: string) {
  const chat = new Transcript('Codex', 'Codex');
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const event = requiredRow(JSON.parse(line));
    const payload = record(event.payload);
    const role = payload?.role;
    if (
      event.type !== 'response_item' ||
      payload?.type !== 'message' ||
      (role !== 'user' && role !== 'assistant') ||
      (payload.phase && payload.phase !== 'final_answer')
    ) {
      chat.warn('Only user and assistant response messages were imported.');
      continue;
    }
    const text = partsText(payload.content, chat);
    if (
      !text.trim() ||
      /^\s*<(?:environment_context|permissions instructions|codex_internal_context)>/.test(text) ||
      text.startsWith('# AGENTS.md instructions for ')
    ) {
      chat.warn('Session context or unsupported content was omitted.');
      continue;
    }
    const speaker: Speaker =
      role === 'user'
        ? { key: role, kind: 'human', displayName: 'User' }
        : { key: role, kind: 'agent', displayName: 'Codex' };
    chat.add({ speaker, text, parent: chat.last(), timestamp: event.timestamp, model: payload.model });
  }
  return chat.finish();
}

function groupChat(root: Row, rows: unknown[], telegram: boolean) {
  const source = telegram ? 'Telegram' : 'Discord';
  const chat = new Transcript(source, label(record(root.channel)?.name) ?? label(root.name) ?? source);
  const ids = new Map<string, string>();
  for (const raw of rows) {
    const item = requiredRow(raw);
    const author = record(item.author);
    if (
      telegram
        ? item.type !== 'message'
        : !author || !['Default', 'Reply', 0, 19].includes(item.type as string | number)
    ) {
      chat.warn('Service events were omitted.');
      continue;
    }
    const id = label(item.id) ?? (Number.isSafeInteger(item.id) ? String(item.id) : undefined);
    if (!id || ids.has(id)) throw new TypeError('Missing or duplicate group message ID.');
    const text =
      Array.isArray(item.text) && telegram
        ? item.text.map((part) => (typeof part === 'string' ? part : labelPart(part))).join('')
        : telegram
          ? item.text
          : item.content;
    if (item.file || item.photo || (Array.isArray(item.attachments) && item.attachments.length))
      chat.warn('Source files were omitted.');
    if (typeof text !== 'string' || !text.trim()) {
      chat.warn('Empty or unsupported messages were omitted.');
      continue;
    }
    const key = label(telegram ? item.from_id : author?.id);
    const displayName = label(telegram ? item.from : author?.name) ?? 'Unknown';
    const speaker: Speaker = {
      key: key ? 'speaker:' + key : 'unknown:' + id,
      kind: !key ? 'unknown' : author?.isBot === true || author?.bot === true ? 'agent' : 'human',
      displayName,
    };
    const target = telegram ? item.reply_to_message_id : record(item.reference)?.messageId;
    const reply = ids.get(String(target));
    if (target != null && !reply) chat.warn('A reply target was unavailable.');
    const timestamp = telegram ? (label(item.date_unixtime) ? Number(item.date_unixtime) : item.date) : item.timestamp;
    ids.set(id, chat.add({ speaker, text, parent: chat.last(), reply, timestamp }));
  }
  return chat.finish();
}

function labelPart(part: unknown) {
  const text = record(part)?.text;
  if (typeof text !== 'string') throw new TypeError('Invalid Telegram text entity.');
  return text;
}

function markdownTranscript(text: string) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const title = /^#\s+(.+)$/.exec(lines[0]!)?.[1]?.trim();
  if (title) lines.shift();
  const chat = new Transcript('Markdown', title ?? 'Conversation');
  let speaker: Speaker | undefined;
  let fence: string | undefined;
  let linesOfTurn: string[] = [];
  function flush() {
    if (!speaker) return;
    const text = linesOfTurn.join('\n');
    if (!text.trim()) throw new TypeError('Missing text under a speaker heading.');
    chat.add({ speaker, text, parent: chat.last() });
    linesOfTurn = [];
  }
  for (const line of lines) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence) && line.trim() === marker) fence = undefined;
    }
    const match = !fence && /^## +(User|Assistant|Human|Agent)(?: +(.+?))? *$/i.exec(line);
    if (match) {
      flush();
      const agent = /^(assistant|agent)$/i.test(match[1]!);
      const name = match[2]?.trim() || match[1]!;
      speaker = { key: (agent ? 'agent:' : 'human:') + name, displayName: name, kind: agent ? 'agent' : 'human' };
    } else if (speaker) linesOfTurn.push(line);
    else if (line.trim()) throw new TypeError('Use ## User and ## Assistant headings, optionally followed by a name.');
  }
  flush();
  return chat.finish();
}

/** Explicitly attributed answer. Markdown headings never imply another speaker. */
export function importPerplexityAnswer(markdown: string): ConversationImport {
  const text = markdown.trim();
  if (!text) throw new TypeError('Select a nonempty Markdown answer.');
  const heading = /^#\s+([^\r\n]+)/.exec(text)?.[1]?.trim();
  const chat = new Transcript('Perplexity', heading && heading.length <= 512 ? heading : 'Perplexity');
  chat.add({ speaker: { key: 'assistant', kind: 'agent', displayName: 'Perplexity' }, text });
  chat.warn('Perplexity attribution was supplied by the importer. Check the answer before sharing.');
  return chat.finish();
}

/** Parse one user-selected conversation. No network, filesystem or account access. */
export function importConversation(input: string, archiveFile?: ArchiveFile): ConversationImport {
  if (input.length > 8 * 1024 * 1024 || new TextEncoder().encode(input).length > 8 * 1024 * 1024)
    throw new RangeError('Select one conversation under 8 MiB.');
  const text = input.trim();
  if (text.startsWith('#')) return markdownTranscript(text);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    if (text.startsWith('{') && text.includes('\n')) {
      try {
        return codex(text);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }
    throw new TypeError('Expected a conversation export or speaker Markdown.');
  }
  if (Array.isArray(value)) {
    if (value.length !== 1) throw new TypeError('Choose exactly one conversation from your export.');
    value = value[0];
  }
  const root = requiredRow(value);
  if (root.version === 'rezics-conversation-v1') return { conversation: parseConversation(root), warnings: [] };
  const mapping = record(root.mapping);
  if (mapping) {
    const deep = Object.values(mapping).some((node) => Array.isArray(record(record(node)?.message)?.fragments));
    return deep ? deepSeek(root, mapping) : chatGpt(root, mapping, archiveFile);
  }
  const entry =
    Array.isArray(root.conversations) && root.conversations.length === 1 ? requiredRow(root.conversations[0]) : root;
  const meta = record(entry.conversation);
  if (meta && Array.isArray(entry.responses)) return grok(meta, entry.responses);
  if (Array.isArray(root.contents)) return gemini(root, root.contents);
  if (root.type === 'response_item') return codex(text);
  if (Array.isArray(root.chat_messages)) return agentTranscript(root, true, root.chat_messages);
  if (Array.isArray(root.messages)) {
    const sample = requiredRow(root.messages[0]);
    if ('from_id' in sample || sample.type === 'service' || sample.type === 'message')
      return groupChat(root, root.messages, true);
    if ('author' in sample) return groupChat(root, root.messages, false);
    if ('role' in sample) return agentTranscript(root, false, root.messages);
  }
  throw new TypeError('Unsupported conversation export.');
}
