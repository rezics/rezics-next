import type { DocumentNode } from '@rezics/document';
import { createNativeContentAdapter } from '@rezics/narrata/content/native';
import { createReader, type BookView, type HistoryView, type Interaction } from '@rezics/narrata/reader';
import type { NarrataLanguage } from './book';

const scenes = {
  signal: {
    title: { en: 'The signal desk at high tide', 'zh-Hans': '涨潮时的信号台' },
    body: {
      en: 'The harbor has gone dark. One lantern still burns inside the signal room, beside two charts that disagree about the eastern channel.',
      'zh-Hans': '港口陷入黑暗。信号室里只剩一盏灯，灯旁两张海图对东航道的标记并不一致。',
    },
  },
  ledger: {
    title: { en: 'The storm ledger', 'zh-Hans': '风暴日志' },
    body: {
      en: 'The tidekeeper wrote the correction in the margin. The lower bell leads to the deep channel, but only while the breakers hide the outer buoy.',
      'zh-Hans': '潮汐记录员在页边写下了订正。浪花遮住外侧浮标时，低音钟会指引船只进入深水航道。',
    },
  },
  rail: {
    title: { en: 'The flooded rail switch', 'zh-Hans': '被淹没的铁轨道岔' },
    body: {
      en: 'The rescue wagon can still reach the quay. Its brake line is submerged, and the lantern crew needs your signal to change direction.',
      'zh-Hans': '救援车仍能开到码头，但制动管已经没入水中。提灯的船员在等你的信号，好让救援车掉头。',
    },
  },
  rescued: {
    title: { en: 'The harbor answered', 'zh-Hans': '港口回应了信号' },
    body: {
      en: 'Three boat horns answer together. The fleet reaches the channel as the last lantern disappears behind the rain.',
      'zh-Hans': '三艘船同时鸣笛回应。最后一盏灯消失在雨幕后方时，船队驶进了深水航道。',
    },
  },
  closed: {
    title: { en: 'The closed causeway', 'zh-Hans': '封闭的堤道' },
    body: {
      en: 'The quay is evacuated, but the fleet remains outside the harbor. At dawn, a fresh watch takes over.',
      'zh-Hans': '码头已经疏散，但船队仍留在港外。破晓时，新一班值守人员接替了你。',
    },
  },
};
type Scene = keyof typeof scenes;
type Localized = Readonly<Record<NarrataLanguage, string>>;
type Save = { scene: Scene; readLedger: boolean };
type Step = { id: string; parent: string | null; depth: number; save: Save };
const ref = (key: string) => ({ provider: 'storm-ledger', key });
const product = { id: 'harbor-lights', title: ref('book') };
const graph = { package: 'harbor-lights', graph: 'storm-ledger' };
const title = (scene: Scene) => ref(`title.${scene}`);
const segment = (scene: Scene) => ({ unit: ref(`body.${scene}`), first: 'passage', last: 'passage' });
const labels: Record<string, Localized> = {
  book: { en: 'Harbor Lights · The Storm Ledger', 'zh-Hans': '港湾灯火 · 风暴日志' },
  ledgers: { en: 'Read the storm ledger', 'zh-Hans': '阅读风暴日志' },
  rails: { en: 'Inspect the flooded rail switch', 'zh-Hans': '检查被淹没的道岔' },
  relay: { en: 'Relay the corrected course', 'zh-Hans': '发出订正后的航向' },
  return: { en: 'Return to the signal desk', 'zh-Hans': '返回信号台' },
  close: { en: 'Close the causeway for the night', 'zh-Hans': '封闭堤道至天亮' },
  correction: { en: 'The correct channel is recorded in the storm ledger.', 'zh-Hans': '正确的航道记录在风暴日志里。' },
};
const ending = (scene: Scene) => scene === 'rescued' || scene === 'closed';

function transitions(save: Save): { id: string; to: Scene; enabled: boolean }[] {
  if (save.scene === 'signal')
    return [
      { id: 'ledgers', to: 'ledger', enabled: true },
      { id: 'rails', to: 'rail', enabled: true },
      { id: 'relay', to: 'rescued', enabled: save.readLedger },
    ];
  if (save.scene === 'ledger' || save.scene === 'rail')
    return [
      { id: 'return', to: 'signal', enabled: true },
      { id: 'close', to: 'closed', enabled: true },
    ];
  return [];
}

