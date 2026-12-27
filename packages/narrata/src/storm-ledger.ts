import type { DocumentNode, DocumentSnapshot, SubjectMap } from '@rezics/document';
import { atlasDefinition, type AtlasDraft, type AtlasSource } from '@rezics/document/atlas';
import { choiceBlock, choiceMemoryKey, variantBlock, type ChoiceOption, type Condition } from './choice.ts';

// A bilingual manuscript for Studio, reader previews and private publication rehearsals.
// The two entries for the register use one document and two different placement identities.
export const stormScenes = [
  'quay',
  'register',
  'desk',
  'bell',
  'rail',
  'points',
  'crossing',
  'crane',
  'launch',
  'gate',
  'office',
  'registerAgain',
  'press',
  'arrival',
  'shelter',
  'petition',
] as const;
export type StormScene = (typeof stormScenes)[number];
export type StormLanguage = 'en' | 'zh-Hans';
export const stormSource = (scene: StormScene) => (scene === 'registerAgain' ? 'register' : scene);
const token = (n: number) => n.toString(16).padStart(32, '0');
export const stormOption = (n: number) => 'option:' + token(n);
export type StormBook = {
  occurrence: (scene: StormScene) => string;
  language: StormLanguage;
  edition?: 1 | 2;
  atlas?: { id: string; revision: number };
};

export const stormPaths = {
  arrival: [[1], [3, 5], [6], [10], [8], [12], [15], [21], [23], [26]],
  shelter: [[2], [3, 4], [7], [8], [13], [17], [17], [18], [19], [22], [27]],
  petition: [[1], [4, 5], [6], [10], [8], [12], [16], [21], [23], [25], [29], [10], [31], [33]],
} as const;

