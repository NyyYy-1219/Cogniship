import type { BlogPost } from './localStore';

/** 放在 shizhou: 前缀之外，清空本地数据后不会重新自动播种示例文章 */
export const DEMO_SEED_FLAG = 'cogniship:demo-posts-v1';

function daysAgo(days: number, hour = 10, minute = 0): number {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, minute, 0, 0);
  return date.getTime();
}

function lines(...parts: string[]): string {
  return parts.join('\n');
}

/**
 * 示例文章：覆盖 AE / 编程 / 计算机技术，含长文章与 ≤200 字随手记，
 * 用来测试 Markdown、标签筛选、折叠展开、阅读页与最新动态时间轴。
 */
export function createDemoPosts(): BlogPost[] {
  const aeWiggle = lines(
    '## 为什么用表达式',
    '',
    '图层一多，手动 K 关键帧就成了体力活。**表达式**可以用一行代码驱动属性，比如让位置轻微抖动：',
    '',
    '```js',
    'wiggle(3, 12)',
    '```',
    '',
    '- `3` 是每秒抖动次数',
    '- `12` 是抖动幅度（像素）',
    '- 只想让某一轴抖动：`[value[0] + wiggle(3, 8)[0], value[1]]`',
    '',
    '> 表达式不是性能银弹。图层太多时，先预合成再考虑表达式。',
    '',
    '进一步阅读：[After Effects 表达式基础](https://helpx.adobe.com/after-effects/using/expression-basics.html)',
  );

  const eventLoop = lines(
    '# 事件循环：宏任务与微任务',
    '',
    '浏览器的事件循环可以粗略记成三步：',
    '',
    '1. 执行同步代码',
    '2. 清空微任务队列（`Promise.then`、`queueMicrotask`）',
    '3. 取出一个宏任务（`setTimeout`、事件回调）执行，然后回到第 2 步',
    '',
    '```js',
    "console.log('A');",
    "setTimeout(() => console.log('B'), 0);",
    "Promise.resolve().then(() => console.log('C'));",
    "console.log('D');",
    '// 输出：A D C B',
    '```',
    '',
    '> 一个常见的误解是 `setTimeout(0)` 会立刻执行；它要等当前任务和所有微任务跑完，再排到宏任务队尾。',
    '',
    '参考：[MDN：事件循环](https://developer.mozilla.org/zh-CN/docs/Web/JavaScript/Event_loop)',
  );

  const httpCache = lines(
    '# HTTP 缓存一页纸',
    '',
    '缓存分两层：',
    '',
    '- **强缓存**：不发请求，直接看 `Cache-Control: max-age` 和 `Expires` 是否还有效',
    '- **协商缓存**：带 `If-None-Match` / `If-Modified-Since` 去问服务器，没变就返回 `304`',
    '',
    '```http',
    'Cache-Control: public, max-age=3600',
    'ETag: "abc123"',
    '```',
    '',
    '> 调试时看 DevTools → Network 的 Size 列：`from disk cache` 与 `from memory cache` 说明命中了强缓存。',
    '',
    '静态资源配合内容哈希和 CDN，可以把「长期缓存」与「及时更新」分开管理。',
  );

  const aeWorkflow = lines(
    '# After Effects 工程整理',
    '',
    '一个能复用的工程通常有这几个习惯：',
    '',
    '1. 每个模块一个预合成，命名清晰（如 `BG_Dots`、`Title_Logo`）',
    '2. 共享元素用**预合成**或 **Essential Graphics**，不要到处复制图层',
    '3. 素材统一放 `Assets/`，导出前收集文件（`File → Dependencies → Collect Files`）',
    '',
    '```text',
    'Project',
    '├─ 00_Main',
    '├─ 10_Scenes',
    '├─ 20_Elements',
    '└─ Assets',
    '```',
    '',
    '> 调参前先存一个版本点；AE 的撤销栈对复杂的表达式并不总是可靠。',
    '',
    '小技巧：开启 Draft 3D 预览可以显著降低复杂场景的卡顿。',
  );

  const terminalNote = lines(
    '用终端排查问题比反复点界面快：`lsof -i :5173` 看端口占用，`ping`/`traceroute` 看链路，再看日志定位源头。',
  );

  const ssdNote = lines(
    'SSD 掉速排查：先看 SMART 和剩余空间，再考虑固件与散热。多数“变慢”其实是盘写满了。',
  );

  return [
    {
      id: 'demo-ae-wiggle',
      kind: 'article',
      title: 'AE 表达式入门：用 wiggle 让关键帧有呼吸感',
      content: aeWiggle,
      tags: ['AE', '表达式', '动效'],
      image: null,
      createdAt: daysAgo(0, 9, 30),
      updatedAt: daysAgo(0, 9, 30),
    },
    {
      id: 'demo-event-loop',
      kind: 'article',
      title: '事件循环：宏任务、微任务与 Promise',
      content: eventLoop,
      tags: ['编程', 'JavaScript', '事件循环'],
      image: null,
      createdAt: daysAgo(1, 14, 10),
      updatedAt: daysAgo(1, 14, 10),
    },
    {
      id: 'demo-http-cache',
      kind: 'article',
      title: 'HTTP 缓存一页纸：强缓存、协商缓存与 CDN',
      content: httpCache,
      tags: ['计算机', '网络', 'HTTP'],
      image: null,
      createdAt: daysAgo(2, 20, 5),
      updatedAt: daysAgo(2, 20, 5),
    },
    {
      id: 'demo-ae-workflow',
      kind: 'article',
      title: 'After Effects 工程整理：预合成、命名与缓存',
      content: aeWorkflow,
      tags: ['AE', '工作流', '动效'],
      image: null,
      createdAt: daysAgo(3, 11, 20),
      updatedAt: daysAgo(3, 11, 20),
    },
    {
      id: 'demo-ae-note',
      kind: 'note',
      title: '随手记',
      content:
        '做一个 3 秒片头时，先定节奏再堆特效。今天试了 24fps + 关键帧缓动，比叠一堆插件更耐看。',
      tags: ['AE', '动效'],
      image: null,
      createdAt: daysAgo(0, 18, 40),
      updatedAt: daysAgo(0, 18, 40),
    },
    {
      id: 'demo-react-note',
      kind: 'note',
      title: '随手记',
      content:
        '今天用 `useMemo` 修掉了一个重复计算的卡顿。先加日志量了一遍，再优化，比凭感觉删代码靠谱。',
      tags: ['编程', 'React', '性能'],
      image: null,
      createdAt: daysAgo(1, 21, 15),
      updatedAt: daysAgo(1, 21, 15),
    },
    {
      id: 'demo-ssd-note',
      kind: 'note',
      title: '随手记',
      content: ssdNote,
      tags: ['计算机', '硬件', 'SSD'],
      image: null,
      createdAt: daysAgo(2, 8, 50),
      updatedAt: daysAgo(2, 8, 50),
    },
    {
      id: 'demo-terminal-note',
      kind: 'note',
      title: '随手记',
      content: terminalNote,
      tags: ['计算机', '终端', '排错'],
      image: null,
      createdAt: daysAgo(4, 16, 0),
      updatedAt: daysAgo(4, 16, 0),
    },
    {
      id: 'demo-backup-note',
      kind: 'note',
      title: '随手记',
      content:
        '剪片子前先备份工程和素材；备份不是复制到桌面。至少一份异地、一份离线，回家再检查恢复。',
      tags: ['AE', '备份'],
      image: null,
      createdAt: daysAgo(5, 9, 10),
      updatedAt: daysAgo(5, 9, 10),
    },
  ];
}
