import { sampleImageFile } from '../../../../../fixtures/storybook/images';
import type { ConversationMedia } from '@rezics/conversation-export';
import { importConversation } from '@rezics/document/conversation-import';
import { strToU8, zipSync } from 'fflate';

// Both the synchronous archive picker and the saved notebook use the same attachment.
let chart: Uint8Array<ArrayBuffer>;
export async function prepareAttachment() {
  chart ??= new Uint8Array(await (await sampleImageFile('attachment.png')).arrayBuffer());
}

function chatTurn(role: 'user' | 'assistant', text: string, minute: number, parent?: string, image?: string) {
  return {
    parent,
    message: {
      author: { role },
      content: { content_type: 'text', parts: [text] },
      create_time: Date.UTC(2026, 4, 17, 10, minute) / 1000,
      metadata:
        role === 'assistant'
          ? {
              model_slug: 'gpt-4o',
              attachments: image ? [{ id: image }] : [],
              citations: [{ title: 'North Quay tide book · May', url: 'https://archive.example/tides/may' }],
            }
          : {},
    },
  };
}

const question = 'Did the ferry bell move earlier with the tide, or did the timetable change?';
const tideBook = {
  title: 'Tides and the missing ferry bell',
  current_node: 'check',
  mapping: {
    start: chatTurn('user', 'I found two timings for the North Quay bell. Can we compare the recordings?', 0),
    baseline: chatTurn(
      'assistant',
      'Mark the first audible strike on each track. Keep the station clock and the recorder clock separate.',
      1,
      'start',
    ),
    cause: chatTurn('user', question, 3, 'baseline'),
    drift: chatTurn(
      'assistant',
      'The shift might reflect clock drift. Compare the noon signal on both recordings before aligning the bells.',
      4,
      'cause',
      'file-drift',
    ),
    check: chatTurn(
      'assistant',
      'The early bell coincides with low water on both days. Look for a third crossing where low water falls after departure.',
      6,
      'cause',
    ),
  },
};

export function takeout() {
  const activity = {
    header: 'Gemini Apps',
    title: 'Prompted Is the east pier visible in the 1931 harbour panorama?',
    time: '2026-05-16T11:24:10Z',
  };
  return new File([JSON.stringify([activity])], 'My Activity.json');
}

export function sampleFiles(provider?: 'perplexity') {
  if (provider) {
    return [new File(['# Ferry schedules\n\nThe harbour office kept a separate log for market days.'], 'answer.md')];
  }
  const log = {
    title: 'Reading the ferry dispatch ledger',
    messages: [
      { role: 'user', content: 'The log has two times per crossing. How do I read the second?' },
      { role: 'assistant', content: 'Compare the column headings with the return trip. It may be an arrival time.' },
    ],
  };
  const archive = zipSync({
    'conversations-001.json': strToU8(JSON.stringify([tideBook, log])),
    'file-drift-chart.png': chart,
  });
  return [
    new File([Uint8Array.from(archive)], 'conversations.zip'),
    takeout(),
    new File(['{"title":'], 'damaged.json'),
  ];
}

function exchange(title: string, question: string, answer: string) {
  return importConversation(
    JSON.stringify({
      title,
      chat_messages: [
        { sender: 'human', name: 'Mina Park', text: question, created_at: '2026-05-18T14:10:03Z' },
        {
          sender: 'assistant',
          name: 'Claude',
          model: 'Claude Sonnet',
          text: answer,
          created_at: '2026-05-18T14:10:18Z',
        },
      ],
    }),
  );
}

const transects = ['North Quay', 'Bell Alley', 'Old ferry steps', 'Market slip', 'East breakwater'];
const observations = ['bell', 'chain', 'horn', 'whistle', 'crane', 'footsteps', 'shutter', 'surf', 'voices'];

export function archiveBranches() {
  const mapping: Record<string, ReturnType<typeof chatTurn>> = {
    request: chatTurn('user', 'Which sound marks the start of the morning crossing?', 0),
  };
  for (const [index, sound] of observations.entries()) {
    mapping[sound] = chatTurn(
      'assistant',
      'Use the first clear sound after the ferry leaves the quay. Mark the ' + sound + ' on the master reel.',
      index + 1,
      'request',
    );
  }
  return importConversation(JSON.stringify({ title: 'Comparing opening cues', mapping, current_node: 'bell' }));
}

