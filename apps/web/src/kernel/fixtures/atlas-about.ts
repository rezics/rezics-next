import { variantUrl } from '../../../../../fixtures/storybook/images';
import { fromMarkdown } from '@rezics/document';

/** The official version. The thread has since published a different head. */
export const atlasAboutBody =
  fromMarkdown(`Every morning at six, the harbour clock strikes thirteen. The extra bell gives the night crew time to set out a row of shallow trays before the tide turns.

### The lost property office

One tray is for keys, another for spectacles. A handful of letters dry under glass. Anything without a name goes to the map room upstairs, where Sora draws the street it washed up on.

### Reading the margins

Look near the fold of each map. A tiny ink boat marks the home of the person who lent that day. The boat moves a little closer to shore each time the street appears.

### The borrowed day

In this town a day can change hands. A fisher lends one to a neighbour who needs an extra tide to finish a repair. The loan is recorded on a slip of blue paper. The map shows where the day began, but only the borrower knows where it ended.

### A street that moves

Try laying the two market maps side by side. On the first, a woman carrying a basket is about to turn a corner. On the second, the corner has moved past her. The little blue tiles under her feet are the only part of the street that stayed put.

### Voices at the quay

At dusk the people waiting for the ferry take over the telling. Each knows a different name for the same landing. Read their names aloud and you can hear the rhythm of the bell from the first page.

### The last fold

Leave the back cover open as you turn the final page. A line from the harbour wall meets a pencil mark on the endpaper. Together they trace the footpath from the lost property office to the water.`);

export const atlasAboutChinese =
  fromMarkdown(`每天清晨六点，港口的钟都会敲十三下。多出的那一下，正够守夜人在涨潮前摆好一排浅盘。

### 失物招领处

钥匙放一盘，眼镜放一盘，几封湿透的信摊在玻璃底下晾干。无名的物件送到楼上的地图室。小空在图上画出它们被冲上岸的那条街。

### 地图的边角

沿着折痕找一找。墨水画的小船，标着借出那一天的人住在哪里。每当那条街在书里出现，小船就离岸边更近一点。

### 借来的一天

在这座小城，日子可以转手。邻居修船还差一个潮汐，渔人就借了他一天。蓝色的借条夹在地图里。只有借走那天的人知道，它在哪里结束。

### 会走路的街

把两张集市地图摊在一起。第一张里，提篮子的女人正要转过街角。第二张里，街角已经从她身边走了过去。只有地上那三块蓝瓷砖还在原地。

### 码头上的声音

黄昏时分，等船的人接着讲下去。同一个渡口，每个人都有不同的叫法。把这些名字念一遍，就能听见第一页的钟声。

### 最后一道折痕

翻到最后一页，先别合上封底。海堤上的线条和衬页上的铅笔印连了起来，刚好是从失物招领处走到海边的那条小路。`);

/** A second cover assigned to this book. This illustration is also used in the author's profile. */
export const atlasLandscapeCover = {
  media: '0193d000-0000-7000-8000-000000002010',
  width: 960,
  height: 540,
  aspectRatio: 16 / 9,
  placeholder: { color: '#103547', thumbhash: '' },
  variants: [320, 480, 960].map((width) => ({ format: 'webp' as const, width })),
  focalPoint: null,
  credit: {
    rightsHolder: 'REZICS story illustration',
    license: 'CC0-1.0',
    obligations: [],
    via: { name: 'Harbour at night', url: variantUrl('0193d000-0000-7000-8000-000000002010', 960) },
  },
};
