// ============================================================
// 识舟 · 本地数据层
// 番茄钟 / 学习日历（含作品图）/ 博客（资料 + 帖子）先落本地 localStorage，
// 让前端能独立运行、即时预览设计；图片经 canvas 压缩为 JPEG 后再存，控制体积。
// 后续要多人共享或跨设备同步时，把这里的读写替换成后端 API 即可（接口已按资源分层）。
// ============================================================

import { getActiveDataPrefix, isActiveDataKey, isSeedAccountActive } from './localAuth';

export interface Profile {
  name: string;
  bio: string;
  avatar: string | null; // base64 dataURL
  banner: string | null; // 主页封面图 base64 dataURL
}

export interface CalendarEntry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  note: string;
  image: string | null; // base64 dataURL（已压缩）
  /** 作品图是否被点亮红心；旧数据没有该字段时视为 false */
  hearted?: boolean;
  createdAt: number;
}

export type PostKind = 'note' | 'article';

export interface BlogPost {
  id: string;
  /** 随手记：≤200 字；长文章：可无限长 */
  kind: PostKind;
  title: string;
  content: string;
  tags: string[];
  image: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PomodoroSettings {
  focus: number; // 专注时长（分钟）
  short: number; // 短休息
  long: number; // 长休息
}

export interface PomodoroDayRecord {
  date: string; // YYYY-MM-DD
  sessions: number;
  minutes: number;
}

export interface PomodoroStats {
  totalSessions: number;
  totalMinutes: number;
  days: Record<string, PomodoroDayRecord>;
}

// ---------- 基础读写 ----------

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(getActiveDataPrefix() + key);
    if (raw == null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(getActiveDataPrefix() + key, JSON.stringify(value));
    return true;
  } catch {
    // 存储已满或不可用（如隐私模式）：返回 false，由调用方提示用户。
    return false;
  }
}