export function fieldLog() {
  return transects.flatMap((place, site) =>
    observations.map((sound, index) => {
      const time = String(6 + site * 2).padStart(2, '0') + ':' + String(index * 6).padStart(2, '0');
      return exchange(
        place + ' · ' + sound + ' at ' + time,
        'Where should I index the ' + sound + ' in the ' + time + ' recording from ' + place + '?',
        'Mark the first clear onset. Keep ten seconds of room tone for the ' + place + ' sample.',
      );
    }),
  );
}

function research() {
  const messages = [
    {
      role: 'user',
      content: 'Draft a listening guide for the harbour recordings. Keep the original cue numbers.',
    },
    {
      role: 'assistant',
      model: 'Archive assistant',
      content: [
        '## The morning crossing',
        'Treat **audible events** and _catalogue labels_ as separate evidence.',
        '> Three bells, then the ropes drop. — Quay log, folio 8',
        '| Cue | Time | Sound |\n| --- | --- | --- |\n| A1 | 06:00 | Bell |\n| A2 | 06:08 | Chains |',
        '1. Audition the uncut reel.\n2. Match the [quay log](https://archive.example/log/8) to the first strike.',
        '```text\nA1  00:01:13.420  bell\nA2  00:09:11.000  chains\n```',
        'Keep the offset in seconds with \\( \\Delta t = t_{reel} - t_{clock} \\).',
      ].join('\n\n'),
    },
  ];
  const cues = [
    ['Chain rattle', 'Wait until the links hit the deck before placing the marker.'],
    ['Two distant calls', 'Mark the overlap and leave the speakers unidentified.'],
    ['Wooden gate', 'The low thud precedes the metal latch by a beat.'],
    ['Departure horn', 'Keep the attack and the echo in the same clip.'],
    ['Water at the steps', 'Record the sound level as the boat pulls away.'],
    ['Ticket booth', 'The shutter closes just before the crowd disperses.'],
    ['Street music', 'Note the tune as unidentified until a listener confirms it.'],
    ['Passing train', 'The rhythm comes from the bridge behind the quay.'],
    ['Rain on canvas', 'Keep this stretch as a possible transition between reels.'],
    ['Return crossing', 'Use the dockside clock to align the inbound boat.'],
    ['Evening whistle', 'The pitch drops as the boat turns toward the outer basin.'],
    ['Last ferry', 'The final bell fades into the sound of water. Leave the tail intact.'],
  ] as const;
  for (const [index, [label, note]] of cues.entries()) {
    const cue = 'B' + (index + 1);
    messages.push(
      { role: 'user', content: 'What should the guide say about ' + cue + ' · ' + label + '?' },
      { role: 'assistant', model: 'Archive assistant', content: '### ' + cue + ' · ' + label + '\n\n' + note },
    );
  }
  return importConversation(JSON.stringify({ title: 'A listening guide to the morning crossing', messages }));
}

export function notebook() {
  const media: ConversationMedia[] = [];
  const tides = importConversation(JSON.stringify(tideBook), (messageId) => {
    media.push({ messageId, name: 'media-1.png', file: new Blob([chart], { type: 'image/png' }) });
  });
  return {
    tides: { ...tides, media },
    schedule: exchange(
      'Market days and the first departure',
      question,
      'The timetable shows an extra market crossing on Fridays. Compare two Fridays before using tide height to explain the bell.',
    ),
    privateNote: exchange(
      'Mina Park · permission to use the oral history',
      'My notes for Mina Park include mina@example.org. What belongs in the public transcript?',
      'Use the agreed speaker label in the transcript. Keep the email and the signed release in the private finding aid.',
    ),
    guide: research(),
    translation: exchange(
      '渡し場の音 · Captions for the riverside walk',
      'Can I translate 渡し場 as “ferry terminal” in this oral history?',
      '“Ferry landing” better fits the wooden steps in the photograph. Preserve the original place name in the caption.',
    ),
  };
}
