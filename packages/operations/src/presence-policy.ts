import type { PresenceTopic, PresencePreferences } from './presence.ts';

export function defaultPresencePreferences(): PresencePreferences {
  return {
    visibility: 'mutual',
    replying: true,
    editing: true,
    typing: true,
    statistics: true,
    invisible: false,
    hiddenAccountIds: [],
  };
}

/** One visible discussion window or one conversation. Keep profile and Realm
 * decorations independent, with enough room to follow both Post operations. */
export function selectPresenceTopics(topics: readonly PresenceTopic[]) {
  const selected: PresenceTopic[] = [];
  let thread: string | undefined;
  let conversation = false;
  let profiles = 0,
    realms = 0;
  const posts = new Set<string>();
  for (const topic of topics) {
    if (selected.length === 49) break;
    if ('threadId' in topic) {
      if (conversation || (thread && topic.threadId !== thread)) continue;
      thread = topic.threadId;
      const post =
        topic.kind === 'thread.replying' ? topic.parentId : topic.kind === 'post.editing' ? topic.postId : undefined;
      if (post) {
        if (posts.size >= 21 && !posts.has(post)) continue;
        posts.add(post);
      }
    } else if (topic.kind === 'conversation.typing') {
      if (thread || conversation) continue;
      conversation = true;
    } else if (topic.kind === 'realm.active') {
      if (realms++ >= 1) continue;
    } else if (profiles++ >= 4) continue;
    selected.push(topic);
  }
  return selected;
}
