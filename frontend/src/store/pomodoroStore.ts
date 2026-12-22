import { create } from 'zustand';
import {
  loadPomodoroSession,
  loadPomodoroSettings,
  loadPomodoroStats,
  recordPomodoro,
  savePomodoroSession,
  savePomodoroSettings,
  seedPomodoroDemoData,
  type PomodoroMode,
  type PomodoroSettings,
  type PomodoroStats,
} from '../lib/localStore';
import { playChime } from '../utils/chime';

// 首次加载时投放一份示例数据（本月每日计划/番茄统计 + 今日结转任务），
// 必须在创建 store 前执行，store 初始化时才能读到带示例数据的统计。
seedPomodoroDemoData();

export const MODE_LABEL: Record<PomodoroMode, string> = {
  focus: '专注',
  short: '短休息',
  long: '长休息',
};

export function minutesOf(mode: PomodoroMode, settings: PomodoroSettings): number {
  if (mode === 'focus') return settings.focus;
  if (mode === 'short') return settings.short;
  return settings.long;
}

interface PomodoroState {
  settings: PomodoroSettings;
  stats: PomodoroStats;
  mode: PomodoroMode;
  running: boolean;
  /** 结束时刻（绝对时间戳）。暂停时为 null */
  deadline: number | null;
  remaining: number;
  cycle: number;
  notice: string;
  toggle: () => void;
  /** 终止整个循环：停表、回到专注起点、清空本轮计数 */
  stop: () => void;
  switchMode: (mode: PomodoroMode) => void;
  applySettings: (settings: PomodoroSettings) => void;
  clearNotice: () => void;
}

/**
 * 计时器放在模块作用域，而不是组件里。
 * 这样切换路由（组件卸载）不会停表 —— 这正是原来「切页面就停」的根因。
 */
const TICK_MS = 250;
let tickerId: number | null = null;

function stopTicker(): void {
  if (tickerId !== null) {
    window.clearInterval(tickerId);
    tickerId = null;
  }
}

function startTicker(): void {
  if (tickerId !== null) return;
  tickerId = window.setInterval(() => {
    const state = usePomodoroStore.getState();
    if (!state.running || state.deadline == null) return;

    const left = Math.max(0, Math.round((state.deadline - Date.now()) / 1000));
    if (left !== state.remaining) usePomodoroStore.setState({ remaining: left });
    if (left === 0) settleRound(true);
  }, TICK_MS);
}

function persistSession(): void {
  const { mode, running, deadline, remaining, cycle } = usePomodoroStore.getState();
  savePomodoroSession({ mode, running, deadline, remaining, cycle });
}

/** 系统通知：只在用户已授权时弹，不主动骚扰 */
function notify(title: string, body: string): void {
  try {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;
    new Notification(title, { body });
  } catch {
    // 忽略
  }
}

function requestNotifyPermission(): void {
  try {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'default') void Notification.requestPermission();
  } catch {
    // 忽略
  }
}

/**
 * 一轮走到 0：结算并切到下一个模式。
 *
 * autoContinue 为 true 时（正常计时）自动接着跑下一轮，形成
 * 专注 → 短休 → 专注 …… → 第 4 个后长休 的自动循环。
 *
 * 如果这一轮早就该结束、却拖了很久才真正触发（标签页被浏览器节流、
 * 电脑休眠、合盖），说明主人多半不在，就不自动续下一轮，停在暂停态，
 * 免得一晚上无人值守刷出几十个番茄把统计刷爆。
 */
function settleRound(autoContinue: boolean): void {
  const state = usePomodoroStore.getState();
  const late = state.deadline != null ? Date.now() - state.deadline : 0;
  stopTicker();
  playChime();

  const shouldContinue = autoContinue && late <= 5 * 60 * 1000;

  if (state.mode === 'focus') {
    const stats = recordPomodoro(state.settings.focus);
    const cycle = state.cycle + 1;
    const next: PomodoroMode = cycle % 4 === 0 ? 'long' : 'short';
    const duration = minutesOf(next, state.settings) * 60;

    usePomodoroStore.setState({
      stats,
      cycle,
      mode: next,
      running: shouldContinue,
      deadline: shouldContinue ? Date.now() + duration * 1000 : null,
      remaining: duration,
      notice: shouldContinue
        ? `完成第 ${cycle} 个番茄，自动进入 ${duration / 60} 分钟${MODE_LABEL[next]}。`
        : `完成第 ${cycle} 个番茄。离开较久，已暂停，点「继续」进入休息。`,
    });
    persistSession();
    if (shouldContinue) startTicker();
    notify(
      '番茄完成',
      shouldContinue
        ? `自动进入${MODE_LABEL[next]}，${duration / 60} 分钟。`
        : `休息 ${duration / 60} 分钟，点继续开始。`,
    );
    return;
  }

  // 休息结束 → 自动开始新的专注
  const duration = state.settings.focus * 60;
  usePomodoroStore.setState({
    mode: 'focus',
    running: shouldContinue,
    deadline: shouldContinue ? Date.now() + duration * 1000 : null,
    remaining: duration,
    notice: shouldContinue ? '休息结束，自动开始新的专注。' : '休息结束，已暂停。',
  });
  persistSession();
  if (shouldContinue) startTicker();
  notify('休息结束', shouldContinue ? `自动开始 ${duration / 60} 分钟专注。` : '点继续开始专注。');
}

