// SPDX-License-Identifier: Apache-2.0
import type { DocumentSnapshot } from './snapshot.ts';

export interface ConversationParticipant {
  id: string;
  kind: 'human' | 'agent' | 'tool' | 'unknown';
  displayName: string;
  subjectId?: string;
  role?: string;
}
export interface ConversationGeneration {
  modelSubjectId?: string;
  modelReleaseSubjectId?: string;
  applicationSubjectId?: string;
  sourceModelName?: string;
  reasoningEffort?: string;
  durationMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  provenance: 'imported' | 'declared';
}
export interface ConversationMessage {
  id: string;
  participantId: string;
  parentId?: string;
  replyTo?: string;
  body: DocumentSnapshot;
  createdAt?: string;
  generation?: ConversationGeneration;
  subjectIds?: string[];
  references?: {title:string; url:string}[];
  activities?: {title:string; detail?:string}[];
  attachments?: {title:string; url:string}[];
}
export interface Conversation {
  version: 'rezics-conversation-v1';
  title: string;
  description?: string;
  language?: string;
  source?: string;
  subjectIds?: string[];
  participants: ConversationParticipant[];
  messages: ConversationMessage[];
  forkOf?: {id:string; revisionId:string; messageId:string};
}
export interface ConversationSelection {
  messageIds: string[];
  anonymous: boolean;
  edited: boolean;
  title: string;
  replacements?: {find:string;replace:string}[];
}
export interface ConversationReceipt {
  id:string;
  revisionId:string;
  publicationId:string|null;
  publicId:string|null;
}
export interface ConversationDraft extends ConversationReceipt {conversation:Conversation}
export interface ConversationSummary {id:string;revisionId:string;title:string;messageCount:number}
export interface PublishedConversation {
  id:string;
  revisionId:string;
  conversation:Conversation;
  anonymous:boolean;
  edited:boolean;
  excerpt:boolean;
}