export function uid(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 本地日期 YYYY-MM-DD（按设备时区） */
export function isoDay(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// ---------- 个人资料 ----------

const DEFAULT_PROFILE: Profile = {
  name: '',
  bio: '',
  avatar: null,
  banner: null,
};

export function loadProfile(): Profile {
  return { ...DEFAULT_PROFILE, ...read<Partial<Profile>>('profile', {}) };
}

export function saveProfile(profile: Profile): boolean {
  return write('profile', profile);
}

// ---------- 学习日历 ----------

export function loadCalendar(): CalendarEntry[] {
  return read<CalendarEntry[]>('calendar', []).map((entry) => ({
    ...entry,
    hearted: Boolean(entry.hearted),
  }));
}

export function saveCalendar(entries: CalendarEntry[]): boolean {
  return write('calendar', entries);
}

// ---------- 博客 ----------

export function loadPosts(): BlogPost[] {
  // 兼容旧数据：没有 kind 字段的旧帖子按内容长度推断（≤200 字算随手记）
  const raw = read<Array<Omit<BlogPost, 'kind'> & { kind?: PostKind }>>('posts', []);
  return raw.map((post) => ({
    ...post,
    kind:
      post.kind === 'note' || post.kind === 'article'
        ? post.kind
        : typeof post.content === 'string' && post.content.length <= 200
          ? 'note'
          : 'article',
  }));
}

export function savePosts(posts: BlogPost[]): boolean {
  return write('posts', posts);
}

// ---------- 博客：文章内插图 ----------

/** 正文中通过 `![alt](blog-media:<id>)` 引用的压缩图片 */
export type BlogMedia = Record<string, string>;

export function loadBlogMedia(): BlogMedia {
  const raw = read<Record<string, unknown>>('blog.media', {});
  if (!isRecord(raw)) return {};
  const media: BlogMedia = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string' && value) media[key] = value;
  }
  return media;
}

export function saveBlogMedia(media: BlogMedia): boolean {
  return write('blog.media', media);
}

// ---------- 收藏夹 ----------

export interface Collection {
  id: string;
  name: string;
  /** 收藏的文章 / 动态 id 列表 */
  postIds: string[];
  createdAt: number;
  updatedAt: number;
}

export function loadCollections(): Collection[] {
  const raw = read<Partial<Collection>[]>('collections', []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object' && typeof item.id === 'string')
    .map((item) => ({
      id: item.id as string,
      name: typeof item.name === 'string' && item.name.trim() ? item.name : '未命名收藏夹',
      postIds: Array.isArray(item.postIds)
        ? item.postIds.filter((id): id is string => typeof id === 'string')
        : [],
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    }));
}

export function saveCollections(collections: Collection[]): boolean {
  return write('collections', collections);
}

// ---------- 番茄钟 ----------

export type PomodoroMode = 'focus' | 'short' | 'long';

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = {
  focus: 25,
  short: 5,
  long: 15,
};

export const DEFAULT_POMODORO_STATS: PomodoroStats = {
  totalSessions: 0,
  totalMinutes: 0,
  days: {},
};

export function loadPomodoroSettings(): PomodoroSettings {
  return { ...DEFAULT_POMODORO_SETTINGS, ...read<Partial<PomodoroSettings>>('pomodoro.settings', {}) };
}

export function savePomodoroSettings(settings: PomodoroSettings): boolean {
  return write('pomodoro.settings', settings);
}

export function loadPomodoroStats(): PomodoroStats {
  const stats = read<Partial<PomodoroStats>>('pomodoro.stats', {});
  return {
    totalSessions: stats.totalSessions ?? 0,
    totalMinutes: stats.totalMinutes ?? 0,
    days: stats.days ?? {},
  };
}

export function savePomodoroStats(stats: PomodoroStats): boolean {
  return write('pomodoro.stats', stats);
}

/** 完成一个番茄后累加统计（按今天归集，用于日历/主页展示） */
export function recordPomodoro(minutes: number): PomodoroStats {
  const stats = loadPomodoroStats();
  const today = isoDay();
  const day = stats.days[today] ?? { date: today, sessions: 0, minutes: 0 };
  day.sessions += 1;
  day.minutes += minutes;
  stats.days[today] = day;
  stats.totalSessions += 1;
  stats.totalMinutes += minutes;
  savePomodoroStats(stats);
  return stats;
}

// ---------- 番茄钟会话（跨路由 / 刷新保持） ----------

export interface PomodoroSession {
  mode: PomodoroMode;
  running: boolean;
  /** 结束时刻的绝对时间戳（ms）；暂停时为 null */
  deadline: number | null;
  /** 暂停时剩余的秒数 */
  remaining: number;
  /** 本轮已完成的专注次数，用于每 4 个番茄进长休息 */
  cycle: number;
}

export function loadPomodoroSession(): PomodoroSession | null {
  const raw = read<PomodoroSession | null>('pomodoro.session', null);
  if (!raw || typeof raw !== 'object') return null;
  if (!['focus', 'short', 'long'].includes(raw.mode)) return null;
  if (typeof raw.remaining !== 'number' || !Number.isFinite(raw.remaining)) return null;
  return {
    mode: raw.mode,
    running: Boolean(raw.running),
    deadline:
      typeof raw.deadline === 'number' && Number.isFinite(raw.deadline) ? raw.deadline : null,
    remaining: Math.max(0, Math.round(raw.remaining)),
    cycle: Number.isFinite(raw.cycle) ? Math.max(0, Math.round(raw.cycle)) : 0,
  };
}

export function savePomodoroSession(session: PomodoroSession | null): boolean {
  return write('pomodoro.session', session);
}

// ---------- 番茄钟：笔记 & 显示偏好 ----------

export interface PomodoroPlanTask {
  id: string;
  text: string;
  done: boolean;
  createdAt: number;
}

export interface PomodoroPlanDay {
  date: string;
  tasks: PomodoroPlanTask[];
  updatedAt: number;
}

export type PomodoroPlanHistory = Record<string, PomodoroPlanDay>;

export interface PomodoroNotes {
  /** 今日计划输入草稿 */
  plan: string;
  /** 目前进度 */
  progress: string;
  /** 已提交的今日计划标签（含之前未完成的结转任务） */
  tasks: PomodoroPlanTask[];
  /** 这组今日计划所属的日期（YYYY-MM-DD），用于跨日结转 */
  planDate: string;
  updatedAt: number;
}

function normalizePlanTasks(value: unknown): PomodoroPlanTask[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item) || typeof item.text !== 'string') return [];
    const text = item.text.trim();
    if (!text) return [];
    return [
      {
        id: typeof item.id === 'string' && item.id ? item.id : uid(),
        text,
        done: Boolean(item.done),
        createdAt:
          typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
            ? item.createdAt
            : Date.now(),
      },
    ];
  });
}

