import type { EventPeriod } from '@rezics/filter';
import {
  author,
  effect,
  entry,
  kind,
  participant,
  previous,
  publication,
  term,
  topic,
  work,
  type Copy,
  type Example,
  type Link,
  type Term,
} from './catalogue';

export const season = term(401, 'A Certain Magical Index · Season 1', '魔法禁书目录 第一季');
export const novels = term(402, 'A Certain Magical Index · Novels', '魔法禁书目录 原作小说');
const touma = term(403, 'Touma Kamijou', '上条当麻');
const mikoto = term(404, 'Mikoto Misaka', '御坂美琴');
const index = term(405, 'Index', '茵蒂克丝');
const stiyl = term(406, 'Stiyl Magnus', '史提尔·马格努斯');
const kaori = term(407, 'Kaori Kanzaki', '神裂火织');
const aisa = term(408, 'Aisa Himegami', '姬神秋沙');
const misaka = term(409, 'Misaka 10032', '御坂 10032 号');
const accelerator = term(410, 'Accelerator', '一方通行');
const last = term(411, 'Last Order', '最后之作');
const kikyou = term(412, 'Kikyou Yoshikawa', '芳川桔梗');
const kamachi = term(413, 'Kazuma Kamachi', '镰池和马');

const encounter = term(420, 'Encounter', '相遇');
const conflict = term(421, 'Confrontation', '交锋');
const discovery = term(422, 'Discovery', '发现');
const change = term(423, 'Turning point', '转折');
const decision = term(424, 'Decision', '决定');
const indexArc = term(430, 'Index arc', '茵蒂克丝篇');
const bloodArc = term(431, 'Deep Blood arc', '吸血杀手篇');
const sistersArc = term(432, 'Sisters arc', '妹妹篇');
const angelArc = term(433, 'Angel Fall arc', '天使坠落篇');
const lastArc = term(434, 'Last Order arc', '最后之作篇');
const extra = term(435, 'Summer break', '暑假');

function scene(
  key: number,
  date: string,
  period: EventPeriod,
  revealAt: number,
  name: Copy,
  note: Copy,
  arc: Term,
  category: Term,
  cast: Term[],
  links: Link[] = [],
) {
  return entry(
    key,
    name,
    note,
    { axis: 'story', work: season.id, date, period, revealAt, position: key - 500 },
    [topic(arc), kind(category), ...cast.map((person) => participant(person)), ...links],
    { label: 'Toaru Project · Chronicle · I #' + revealAt, url: 'https://toaru-project.com/world/chronicle/' },
  );
}

const balcony = scene(
  502,
  '07-20',
  'morning',
  1,
  ['Index lands on Touma’s balcony', '上条当麻在阳台遇见茵蒂克丝'],
  ['Their first meeting.', '清晨，公寓阳台上出现了一名身穿白色修道服的少女。'],
  indexArc,
  encounter,
  [touma, index],
);
const fight = scene(
  514,
  '08-21',
  'night',
  14,
  ['Touma defeats Accelerator', '上条当麻击败一方通行'],
  ['Level 0 faces Level 5.', '面对等级 5 的对手，上条当麻以无能力者的身份应战。'],
  sistersArc,
  conflict,
  [touma, accelerator],
);
const halt = scene(
  515,
  '08-22',
  'morning',
  14,
  ['The experiment stops', '绝对能力者进化实验中止'],
  ['Misaka reports the result.', '御坂妹妹带来了实验中止的消息。'],
  sistersArc,
  change,
  [misaka],
  [previous(fight)],
);
fight.facts.push(effect(halt));
const contact = scene(
  520,
  '08-30',
  'night',
  19,
  ['Last Order approaches Accelerator', '最后之作接触一方通行'],
  ['Their encounter comes before the final day of summer break.', '八月的倒数第二天深夜，最后之作主动找上了一方通行。'],
  lastArc,
  encounter,
  [last, accelerator],
);

