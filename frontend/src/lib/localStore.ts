// ============================================================
// 识舟 · 本地数据层
// 番茄钟 / 学习日历（含作品图）/ 博客（资料 + 帖子）先落本地 localStorage，
// 让前端能独立运行、即时预览设计；图片经 canvas 压缩为 JPEG 后再存，控制体积。
// 后续要多人共享或跨设备同步时，把这里的读写替换成后端 API 即可（接口已按资源分层）。
// ============================================================

const PREFIX = 'shizhou:';

export interface Profile {
  name: string;
  bio: string;
  avatar: string | null; // base64 dataURL
}

export interface CalendarEntry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  note: string;
  image: string | null; // base64 dataURL（已压缩）
  createdAt: number;
}

export interface BlogPost {
  id: string;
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
    const raw = localStorage.getItem(PREFIX + key);
    if (raw == null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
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
};

export function loadProfile(): Profile {
  return { ...DEFAULT_PROFILE, ...read<Partial<Profile>>('profile', {}) };
}

export function saveProfile(profile: Profile): boolean {
  return write('profile', profile);
}

// ---------- 学习日历 ----------

export function loadCalendar(): CalendarEntry[] {
  return read<CalendarEntry[]>('calendar', []);
}

export function saveCalendar(entries: CalendarEntry[]): boolean {
  return write('calendar', entries);
}

// ---------- 博客 ----------

export function loadPosts(): BlogPost[] {
  return read<BlogPost[]>('posts', []);
}

export function savePosts(posts: BlogPost[]): boolean {
  return write('posts', posts);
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

export interface PomodoroNotes {
  /** 今日计划 */
  plan: string;
  /** 目前进度 */
  progress: string;
  updatedAt: number;
}

export function loadPomodoroNotes(): PomodoroNotes {
  const raw = read<Partial<PomodoroNotes>>('pomodoro.notes', {});
  return {
    plan: raw.plan ?? '',
    progress: raw.progress ?? '',
    updatedAt: raw.updatedAt ?? 0,
  };
}

export function savePomodoroNotes(notes: PomodoroNotes): boolean {
  return write('pomodoro.notes', notes);
}

export type PomodoroDisplay = 'analog' | 'digital';

export function loadPomodoroDisplay(): PomodoroDisplay {
  return read<PomodoroDisplay>('pomodoro.display', 'analog') === 'digital' ? 'digital' : 'analog';
}

export function savePomodoroDisplay(display: PomodoroDisplay): boolean {
  return write('pomodoro.display', display);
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
  | 'pomodoro.settings'
  | 'pomodoro.stats'
  | 'pomodoro.notes'
  | 'pomodoro.display';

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
      'pomodoro.settings': loadPomodoroSettings(),
      'pomodoro.stats': loadPomodoroStats(),
      'pomodoro.notes': loadPomodoroNotes(),
      'pomodoro.display': loadPomodoroDisplay(),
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
  const settings = data['pomodoro.settings'];
  const stats = data['pomodoro.stats'];
  const notes = data['pomodoro.notes'];
  const display = data['pomodoro.display'];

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

  const written = [
    write('profile', profile),
    write('calendar', calendar),
    write('posts', posts),
    write('pomodoro.settings', settings),
    write('pomodoro.stats', stats),
    write('pomodoro.notes', notes),
    write('pomodoro.display', display),
  ];
  if (written.some((ok) => !ok)) {
    return { ok: false, error: '写入本地存储失败，可能是存储空间不足。请清理后重试。' };
  }

  // 不要恢复旧的计时会话：避免导入后莫名其妙地继续跑表
  try {
    localStorage.removeItem(PREFIX + 'pomodoro.session');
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
      if (!key || !key.startsWith(PREFIX)) continue;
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
      if (key && key.startsWith(PREFIX)) keys.push(key);
    }
    keys.forEach((key) => localStorage.removeItem(key));
  } catch {
    // 忽略
  }
}
