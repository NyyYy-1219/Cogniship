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

function write<T>(key: string, value: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // 存储已满或不可用（如隐私模式）：静默降级，界面仍可用，只是刷新后数据丢失。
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

export function saveProfile(profile: Profile): void {
  write('profile', profile);
}

// ---------- 学习日历 ----------

export function loadCalendar(): CalendarEntry[] {
  return read<CalendarEntry[]>('calendar', []);
}

export function saveCalendar(entries: CalendarEntry[]): void {
  write('calendar', entries);
}

// ---------- 博客 ----------

export function loadPosts(): BlogPost[] {
  return read<BlogPost[]>('posts', []);
}

export function savePosts(posts: BlogPost[]): void {
  write('posts', posts);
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

export function savePomodoroSettings(settings: PomodoroSettings): void {
  write('pomodoro.settings', settings);
}

export function loadPomodoroStats(): PomodoroStats {
  const stats = read<Partial<PomodoroStats>>('pomodoro.stats', {});
  return {
    totalSessions: stats.totalSessions ?? 0,
    totalMinutes: stats.totalMinutes ?? 0,
    days: stats.days ?? {},
  };
}

export function savePomodoroStats(stats: PomodoroStats): void {
  write('pomodoro.stats', stats);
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

export function savePomodoroSession(session: PomodoroSession | null): void {
  write('pomodoro.session', session);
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

export function savePomodoroNotes(notes: PomodoroNotes): void {
  write('pomodoro.notes', notes);
}

export type PomodoroDisplay = 'analog' | 'digital';

export function loadPomodoroDisplay(): PomodoroDisplay {
  return read<PomodoroDisplay>('pomodoro.display', 'analog') === 'digital' ? 'digital' : 'analog';
}

export function savePomodoroDisplay(display: PomodoroDisplay): void {
  write('pomodoro.display', display);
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