export function loadPomodoroNotes(): PomodoroNotes {
  const raw = read<Partial<PomodoroNotes>>('pomodoro.notes', {});
  return {
    plan: raw.plan ?? '',
    progress: raw.progress ?? '',
    tasks: normalizePlanTasks(raw.tasks),
    planDate:
      typeof raw.planDate === 'string' && raw.planDate ? raw.planDate : isoDay(),
    updatedAt: raw.updatedAt ?? 0,
  };
}

export function loadPomodoroPlanHistory(): PomodoroPlanHistory {
  const raw = read<Record<string, unknown>>('pomodoro.planDays', {});
  if (!isRecord(raw)) return {};
  const history: PomodoroPlanHistory = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue;
    const date = typeof value.date === 'string' && value.date ? value.date : key;
    history[key] = {
      date,
      tasks: normalizePlanTasks(value.tasks),
      updatedAt:
        typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt)
          ? value.updatedAt
          : 0,
    };
  }
  return history;
}

export function savePomodoroPlanHistory(history: PomodoroPlanHistory): boolean {
  return write('pomodoro.planDays', history);
}

export function savePomodoroNotes(notes: PomodoroNotes): boolean {
  const ok = write('pomodoro.notes', notes);
  if (!ok) return false;
  const history = loadPomodoroPlanHistory();
  history[notes.planDate] = {
    date: notes.planDate,
    tasks: notes.tasks,
    updatedAt: notes.updatedAt || Date.now(),
  };
  write('pomodoro.planDays', history);
  return true;
}

/**
 * 跨日结转：
 * - 前一天的任务快照保留在 planDays 中（已完成/未完成都可在月历里查看）；
 * - 已完成的任务不进入下一天；
 * - 未完成任务继续保留（createdAt 不变，界面据此计算 DAYn）；
 * - planDate 更新为今天。
 */
export function rolloverPomodoroPlan(today: string = isoDay()): PomodoroNotes {
  const notes = loadPomodoroNotes();
  if (notes.planDate >= today) return notes;

  const now = Date.now();
  const history = loadPomodoroPlanHistory();
  history[notes.planDate] = {
    date: notes.planDate,
    tasks: notes.tasks,
    updatedAt: now,
  };
  const carried = notes.tasks.filter((task) => !task.done);
  const next: PomodoroNotes = {
    ...notes,
    planDate: today,
    tasks: carried,
    updatedAt: now,
  };
  savePomodoroPlanHistory(history);
  savePomodoroNotes(next);
  return next;
}

const POMODORO_DEMO_FLAG = 'cogniship:pomodoro-demo-v1';

/**
 * 一次性示例数据：当前月过去约 10 天的计划/完成情况与番茄统计、今天 3 个番茄，
 * 以及 4 个今日计划（含 DAY2/DAY3 的结转未完成任务和 1 个已完成任务）。
 * 只投放一次；写入失败不影响正常使用。
 */