function buildInitialState(): Pick<
  PomodoroState,
  'settings' | 'stats' | 'mode' | 'running' | 'deadline' | 'remaining' | 'cycle'
> {
  const settings = loadPomodoroSettings();
  const stats = loadPomodoroStats();
  const session = loadPomodoroSession();

  if (!session) {
    return {
      settings,
      stats,
      mode: 'focus',
      running: false,
      deadline: null,
      remaining: minutesOf('focus', settings) * 60,
      cycle: 0,
    };
  }

  const mode = session.mode;
  let running = session.running && session.deadline != null;
  let remaining = session.remaining;

  if (running && session.deadline != null) {
    remaining = Math.max(0, Math.round((session.deadline - Date.now()) / 1000));
    if (remaining <= 0) running = false; // 已过期，交给下面补结算
  }
  if (!running) {
    remaining = Math.max(0, session.remaining);
  }

  return { settings, stats, mode, running, deadline: running ? session.deadline : null, remaining, cycle: session.cycle };
}

export const usePomodoroStore = create<PomodoroState>((set, get) => ({
  ...buildInitialState(),
  notice: '',

  toggle: () => {
    const { running, remaining, deadline } = get();

    if (running) {
      // 暂停：把剩余秒数固化下来，清掉 deadline
      const left = deadline != null ? Math.max(0, Math.round((deadline - Date.now()) / 1000)) : remaining;
      stopTicker();
      set({ running: false, deadline: null, remaining: left });
      persistSession();
      return;
    }

    if (remaining <= 0) return;
    set({ running: true, deadline: Date.now() + remaining * 1000, notice: '' });
    startTicker();
    persistSession();
    requestNotifyPermission();
  },

  stop: () => {
    stopTicker();
    const { settings } = get();
    set({
      mode: 'focus',
      running: false,
      deadline: null,
      remaining: minutesOf('focus', settings) * 60,
      cycle: 0,
      notice: '已终止本轮循环。',
    });
    persistSession();
  },

  switchMode: (mode) => {
    stopTicker();
    const { settings } = get();
    set({ mode, running: false, deadline: null, remaining: minutesOf(mode, settings) * 60, notice: '' });
    persistSession();
  },

  applySettings: (settings) => {
    stopTicker();
    const { mode } = get();
    savePomodoroSettings(settings);
    set({
      settings,
      running: false,
      deadline: null,
      remaining: minutesOf(mode, settings) * 60,
      notice: '时长设置已保存。',
    });
    persistSession();
  },

  clearNotice: () => set({ notice: '' }),
}));

// 页面重新打开时：
// 1) 若会话仍在进行，接着跑（表不会因为重开页面而归零）
// 2) 若结束时刻在 1 小时内已过，视为「离开期间完成」，补记一次
const initial = buildInitialState();
const session = loadPomodoroSession();

if (initial.running) {
  startTicker();
}

if (session?.running && session.deadline != null) {
  const overdue = Date.now() - session.deadline;
  if (overdue >= 0 && overdue < 60 * 60 * 1000) {
    // 离开期间刚好到点：补记这一轮，但不自动续下一轮
    settleRound(false);
  } else if (overdue >= 60 * 60 * 1000) {
    // 太久以前的事了：不补记、也不续跑，只把状态收回到一轮新的专注
    usePomodoroStore.setState({
      mode: 'focus',
      running: false,
      deadline: null,
      remaining: usePomodoroStore.getState().settings.focus * 60,
      notice: '上次计时已过期，已重置。',
    });
    persistSession();
  }
}