export function openStormLedger(interrupted = false) {
  const steps: Step[] = [{ id: 'step-0', parent: null, depth: 0, save: { scene: 'signal', readLedger: false } }];
  let current = steps[0]!;
  let updated: Step | undefined;
  const book = {
    async inspect(): Promise<BookView> {
      const { id, save } = current;
      const { scene } = save;
      const interaction: Interaction = ending(scene)
        ? { kind: 'finished', outcome: scene, title: title(scene), body: segment(scene) }
        : {
            kind: 'choose',
            choice_point: `choice.${scene}`,
            graph,
            node: scene,
            min: 1,
            max: 1,
            args: {},
            options: transitions(save).map(({ id, enabled }) => ({
              id,
              enabled,
              outcome: 'branch',
              label: ref(id),
              ...(enabled ? {} : { reason: ref('correction') }),
            })),
          };
      const history: HistoryView[] = steps.map(({ id: stepId, parent, save, depth }) => ({
        id: stepId,
        parent,
        depth,
        current: stepId === id,
        finished: ending(save.scene),
        graph,
        node: save.scene,
        instance: 0,
        title: title(save.scene),
      }));
      const page: BookView['page'] = ending(scene)
        ? []
        : [
            { args: {}, role: 'title', commit: id, content: title(scene), node: scene, occurrence: 0 },
            { args: {}, role: 'body', commit: id, content: segment(scene), node: scene, occurrence: 1 },
          ];
      return {
        diagnostics: [],
        graphs: [],
        page,
        view: {
          artifact_id: 'storm-ledger-preview',
          cursor: id,
          execution: 'storm-ledger-preview',
          depth: history.find((step) => step.current)!.depth,
          frames: [],
          shared: [],
          product,
          history,
          interaction,
          presentation: page,
        },
      };
    },
    async choose(expected: string, point: string, options: readonly string[]) {
      const next = transitions(current.save).find(({ enabled, id }) => enabled && id === options[0]);
      if (!next || options.length !== 1 || expected !== current.id || point !== `choice.${current.save.scene}`)
        throw new Error('The preview selection no longer matches this chapter.');
      if (interrupted) {
        // Simulate another tab choosing its own path before this first decision was accepted.
        interrupted = false;
        const scene = next.to === 'rail' ? 'ledger' : 'rail';
        updated = { id: 'step-1', parent: current.id, depth: 1, save: { scene, readLedger: scene === 'ledger' } };
        throw new Error('stale_input: progress changed in another tab');
      }
      const id = `step-${steps.length}`;
      current = {
        id,
        parent: current.id,
        depth: current.depth + 1,
        save: { scene: next.to, readLedger: current.save.readLedger || next.to === 'ledger' },
      };
      steps.push(current);
      return id;
    },
    async checkout(commit: string) {
      const step = steps.find(({ id }) => id === commit);
      if (!step) throw new Error('Unknown visit');
      current = step;
    },
    async reload() {
      if (!updated) return;
      steps.push(updated);
      current = updated;
      updated = undefined;
    },
    async nextContentUnits() {
      return [];
    },
  };
  const native = createNativeContentAdapter<DocumentNode>({
    async resolve({ items, context }) {
      const language = context.languages?.[0] === 'zh-Hans' ? 'zh-Hans' : 'en';
      return items.map(({ content }) => {
        if ('unit' in content) {
          const scene = scenes[content.unit.key.slice('body.'.length) as Scene];
          if (!scene) return { status: 'unavailable' };
          const text = scene.body[language];
          return {
            status: 'document',
            document: {
              revision: content.unit.key + '.' + language,
              blocks: [
                {
                  id: 'passage',
                  text,
                  value: {
                    type: 'paragraph',
                    attrs: { id: 'passage' },
                    content: [{ type: 'text', text }],
                  },
                },
              ],
            },
          };
        }
        const label = content.key.startsWith('title.')
          ? scenes[content.key.slice('title.'.length) as Scene]?.title
          : labels[content.key];
        return label
          ? { status: 'ok', revision: content.key + '.' + language, payload: { text: label[language] } }
          : { status: 'unavailable' };
      });
    },
  });
  const controller = createReader(book, native, { context: { languages: ['en'] } });
  return { controller, native };
}