const events = [
  scene(
    501,
    '07-19',
    'night',
    1,
    ['Touma intervenes', '上条当麻出手解围'],
    ['Mikoto objects to his help.', '面对一群找麻烦的人，上条的解围反而惹恼了御坂美琴。'],
    indexArc,
    encounter,
    [touma, mikoto],
  ),
  balcony,
  scene(
    503,
    '07-20',
    'evening',
    2,
    ['Stiyl attacks', '史提尔来袭'],
    ['Touma finds Index injured.', '上条发现受伤的茵蒂克丝，随后遭到魔法师袭击。'],
    indexArc,
    conflict,
    [touma, index, stiyl],
    [previous(balcony)],
  ),
  scene(
    504,
    '07-21',
    'day',
    3,
    ['Index wakes up', '茵蒂克丝醒来'],
    ['She regains consciousness the following day.', '受伤后的第二天，茵蒂克丝恢复了意识。'],
    indexArc,
    change,
    [index],
  ),
  scene(
    505,
    '07-24',
    'night',
    4,
    ['Kaori confronts Touma', '神裂火织与上条当麻交锋'],
    ['Kaori explains the memory deadline.', '神裂向上条解释了消除记忆的期限。'],
    indexArc,
    conflict,
    [touma, kaori],
  ),
  scene(
    506,
    '07-28',
    'night',
    5,
    ['Touma breaks the spell', '上条当麻破坏术式'],
    ['Automatic control activates.', '茵蒂克丝体内的术式被破坏，自动书记随之启动。'],
    indexArc,
    change,
    [touma, index],
  ),
  scene(
    507,
    '07-29',
    'day',
    6,
    ['Touma keeps a secret', '上条当麻决定隐瞒失忆'],
    ['He wants to spare Index worry.', '为了不让茵蒂克丝担心，上条决定暂时保守秘密。'],
    indexArc,
    decision,
    [touma],
  ),
  scene(
    508,
    '08-08',
    'day',
    7,
    ['Touma meets Aisa', '上条当麻遇见姬神秋沙'],
    ['A new request follows.', '这次相遇后，史提尔向上条提出了救人的委托。'],
    bloodArc,
    encounter,
    [touma, aisa],
  ),
  scene(
    509,
    '08-08',
    'evening',
    8,
    ['Entering Misawa Cram School', '潜入三泽塾'],
    ['The mission slips from memory.', '潜入者在与炼金术师相遇后，忘记了行动目的。'],
    bloodArc,
    conflict,
    [touma, stiyl],
  ),
  scene(
    510,
    '08-20',
    'day',
    10,
    ['Mikoto at the vending machine', '自动售货机前的御坂美琴'],
    ['Mikoto greets Touma.', '上条当麻在自动售货机前被御坂美琴叫住。'],
    sistersArc,
    encounter,
    [touma, mikoto],
  ),
  scene(
    511,
    '08-20',
    'evening',
    10,
    ['The returned drink', '被捡起的饮料'],
    ['Misaka 10032 picks up the can.', '当天傍晚，为上条捡起罐装饮料的是御坂 10032 号。'],
    sistersArc,
    encounter,
    [touma, misaka],
  ),
  scene(
    512,
    '08-21',
    'evening',
    11,
    ['The Sisters explain their identity', '御坂妹妹说出自己的身份'],
    ['Touma learns about the clones.', '上条得知，眼前的少女们是美琴的克隆人。'],
    sistersArc,
    discovery,
    [touma, misaka],
  ),
  scene(
    513,
    '08-21',
    'night',
    12,
    ['The experiment comes to light', '上条当麻查明实验内容'],
    ['The clue is in Mikoto’s room.', '在御坂美琴的房间里，上条找到了实验的详细资料。'],
    sistersArc,
    discovery,
    [touma],
  ),
  fight,
  halt,
  scene(
    516,
    '08-27',
    'day',
    15,
    ['A seaside trip', '前往海边度假'],
    ['Touma leaves for the coast.', '上条当麻来到海边，开始短暂的假期。'],
    angelArc,
    change,
    [touma],
  ),
  scene(
    517,
    '08-28',
    'morning',
    15,
    ['An unfamiliar family', '熟悉的家人，陌生的面孔'],
    ['Appearances and identities no longer match.', '上条与家人见面，却发现外表与身份对不上。'],
    angelArc,
    discovery,
    [touma],
  ),
  scene(
    518,
    '08-29',
    'day',
    16,
    ['A house becomes a temple', '家中的布置构成了神殿'],
    ['The objects form a magical arrangement.', '上条回到家中，发现多件工艺品的位置恰好形成了发动魔法的布局。'],
    angelArc,
    discovery,
    [touma],
  ),
  scene(
    519,
    '08-30',
    'day',
    17,
    ['News of the explosion', '上条当麻得知家中发生爆炸'],
    ['The family home is gone.', '上条得知家中房屋已在爆炸中损毁。'],
    angelArc,
    change,
    [touma],
  ),
  contact,
  scene(
    521,
    '08-31',
    'morning',
    18,
    ['Mikoto asks Touma to pose as her boyfriend', '御坂美琴请上条当麻假扮恋人'],
    ['She wants to avoid Unabara.', '为了躲开海原，美琴临时请上条帮忙。'],
    extra,
    decision,
    [mikoto, touma],
  ),
  scene(
    522,
    '08-31',
    'evening',
    19,
    ['Accelerator visits Yoshikawa', '一方通行拜访芳川桔梗'],
    ['Yoshikawa explains Last Order’s situation.', '一方通行从芳川那里了解了最后之作的情况。'],
    lastArc,
    discovery,
    [accelerator, kikyou],
    [previous(contact)],
  ),
  scene(
    523,
    '08-31',
    'night',
    20,
    ['Accelerator finds Last Order', '一方通行找到最后之作'],
    ['The rescue turns dangerous.', '一方通行找到了天井和最后之作，营救行动陷入险境。'],
    lastArc,
    conflict,
    [accelerator, last],
  ),
];

const publications = [
  [2004, 4],
  [2004, 6],
  [2004, 9],
  [2004, 12],
  [2005, 4],
].map(([year, month], index) => {
  const number = index + 1;
  return entry(
    600 + number,
    ['Japanese volume ' + number + ' goes on sale', '原作小说日文版第 ' + number + ' 卷发售'],
    ['Dengeki Bunko · Kazuma Kamachi', '电击文库出版，镰池和马著。'],
    { axis: 'calendar', start: { year: year!, month: month!, day: 10 } },
    [kind(publication), participant(kamachi, author), work(novels)],
    { label: 'KADOKAWA · 電撃文庫', url: 'https://store.kadokawa.co.jp/shop/e/eti0229/' },
  );
});

export const indexExample: Example = {
  zone: term(2, 'A Certain Magical Index', '魔法禁书目录'),
  introduction: [
    'Follow the first twenty episodes at your own pace, or browse the publication dates of the first five Japanese novels.',
    '按观看进度回顾动画第一季前 20 集的事件，也可以单独查看原作小说日文版前五卷的发售时间。',
  ],
  timelines: [
    {
      route: 'timeline',
      title: ['Season 1 · Story timeline', '第一季剧情时间线'],
      scope: { axis: 'story', work: season.id, maxThrough: 20, unit: 'episode' },
      source: 'scope',
      entries: events,
    },
    {
      route: 'publication',
      title: ['Novel publication dates', '原作出版时间线'],
      scope: { axis: 'calendar', relations: [{ property: 'rezics:eventWork', in: [novels.id] }] },
      source: 'scope',
      entries: publications,
    },
  ],
};
