import { documentVersion, type DocumentSnapshot } from '@rezics/document';

export const ruleRef = {
  postId: '0192f3a0-6c1e-7b2a-9d4e-000000000701',
  revisionId: '0192f3a0-6c1e-7b2a-9d4e-000000000702',
  blockId: 'commercial-links',
};
export const rulesPath = `/v1/posts/${ruleRef.postId}/revisions/${ruleRef.revisionId}`;

const body: DocumentSnapshot = {
  version: documentVersion,
  profile: 'text',
  doc: {
    type: 'doc',
    content: [
      {
        type: 'heading',
        attrs: { level: 2, id: 'book-links' },
        content: [{ type: 'text', text: 'Links in discussions' }],
      },
      {
        type: 'paragraph',
        attrs: { id: 'book-detail' },
        content: [{ type: 'text', text: 'Link to the original publisher when citing an edition.' }],
      },
      {
        type: 'heading',
        attrs: { level: 2, id: ruleRef.blockId },
        content: [{ type: 'text', text: 'Links in discussions' }],
      },
      {
        type: 'paragraph',
        attrs: { id: 'commercial-detail' },
        content: [
          { type: 'text', text: 'Keep advertisements and store invitations out of reading group discussions.' },
        ],
      },
      {
        type: 'heading',
        attrs: { level: 2, id: 'disclosure' },
        content: [{ type: 'text', text: 'Disclose your relationship to a featured book' }],
      },
      {
        type: 'paragraph',
        attrs: { id: 'disclosure-detail' },
        content: [
          {
            type: 'text',
            text: 'If you wrote, edited or published a book you recommend, identify your role near the first mention. Tell readers if you received a review copy, were paid to post a review or earn a commission from purchases. Include the disclosure in the discussion even when the same information appears on your profile.',
          },
        ],
      },
    ],
  },
};
export const rulesRevision = {
  post: {
    id: ruleRef.postId,
    revisionId: ruleRef.revisionId,
    visibility: 'published',
    availability: 'available',
    body,
  },
};