export function seedPomodoroDemoData(): void {
  try {
    if (typeof localStorage === 'undefined' || !isSeedAccountActive() || localStorage.getItem(POMODORO_DEMO_FLAG)) return;
    const now = new Date();
    const today = isoDay(now);

    let notes = loadPomodoroNotes();
    if (notes.planDate < today) notes = rolloverPomodoroPlan(today);

    const hasDemo = notes.tasks.some((task) => task.id.startsWith('demo-'));
    if (!hasDemo) {
      const at = (daysAgo: number, hour = 10) =>
        new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour, 0, 0).getTime();
      const demoTasks: PomodoroPlanTask[] = [
        { id: 'demo-day3', text: '复习英语单词 Unit 5', done: false, createdAt: at(2) },
        { id: 'demo-day2', text: '整理上周的算法笔记', done: false, createdAt: at(1) },
        { id: 'demo-today', text: '完成番茄钟页面改版', done: false, createdAt: at(0) },
        { id: 'demo-done', text: '回顾今天的课堂笔记', done: true, createdAt: at(0, 9) },
      ];
      notes = {
        ...notes,
        planDate: today,
        tasks: [...notes.tasks, ...demoTasks],
        updatedAt: Date.now(),
      };
      savePomodoroNotes(notes);
    }

    const history = loadPomodoroPlanHistory();
    const stats = loadPomodoroStats();
    let addedSessions = 0;
    let addedMinutes = 0;

    const taskPool = [
      '背 50 个英语单词',
      '刷两篇阅读理解',
      '整理线性代数错题',
      '复习数据结构树章节',
      '完成课程实验报告',
      '看一节算法导论公开课',
      '整理课堂笔记',
      '运动 20 分钟',
      '复盘今天的番茄钟记录',
    ];

    const pastDates: Date[] = [];
    for (let day = 1; day < now.getDate(); day += 1) {
      pastDates.push(new Date(now.getFullYear(), now.getMonth(), day));
    }
    const wanted = Math.min(10, pastDates.length);
    const selected: Date[] = [];
    for (let i = 0; i < wanted; i += 1) {
      const index = Math.round((i * (pastDates.length - 1)) / Math.max(1, wanted - 1));
      const date = pastDates[index];
      if (date && !selected.some((item) => isoDay(item) === isoDay(date))) selected.push(date);
    }

    selected.forEach((date, index) => {
      const iso = isoDay(date);
      const sessions = 2 + ((date.getDate() + index) % 4);
      const minutes = sessions * 25;
      if (!stats.days[iso]) {
        stats.days[iso] = { date: iso, sessions, minutes };
        addedSessions += sessions;
        addedMinutes += minutes;
      }
      if (!history[iso]) {
        const base = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 10, 0, 0).getTime();
        const carriedDay = new Date(
          date.getFullYear(),
          date.getMonth(),
          date.getDate() - 1,
          10,
          0,
          0,
        ).getTime();
        const first = taskPool[(date.getDate() + 1) % taskPool.length];
        const second = taskPool[(date.getDate() + 4) % taskPool.length];
        const third = taskPool[(date.getDate() + 7) % taskPool.length];
        history[iso] = {
          date: iso,
          tasks: [
            { id: `demo-hist-${iso}-1`, text: first, done: true, createdAt: base },
            { id: `demo-hist-${iso}-2`, text: second, done: index % 3 !== 0, createdAt: carriedDay },
            { id: `demo-hist-${iso}-3`, text: third, done: index % 2 === 0, createdAt: base },
          ],
          updatedAt: base + 8 * 60 * 60 * 1000,
        };
      }
    });

    if (!stats.days[today]) {
      stats.days[today] = { date: today, sessions: 3, minutes: 75 };
      addedSessions += 3;
      addedMinutes += 75;
    }

    stats.totalSessions += addedSessions;
    stats.totalMinutes += addedMinutes;
    write('pomodoro.stats', stats);
    write('pomodoro.planDays', history);
    localStorage.setItem(POMODORO_DEMO_FLAG, '1');
  } catch {
    // 示例数据只是方便测试；写入失败不影响正常使用
  }
}

export type PomodoroDisplay = 'analog' | 'digital';

export function loadPomodoroDisplay(): PomodoroDisplay {
  return read<PomodoroDisplay>('pomodoro.display', 'analog') === 'digital' ? 'digital' : 'analog';
}

export function savePomodoroDisplay(display: PomodoroDisplay): boolean {
  return write('pomodoro.display', display);
}