export function stormChapter(placement: StormScene, { occurrence, language, atlas, edition = 1 }: StormBook) {
  const scene = stormSource(placement);
  const t = (en: string, zh: string) => (language === 'en' ? en : zh);
  const paragraph = (id: string, en: string, zh: string): DocumentNode => ({
    type: 'paragraph',
    attrs: { id: scene + '-' + id },
    content: [{ type: 'text', text: t(en, zh) }],
  });
  const point = (n: number, options: ChoiceOption[], count = 1) =>
    choiceBlock(
      'decision-' + n,
      { choicePointId: 'choice-point:' + token(n), options, min: count, max: count },
      count === 2 ? t('Take two things.', '挑两样带走。') : t('Make a choice.', '请选择。'),
    );
  const option = (
    n: number,
    en: string,
    zh: string,
    destination: StormScene | 'continue' | 'return',
    fields: Partial<ChoiceOption> = {},
  ): ChoiceOption => ({
    id: stormOption(n),
    label: t(en, zh),
    outcome:
      destination === 'continue' || destination === 'return'
        ? { kind: destination }
        : {
            kind: destination === 'register' || destination === 'registerAgain' ? 'call' : 'goto',
            occurrenceId: occurrence(destination),
          },
    ...fields,
  });
  const is = (key: string, value = 1): Condition => ({ key, op: 'eq', value });
  const picked = (where: StormScene, n: number) => is(choiceMemoryKey(occurrence(where), stormOption(n)));
  const set = (key: string) => ({ key, op: 'set' as const, value: 1 });
  const variant = (n: number, fallback: string, ...conditions: [Condition[], string][]) =>
    variantBlock(
      'reading-' + n,
      {
        variantId: 'variant:' + token(n),
        alternatives: conditions.map(([when, text], index) => ({
          id: 'alternative:' + token(n * 10 + index),
          when,
          text,
        })),
      },
      fallback,
    );
  function chapter(en: string, zh: string, ...content: DocumentNode[]) {
    const document: DocumentSnapshot = {
      version: 'rezics-document-v1',
      profile: 'blocks',
      doc: { type: 'doc', content },
    };
    return { title: t(en, zh), document, occurrenceId: occurrence(placement), source: scene };
  }
  switch (scene) {
    case 'quay':
      return chapter(
        'The seventeenth coat',
        '第十七件雨衣',
        paragraph(
          'rail',
          'At five to midnight, the ferryman hangs seventeen small oilskins on the rail. The last one has a school exercise sewn into the lining. Someone has drawn a house on every island in the bay.',
          '午夜差五分，船夫把十七件小雨衣晾在栏杆上。最后一件的里子上缝着一张作业纸。湾里的每座岛上，都画了一幢房子。',
        ),
        paragraph(
          'loan',
          '“Sixteen on your list,” he says. “I counted twice. Lend me the lamp and I’ll go back for her.” Behind him the lights go out, one pier at a time.',
          '“你单子上写了十六个，”他说，“我数了两遍。把灯借给我，我回去接她。”他身后的码头一座接一座地暗了。',
        ),
        point(1, [
          option(1, 'Lend him the lamp', '把灯借给船夫', 'continue', {
            remember: true,
            reply: t(
              'He ties your red scarf around the handle so you will know the light.',
              '他把你的红围巾系在灯柄上，好让你认出这盏灯。',
            ),
          }),
          option(2, 'Keep it to inspect the rail line', '留下灯，去查看铁道', 'continue', {
            remember: true,
            effects: [set('lamp')],
            reply: t(
              'He puts the little coat over his arm and walks down to the slip in the dark.',
              '他把小雨衣搭在臂弯里，摸黑走下了船台。',
            ),
          }),
        ]),
        paragraph(
          'kit',
          'The signal box is uphill. Water has already lifted the lid of the tool chest. There is room for two things in your pockets.',
          '信号室在坡顶。水已经浮起了工具箱的盖子。你的衣兜还能装下两样东西。',
        ),
        point(
          2,
          [
            option(3, 'Copper wire', '一卷铜丝', 'continue', { effects: [set('wire')] }),
            option(4, 'A stick of blue chalk', '一支蓝粉笔', 'continue', { effects: [set('chalk')] }),
            option(5, 'The school whistle', '学校的哨子', 'continue', { effects: [set('whistle')] }),
          ],
          2,
        ),
        paragraph(
          'office',
          'The night clerk has left the storm ledger on the steps. Its pages are swelling shut.',
          '夜班书记员把风暴日志落在了台阶上。纸页吸足了水，眼看要粘在一起了。',
        ),
        point(3, [
          option(6, 'Read the passenger register', '翻阅乘客名册', 'register'),
          option(7, 'Take the ledger upstairs unopened', '把日志直接带上楼', 'continue'),
        ]),
        variant(1, t('You tuck the ledger inside your coat.', '你把日志揣进怀里。'), [
          [picked('register', 10)],
          t(
            'The wet mark goes through the paper. You can feel it against your thumb.',
            '潮湿的记号洇透了纸。你的拇指上也沾了一点。',
          ),
        ]),
        point(4, [option(8, 'Climb to the signal desk', '登上信号台', 'desk')]),
      );
    case 'register':
      return chapter(
        'The storm ledger',
        '风暴日志',
        variant(
          7,
          t(
            'Sixteen names in black ink. Underneath, a child has pressed a pencil hard enough to leave a dent in the next page. Tilt the paper and you can read it. Lin. Fare paid in shells.',
            '黑墨水写了十六个名字。底下有个孩子拿铅笔写得很用力，下一页也留下了压痕。把纸侧过来，能读出一行小字。阿林。已用贝壳付清船费。',
          ),
          [
            [picked('office', 29)],
            t(
              'The ferryman tilts the ledger. “Lin. Fare paid in shells.” He wipes his thumb on his coat and takes the pen. “I saw her step ashore.”',
              '船夫把名册斜过来，念道：“阿林。已用贝壳付清船费。”他在衣襟上擦净拇指，接过笔。“我亲眼看见她上岸的。”',
            ),
          ],
        ),
        paragraph(
          'order',
          'The rule on the cover says that two witnesses, one at departure and one at landing, can correct a manifest.',
          '封面上印着一条规矩。启航和靠岸时各有一人作证，就可以补登船名册。',
        ),
        point(5, [
          option(10, 'Sign beside the faint name', '在浅浅的名字旁签字', 'return', { remember: true }),
          option(11, 'Leave the page as you found it', '把纸页原样放回', 'return'),
        ]),
      );
    case 'desk':
      return chapter(
        'The signal desk at high tide',
        '涨潮时的信号台',
        variant(
          2,
          t(
            'The quay is dark. Your lamp picks out a thin line of silver where the rail dips under the flood.',
            '码头一片漆黑。你手上的灯照出一条银线，那是铁轨没入水中的地方。',
          ),
          [
            [picked('quay', 1)],
            t(
              'A light answers from the water. Every third swing it turns red as your scarf blows across the glass.',
              '水面有灯光应答。每摆到第三下，围巾就掠过灯罩，把灯光染成红色。',
            ),
          ],
        ),
        paragraph(
          'clock',
          'The tide clock ticks backwards. In twelve minutes the lower road will be part of the sea.',
          '潮钟正倒着走。再过十二分钟，下边那条路就要归大海了。',
        ),
        ...(atlas
          ? [
              {
                type: 'extensionBlock',
                attrs: {
                  id: 'bay-chart',
                  definition: atlasDefinition,
                  version: '1',
                  payload: { ...atlas, sheet: 'bay' },
                  fallback: t('Plan of the night crossing', '夜渡航线图'),
                },
              },
            ]
          : []),
        point(6, [
          option(12, 'Answer the red light', '回应水面的红灯', 'bell', { visibleIf: [picked('quay', 1)] }),
          option(13, 'Inspect the flooded rails', '查看淹水的铁轨', 'rail', {
            enabledIf: [is('lamp'), ...(edition === 2 ? [picked('quay', 2)] : [])],
            disabledReason: t('The steps down to the line have no lights.', '下到铁道的台阶上没有灯。'),
          }),
          option(14, 'Open the upper station to the families', '开上站的门，让家属进站', 'gate'),
        ]),
      );
    case 'bell':
      return chapter(
        'A lesson in echoes',
        '回声课',
        paragraph(
          'code',
          'Two short rings, then a long one. The school uses that call when fog comes down at playtime. A child will know to stand still and answer.',
          '两短一长。课间起雾时，学校就用这个信号。孩子们知道该站在原地，听到就应一声。',
        ),
        point(7, [
          option(15, 'Blow the school whistle', '吹响学校的哨子', 'crossing', {
            enabledIf: [is('whistle')],
            disabledReason: t('The whistle is still in the tool chest.', '哨子还在工具箱里。'),
            effects: [set('reply')],
          }),
          option(16, 'Ring the brass bell by hand', '用手摇响铜钟', 'crossing', {
            reply: t('A gull gets the rhythm right before you do.', '一只海鸥抢先学会了这段节奏。'),
          }),
        ]),
      );
    case 'rail':
      return chapter(
        'The submerged junction',
        '水下的道岔',
        variant(
          3,
          t(
            'Between waves there is a click below the sleepers. You put your ear to the rail.',
            '两阵浪之间，枕木下响了一声。你把耳朵贴上铁轨。',
          ),
          [
            [is('waves', 1)],
            t(
              'One wave. A knock travels the length of the line and dies under your hand.',
              '第一阵浪。一声敲击传遍整条铁道，在你手底下停住。',
            ),
          ],
          [
            [is('waves', 2)],
            t(
              'Two waves. The water pulls back far enough to show a small hand beating on the drain cover.',
              '第二阵浪。水退开一截，你看见一只小手在敲排水沟的盖板。',
            ),
          ],
        ),
        point(8, [
          option(17, 'Wait for the next wave to pass', '等下一阵浪过去', 'rail', {
            visibleIf: [{ key: 'waves', op: 'lt', value: 2 }],
            effects: [{ key: 'waves', op: 'add', value: 1 }],
          }),
          option(18, 'Climb down to the switch', '爬下去扳道岔', 'points', {
            enabledIf: [is('waves', 2)],
            disabledReason: t('Watch the water through two waves first.', '先看清两阵浪之间的水位。'),
          }),
        ]),
      );
    case 'points':
      return chapter(
        'A broken pin',
        '断掉的插销',
        paragraph(
          'pin',
          'The switch is missing its pin. A wagon stands above you on the incline. If you hold the lever here, the wagon can take the old spur to the school landing.',
          '道岔少了一根插销。坡上停着一辆货车。只要把扳手固定在这里，车就能沿着旧支线开到学校的栈桥。',
        ),
        point(9, [
          option(19, 'Bind the lever with copper wire', '用铜丝扎紧扳手', 'crossing', {
            enabledIf: [is('wire')],
            disabledReason: t('You left the wire on the quay.', '铜丝留在了码头。'),
            effects: [set('brake')],
          }),
          option(20, 'Have the watchman hold the switch', '让值夜人守住道岔', 'crossing'),
        ]),
      );
    case 'crossing':
      return chapter(
        'Where the lines meet',
        '两条线的交点',
        variant(
          4,
          t(
            'The old spur and the ferry route cross at a timber crane. Under the planks a small hand is beating on the drain cover.',
            '旧支线和渡船航线交汇在一台木吊机旁。木板底下，一只小手正敲着排水沟的盖板。',
          ),
          [
            [is('reply')],
            t(
              'Two short knocks, one long. An answer from under the crane. The little girl has found an air pocket in the drain.',
              '两短一长。吊机底下传来回应。小姑娘在排水沟里找到了一个能喘气的地方。',
            ),
          ],
          [
            [is('brake')],
            t(
              'The wire holds. The watchman rides the brake all the way to the crane, stopping the wagon an inch from the gap.',
              '铜丝扎得很牢。值夜人一路踩着刹车，货车在离缺口一寸远的地方停住了。',
            ),
          ],
        ),
        paragraph(
          'road',
          'A chain runs down to the cover. Above you, light spills across the road as families come down from the station.',
          '一条铁链垂到盖板上。坡上有人提着灯，是从车站赶来的家属。',
        ),
        point(10, [
          option(21, 'Work the crane', '去摇吊机', 'crane'),
          option(22, 'Fetch the crowd from the station', '回车站叫大家来帮忙', 'gate'),
        ]),
      );
    case 'crane':
      return chapter(
        'The white tooth',
        '白色的齿',
        paragraph(
          'teeth',
          'The ferryman is here, leaning his whole weight on the handle. “Once round and the cover comes up. Twice and it falls on her.”',
          '船夫已经到了，整个身子压在摇柄上。“转一圈，盖板就起来了。转两圈，盖板就砸在她身上。”',
        ),
        variant(
          5,
          t('There is one white tooth on the wheel. You keep your eye on it.', '齿轮上有一颗白色的齿。你死死盯住它。'),
          [
            [is('chalk')],
            t(
              'You chalk a blue line across the teeth. The ferryman rests a finger there as if taking a pulse.',
              '你用粉笔在轮齿上划了一道蓝线。船夫伸出一根手指搭在上面，像在把脉。',
            ),
          ],
        ),
        point(11, [
          option(23, 'Turn the wheel together, just once', '一起转动齿轮，只转一圈', 'launch'),
          option(24, 'Call for more hands', '去找人搭把手', 'gate'),
        ]),
      );
    case 'launch':
      return chapter(
        'The weight of a name',
        '一个名字的分量',
        paragraph(
          'boots',
          'Lin comes out feet first, still clutching her schoolbag. The ferryman empties water from each of her boots and puts them back on the wrong feet.',
          '阿林先伸出两只脚，手里还紧紧攥着书包。船夫倒出靴子里的水，又把两只靴子给她穿反了。',
        ),
        paragraph(
          'count',
          'At the landing a man with a dry pen counts sixteen children. He stops when he reaches the end of his list.',
          '靠岸时，一个拿着干钢笔的人数了十六个孩子。数到名单最后一行，他就停了。',
        ),
        point(12, [
          option(25, 'Ask him to count again', '请他重新数一遍', 'office'),
          option(26, 'Take Lin straight to the stove', '先带阿林到火炉边', 'arrival'),
        ]),
      );
    case 'gate':
      return chapter(
        'The doors of the upper station',
        '上站的门',
        paragraph(
          'hands',
          'The waiting room is full. You say “seventeen” and seventeen pairs of hands go up. Nobody asks who paid the fare.',
          '候车室里挤满了人。你说了声“十七”，就有十七双手举起来。没人问谁付了船费。',
        ),
        paragraph(
          'rope',
          'The stationmaster brings a coil of rope. One end can go down the stairwell. The other will need every hand in the room.',
          '站长拿来一捆绳子。一头可以从楼梯井垂下去，另一头得靠这一屋子人拉住。',
        ),
        point(13, [
          option(27, 'Run the rescue line from the station', '从车站放下救生索', 'shelter'),
          option(28, 'Lead everyone down to the crane', '带大家去吊机旁', 'launch', {
            reply: t('A hundred fingers stop the wheel after one turn.', '一百根手指在第一圈结束时按住了齿轮。'),
          }),
        ]),
      );
    case 'office':
      return chapter(
        'The landing witness',
        '靠岸时的证人',
        paragraph(
          'second',
          '“Find me the departure witness,” says the clerk, “and I’ll need someone who saw her land.” The ferryman holds out a palm black with grease. You turn the book towards him.',
          '“找到启航时的证人，”书记员说，“还得有人看见她靠岸。”船夫摊开沾满机油的手掌。你把日志转给他。',
        ),
        point(14, [
          option(29, 'Let the ferryman read the register', '让船夫看一眼名册', 'registerAgain', { remember: true }),
          option(30, 'Close the book', '合上日志', 'continue'),
        ]),
        variant(6, t('There is still a space beside Lin’s name.', '阿林的名字旁还有一处空白。'), [
          [picked('register', 10), picked('registerAgain', 10)],
          t(
            'Your signature leans to the right. His leans to the left. Together they make a roof over the child’s name.',
            '你的签名向右斜，他的向左斜。两个签名在孩子的名字上方搭成了一个屋顶。',
          ),
        ]),
        point(15, [
          option(31, 'Carry both signatures to the printing room', '带着两份签名去印刷室', 'press', {
            enabledIf: [picked('register', 10), picked('registerAgain', 10)],
            disabledReason: t('A signature is needed both at departure and at landing.', '启航和靠岸时都需要签名。'),
          }),
          option(32, 'Find a dry blanket for Lin', '去给阿林找一条干毯子', 'arrival'),
        ]),
      );
    case 'press':
      return chapter(
        'Room for one more line',
        '多一行的位置',
        paragraph(
          'type',
          'There is no room left in the frame for another line. The printer unlocks the chase, takes out the words BY ORDER OF THE HARBOUR BOARD and hands you the type. It is surprisingly heavy.',
          '版框里挤不下新的一行。排字工打开版锁，取出“奉港务局令”五个字，把铅字交给你。出乎意料地沉。',
        ),
        point(16, [option(33, 'Set Lin’s name in the space', '把阿林的名字排进去', 'petition')]),
      );
    case 'arrival':
      return chapter(
        'A pair of boots',
        '一双靴子',
        paragraph(
          'steam',
          'By morning seventeen pairs of boots stand steaming beside the stove. Lin walks carefully along the row and turns every left boot to face the sea.',
          '天亮时，炉边有十七双冒着热气的靴子。阿林沿着整排靴子小心走过去，把每只左脚的靴子都转向了大海。',
        ),
        paragraph(
          'home',
          edition === 2
            ? '“So they know which way is home,” she says, and turns the last one with her toe.'
            : '“So they know which way is home,” she says.',
          edition === 2
            ? '“这样它们就知道家在哪边了。”她说着，用脚尖把最后一只拨正。'
            : '“这样它们就知道家在哪边了。”她说。',
        ),
      );
    case 'shelter':
      return chapter(
        'A station on an island',
        '岛上的车站',
        paragraph(
          'line',
          'The last thing to come up the rope is a schoolbag. Lin has already fallen asleep in the stationmaster’s lap. Down below, the empty wagon and the empty ferry rise and fall together.',
          '最后被绳子拉上来的是一只书包。阿林已经枕着站长的腿睡着了。坡下，空货车和空渡船在水面上一同起落。',
        ),
        paragraph(
          'island',
          'The line will take a year to rebuild. All winter the children call the station an island. On her first day back at school, Lin draws a house there.',
          '铁道要花一年才能修好。整整一个冬天，孩子们都把车站叫作小岛。回校第一天，阿林在那儿画了一幢房子。',
        ),
      );
    case 'petition':
      return chapter(
        'Fare paid in shells',
        '已用贝壳付清',
        paragraph(
          'proof',
          'At dawn a hundred copies of the corrected list go round the harbour. Every one bears a small grey thumbprint. Lin insisted on checking the spelling herself.',
          '清晨，一百份订正过的名单传遍港口。每一份上都有一枚灰灰的小指印。阿林坚持要自己核对名字。',
        ),
        paragraph(
          'bowl',
          'Next term the little ferry acquires a second fare box. It is a blue enamel bowl. On rough days you can hear it coming from the other side of the bay.',
          '下学期，小渡船多了一个票箱，是只蓝色的搪瓷碗。风浪大的日子，隔着整个海湾都能听见它过来。',
        ),
      );
  }
}

