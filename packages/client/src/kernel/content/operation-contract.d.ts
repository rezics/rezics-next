export type Operation = (Readonly<{ name: `operations/${string}`; metadata: OperationMetadata; }> & Readonly<{ done: false; response?: never; error?: never; }>) | (Readonly<{ name: `operations/${string}`; metadata: OperationMetadata; }> & Readonly<{ done: true; response: OperationResponse; error?: never; }>) | (Readonly<{ name: `operations/${string}`; metadata: OperationMetadata; }> & Readonly<{ done: true; error: Status; response?: never; }>);
export type OperationMetadata = { readonly type: 'content.author_erasure'; readonly threadId: string; readonly authorId: string; readonly processedPosts: OperationCount; readonly erasedRevisions: OperationCount; readonly steps: OperationCount; };
export type OperationResponse = { readonly processedPosts: OperationCount; readonly erasedRevisions: OperationCount; };
export type Status = { readonly code: number; readonly message: string; readonly details?: unknown[]; };
export type OperationCount = number;