// ---------- 番茄钟：白噪背景音偏好 ----------

export interface PomodoroAmbient {
  trackId: string;
  /** 0..1 */
  volume: number;
}

export const DEFAULT_POMODORO_AMBIENT: PomodoroAmbient = {
  trackId: 'white-noise',
  volume: 0.4,
};

export function loadPomodoroAmbient(): PomodoroAmbient {
  const raw = read<Partial<PomodoroAmbient>>('pomodoro.ambient', {});
  return {
    trackId:
      typeof raw.trackId === 'string' && raw.trackId
        ? raw.trackId
        : DEFAULT_POMODORO_AMBIENT.trackId,
    volume:
      typeof raw.volume === 'number' && Number.isFinite(raw.volume)
        ? Math.min(1, Math.max(0, raw.volume))
        : DEFAULT_POMODORO_AMBIENT.volume,
  };
}

export function savePomodoroAmbient(ambient: PomodoroAmbient): boolean {
  return write('pomodoro.ambient', ambient);
}

// ---------- 图片压缩 ----------

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = src;
  });
}

/**
 * 把用户上传的图片压缩成 JPEG dataURL。
 * - 最长边压到 maxDim（默认 1280），品质 0.82，成品通常 100~300KB；
 * - 用 objectURL 直接读文件，而不是 FileReader 的 base64：省掉约 1/3 的字符串内存；
 * - GIF/透明 PNG 会落到白底上（作品图统一按位图处理，足够）。
 */
export async function fileToCompressedDataURL(
  file: File,
  maxDim = 1280,
  quality = 0.82,
): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前浏览器无法处理图片');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    // 释放解码结果，避免连续上传时内存堆积
    URL.revokeObjectURL(url);
  }
}

// ---------- 数据备份 / 恢复 / 占用 ----------

export type BackupKey =
  | 'profile'
  | 'calendar'
  | 'posts'
  | 'blog.media'
  | 'collections'
  | 'pomodoro.settings'
  | 'pomodoro.stats'
  | 'pomodoro.notes'
  | 'pomodoro.planDays'
  | 'pomodoro.display'
  | 'pomodoro.ambient';