/** Both the in-memory harbour and the native Atlas bind their clues to the same quay placement. */
export function stormHarbor(language: StormLanguage, quay: string) {
  const t = (en: string, zh: string) => (language === 'zh-Hans' ? zh : en);
  const title = t('Night crossing', '夜渡航线');
  const lamp = choiceMemoryKey(quay, stormOption(1));
  const rail = choiceMemoryKey(quay, stormOption(2));
  const map: SubjectMap = {
    title,
    layers: [{ key: 'stops', label: t('Landmarks', '地标'), color: '#0369a1', icon: 'pin' as const, spoiler: false }],
    markers: [
      {
        key: 'desk',
        layer: 'stops',
        shape: 'point' as const,
        points: [{ x: 6190, y: 5063 }],
        label: t('Signal desk', '信号台'),
      },
      {
        key: 'lamp',
        layer: 'stops',
        shape: 'point' as const,
        points: [{ x: 4810, y: 7450 }],
        label: t('The returning light', '回航的灯火'),
      },
      {
        key: 'rail',
        layer: 'stops',
        shape: 'point' as const,
        points: [{ x: 2672, y: 5350 }],
        label: t('Sunken rail switch', '水下道岔'),
      },
    ],
  };
  function draft(source: AtlasSource): AtlasDraft {
    const minutesToMidnight = 3;
    return {
      title,
      description: '',
      subjectIds: [],
      definition: {
        format: 1,
        calendar: t('Minutes to midnight', '距午夜（分钟）'),
        start: 0,
        end: 5,
        initial: minutesToMidnight,
        branches: [],
        sheets: [
          {
            key: 'bay',
            title,
            source,
            bindings: [
              { marker: 'lamp', choice: lamp },
              { marker: 'rail', choice: rail },
            ],
          },
        ],
        events: [
          {
            key: 'lantern',
            at: minutesToMidnight,
            title: t('The ferryman signals from the water', '船夫从水面发来信号'),
            sheet: 'bay',
            marker: 'lamp',
            choice: lamp,
          },
          {
            key: 'switch',
            at: minutesToMidnight,
            title: t('A glint among the sleepers', '枕木间的一点光'),
            sheet: 'bay',
            marker: 'rail',
            choice: rail,
          },
        ],
      },
    };
  }
  return { map, draft };
}
