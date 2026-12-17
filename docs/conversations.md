# Conversations

Content owns a Conversation. A researcher can import an exchange, preserve competing answers, publish selected turns under local aliases and cite the precise turn that changed the result. An independent reader can find responses by model, follow a reply and take a branch into a private draft. A recorded participant, a model, the importing client and the account responsible for publication have distinct identities. Messaging retains live membership and delivery. A private thread, invitation or URL grants no publication rights.

## Publication

Save a bounded private snapshot before sharing. Preview a selection against its exact head. Only selected turns and speakers enter the projection. Anonymous mode replaces human identities and local keys, removes private context, timestamps and unsafe metadata and requires review of the visible words. A missing parent never leads back into private history. Treat imports as claims. The publisher must have permission for the selected contributions. Keep the source and the responsible account private. Check current account and Subject eligibility on disclosure, including reverse lookup. A new save leaves published bytes alone. Explicit replacement or withdrawal makes older public links unavailable without redirecting a citation to changed words. A stale command must refresh and review again. Use the same idempotency key for an uncertain retry.

## Native contract

Use @rezics/document/conversation. All paths below are relative to /v1. Private base is /accounts/:accountId/conversations. Mutations use Idempotency-Key. IDs are UUIDs. Responses are direct JSON.

- POST base {conversation} creates a draft. PUT base/:id {expectedRevisionId,conversation} replaces it. GET base/:id reads it. All return ConversationDraft. GET base returns {items: ConversationSummary[], nextCursor: string|null} with optional cursor.
- POST base/:id/preview {expectedRevisionId,selection} returns {conversation,previewSha256}. POST base/:id/publish {expectedRevisionId,selection,previewSha256,expectedPublicationId,permissionConfirmed:true} returns ConversationReceipt. POST base/:id/withdraw {expectedPublicationId} returns ConversationReceipt. expectedPublicationId is null on first publish.
- GET /conversations/:id returns PublishedConversation. Optional revisionId must match the current public revision. GET /subjects/:subjectId/conversations accepts role=generatedBy|about|participant|application and cursor and returns {items: ConversationSummary[], nextCursor: string|null}. Public IDs differ from private IDs. Message anchors use #message-ID.

## Growth and acceptance

Bound each snapshot, participants, references, nested documents and turn count. One selected publication replaces a bounded set of role edges. Walk owner and Subject lists with indexed continuations. Treat private versus disclosed representation, stale previews, mismatched model types, erasure and ambiguous retries as separate acceptance cases. See [Content](goals/content.md).