export interface AppBackup {
  app: 'shizhou';
  version: 1;
  exportedAt: string;
  data: Record<BackupKey, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 导出全部持久化数据（不含正在跑的计时会话） */
export function createBackup(): AppBackup {
  return {
    app: 'shizhou',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: {
      profile: loadProfile(),
      calendar: loadCalendar(),
      posts: loadPosts(),
      'blog.media': loadBlogMedia(),
      collections: loadCollections(),
      'pomodoro.settings': loadPomodoroSettings(),
      'pomodoro.stats': loadPomodoroStats(),
      'pomodoro.notes': loadPomodoroNotes(),
      'pomodoro.planDays': loadPomodoroPlanHistory(),
      'pomodoro.display': loadPomodoroDisplay(),
      'pomodoro.ambient': loadPomodoroAmbient(),
    },
  };
}

/** 校验并恢复备份；成功后面板应刷新页面以重新加载各页状态 */
export function restoreBackup(raw: unknown): { ok: true } | { ok: false; error: string } {
  if (!isRecord(raw) || raw.app !== 'shizhou' || raw.version !== 1 || !isRecord(raw.data)) {
    return { ok: false, error: '不是识舟导出的备份文件，或者文件已损坏。' };
  }

  const data = raw.data;
  const profile = data.profile;
  const calendar = data.calendar;
  const posts = data.posts;
  const blogMediaRaw = data['blog.media'];
  const collectionsRaw = data.collections;
  const settings = data['pomodoro.settings'];
  const stats = data['pomodoro.stats'];
  const notes = data['pomodoro.notes'];
  const planDaysRaw = data['pomodoro.planDays'];
  const display = data['pomodoro.display'];
  const ambient = data['pomodoro.ambient'];

  if (
    !isRecord(profile) ||
    !Array.isArray(calendar) ||
    !Array.isArray(posts) ||
    !isRecord(settings) ||
    !isRecord(stats) ||
    !isRecord(stats.days) ||
    !isRecord(notes) ||
    (display !== 'analog' && display !== 'digital')
  ) {
    return { ok: false, error: '备份内容不完整，缺少必需的数据字段。' };
  }

  const calendarOk = calendar.every(
    (item) =>
      isRecord(item) &&
      typeof item.id === 'string' &&
      typeof item.date === 'string' &&
      typeof item.title === 'string',
  );
  const postsOk = posts.every(
    (item) =>
      isRecord(item) &&
      typeof item.id === 'string' &&
      typeof item.title === 'string' &&
      typeof item.content === 'string' &&
      Array.isArray(item.tags),
  );
  if (!calendarOk || !postsOk) {
    return { ok: false, error: '备份里的日历或心得条目格式不正确。' };
  }

  const ambientOk =
    ambient === undefined ||
    (isRecord(ambient) &&
      typeof ambient.trackId === 'string' &&
      typeof ambient.volume === 'number' &&
      Number.isFinite(ambient.volume));
  if (!ambientOk) {
    return { ok: false, error: '备份里的背景音设置格式不正确。' };
  }

  // planDays 是后加的字段：旧备份没有时按空历史恢复
  if (planDaysRaw !== undefined && !isRecord(planDaysRaw)) {
    return { ok: false, error: '备份里的每日计划历史格式不正确。' };
  }
  const planDays = planDaysRaw ?? {};

  // blog.media 是后加的字段：旧备份没有时按空图片表恢复
  if (
    blogMediaRaw !== undefined &&
    (!isRecord(blogMediaRaw) ||
      Object.values(blogMediaRaw).some((value) => typeof value !== 'string'))
  ) {
    return { ok: false, error: '备份里的文章图片数据格式不正确。' };
  }
  const blogMedia = blogMediaRaw ?? {};

  // collections 是后加的字段：旧备份没有它时按空收藏夹恢复
  let collections: unknown[] = [];
  if (collectionsRaw !== undefined) {
    if (!Array.isArray(collectionsRaw)) {
      return { ok: false, error: '备份里的收藏夹格式不正确。' };
    }
    const collectionsOk = collectionsRaw.every(
      (item) =>
        isRecord(item) &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        Array.isArray(item.postIds) &&
        item.postIds.every((id) => typeof id === 'string'),
    );
    if (!collectionsOk) {
      return { ok: false, error: '备份里的收藏夹格式不正确。' };
    }
    collections = collectionsRaw;
  }

  const written = [
    write('profile', profile),
    write('calendar', calendar),
    write('posts', posts),
    write('blog.media', blogMedia),
    write('collections', collections),
    write('pomodoro.settings', settings),
    write('pomodoro.stats', stats),
    write('pomodoro.notes', notes),
    write('pomodoro.planDays', planDays),
    write('pomodoro.display', display),
    ...(ambient === undefined ? [] : [write('pomodoro.ambient', ambient)]),
  ];
  if (written.some((ok) => !ok)) {
    return { ok: false, error: '写入本地存储失败，可能是存储空间不足。请清理后重试。' };
  }

  // 不要恢复旧的计时会话：避免导入后莫名其妙地继续跑表
  try {
    localStorage.removeItem(getActiveDataPrefix() + 'pomodoro.session');
  } catch {
    // 忽略
  }
  return { ok: true };
}

/** 估算当前站点在 localStorage 里的占用（UTF-16，约 2 字节/字符） */
export function localDataUsage(): { bytes: number; entries: number } {
  let chars = 0;
  let entries = 0;
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !isActiveDataKey(key)) continue;
      entries += 1;
      chars += key.length + (localStorage.getItem(key)?.length ?? 0);
    }
  } catch {
    return { bytes: 0, entries: 0 };
  }
  return { bytes: chars * 2, entries };
}

/** 清空本站的全部本地数据（用于重新开始 / 清理存储） */
export function clearAllLocalData(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && isActiveDataKey(key)) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    // 忽略
  }
}
