import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  DEFAULT_POMODORO_SETTINGS,
  isoDay,
  loadPomodoroAmbient,
  loadPomodoroDisplay,
  loadPomodoroPlanHistory,
  rolloverPomodoroPlan,
  savePomodoroAmbient,
  savePomodoroDisplay,
  savePomodoroNotes,
  uid,
  type PomodoroDisplay,
  type PomodoroMode,
  type PomodoroNotes,
  type PomodoroPlanTask,
  type PomodoroSettings,
} from '../lib/localStore';
import { MODE_LABEL, minutesOf, usePomodoroStore } from '../store/pomodoroStore';
import { formatMinutes } from '../utils/format';
import MomentsInkSwitch from '../components/MomentsInkSwitch';

const MODE_PHASE: Record<PomodoroMode, string> = {
  focus: 'FOCUS SESSION',
  short: 'SHORT BREAK',
  long: 'LONG BREAK',
};

type ClockPhase = 'idle' | 'leaving' | 'entering';

const CLOCK_PHASE_CLASS: Record<ClockPhase, string> = {
  idle: '',
  leaving: ' is-leaving',
  entering: ' is-entering',
};

/** 表盘 / 数字切换：先淡出当前视图，再淡入目标视图 */
const CLOCK_FADE_OUT_MS = 200;

type AmbienceId = 'white-noise' | 'rain' | 'sea-waves' | 'campfire' | 'forest-wind';
type SoundIconKind = AmbienceId | 'volume';

interface AmbienceTrack {
  id: AmbienceId;
  name: string;
  hint: string;
  src: string;
}

/**
 * 白噪音源：
 * - white-noise 来自 Wikimedia Commons（Public Domain，White noise.ogg 的 MP3 转码）
 * - 其余来自 Mixkit（Sound Effects Free License，预听文件）
 * 音源与许可记录在 public/audio/CREDITS.md。
 */
const AMBIENCE_TRACKS: AmbienceTrack[] = [
  {
    id: 'white-noise',
    name: '白噪音',
    hint: '平稳的宽带噪声，帮助屏蔽环境杂音',
    src: '/audio/white-noise.mp3',
  },
  {
    id: 'rain',
    name: '雨声',
    hint: '持续的长雨声，适合专注',
    src: '/audio/rain.mp3',
  },
  {
    id: 'sea-waves',
    name: '海浪',
    hint: '海浪拍打岩岸的声音',
    src: '/audio/sea-waves.mp3',
  },
  {
    id: 'campfire',
    name: '篝火',
    hint: '木柴燃烧的噼啪声',
    src: '/audio/campfire.mp3',
  },
  {
    id: 'forest-wind',
    name: '森林风声',
    hint: '欧洲森林的微风与鸟鸣',
    src: '/audio/forest.mp3',
  },
];

function SoundIcon({ kind, muted = false }: { kind: SoundIconKind; muted?: boolean }) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };

  if (kind === 'volume') {
    return (
      <svg {...common}>
        <path d="M4 9.5v5h3.5l4.5 3.5v-12L7.5 9.5H4Z" />
        {muted ? (
          <path d="m15.5 10 4 4M19.5 10l-4 4" />
        ) : (
          <path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.3 6.6a8 8 0 0 1 0 10.8" />
        )}
      </svg>
    );
  }

  if (kind === 'rain') {
    return (
      <svg {...common}>
        <path d="M7.5 14.5a4 4 0 0 1 .4-8 5.5 5.5 0 0 1 10.3 1.7A3.4 3.4 0 0 1 17.6 14.5H7.5Z" />
        <path d="M8.5 17.5 7.5 20M12.5 17.5 11.5 20M16.5 17.5 15.5 20" />
      </svg>
    );
  }

  if (kind === 'sea-waves') {
    return (
      <svg {...common}>
        <path d="M3 9.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
        <path d="M3 14.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0" />
      </svg>
    );
  }

  if (kind === 'campfire') {
    return (
      <svg {...common}>
        <path d="M12 3.5c1.3 2.7 4 4.1 4 7.4a4 4 0 0 1-8 0c0-1.2.4-2.2 1-3 .3 1 .8 1.6 1.5 2 .2-2.3.8-4.6 1.5-6.4Z" />
        <path d="M6.5 20.5 12 18l5.5 2.5" />
      </svg>
    );
  }

  if (kind === 'forest-wind') {
    return (
      <svg {...common}>
        <path d="M12 3 7.5 10h2.8L6.5 15.5H11V20h2v-4.5h4.5L14.7 10h2.8L12 3Z" />
      </svg>
    );
  }

  // 白噪音：起伏的声波线
  return (
    <svg {...common}>
      <path d="M3 12h2l1.6-5 2.2 11 2.2-8 1.8 5 1.4-3H21" />
    </svg>
  );
}

function clampMinutes(value: number, fallback: number, max: number): number {
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded) || rounded <= 0) return fallback;
  return Math.min(max, rounded);
}

/** 任务创建日到指定日期（本地日历）是第几天：当天 DAY1、次日 DAY2… */
function planDayNumber(createdAt: number, dateIso: string): number {
  const created = new Date(createdAt);
  const [year, month, day] = dateIso.split('-').map(Number);
  const target = new Date(year, (month || 1) - 1, day || 1);
  const a = new Date(created.getFullYear(), created.getMonth(), created.getDate()).getTime();
  const diff = Math.round((target.getTime() - a) / 86_400_000);
  return Math.max(1, diff + 1);
}

function GripIcon() {
  return (
    <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden="true">
      {[3, 8, 13].map((cy) => (
        <g key={cy}>
          <circle cx="2" cy={cy} r="1.2" />
          <circle cx="8" cy={cy} r="1.2" />
        </g>
      ))}
    </svg>
  );
}

/* ============================================================
   玻璃表盘：半透明圆盘 + 极细指针 + 外侧进度弧
   ============================================================ */
function GlassClock({ remaining, total }: { remaining: number; total: number }) {
  const size = 440;
  const c = size / 2;
  const discR = 132;
  const arcR = 154;
  const frac = total > 0 ? Math.max(0, Math.min(1, remaining / total)) : 0;
  const circumference = 2 * Math.PI * arcR;
  const secondAngle = ((remaining % 60) / 60) * 360;
  const handAngle = frac * 360;

  // 进度弧末端的小圆点
  const tipAngle = (-90 + frac * 360) * (Math.PI / 180);
  const tipX = c + arcR * Math.cos(tipAngle);
  const tipY = c + arcR * Math.sin(tipAngle);

  return (
    <svg className="shz-flat-clock" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="番茄钟表盘">
      <defs>
        <radialGradient id="shzDisc" cx="46%" cy="34%" r="72%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.98" />
          <stop offset="62%" stopColor="#f6faf9" stopOpacity="0.94" />
          <stop offset="100%" stopColor="#e8f1ee" stopOpacity="0.9" />
        </radialGradient>
        <filter id="shzGlow" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>

      {/* 外圈进度弧：一层柔光 + 一层实线 */}
      <circle
        cx={c}
        cy={c}
        r={arcR}
        fill="none"
        stroke="var(--shz-mint)"
        strokeWidth="12"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - frac)}
        transform={`rotate(-90 ${c} ${c})`}
        opacity="0.55"
        filter="url(#shzGlow)"
      />
      <circle
        cx={c}
        cy={c}
        r={arcR}
        fill="none"
        stroke="var(--shz-mint)"
        strokeWidth="11"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - frac)}
        transform={`rotate(-90 ${c} ${c})`}
      />
      <circle cx={tipX} cy={tipY} r="4" fill="var(--shz-teal)" />

      {/* 玻璃圆盘 */}
      <circle cx={c} cy={c} r={discR} fill="url(#shzDisc)" />
      <circle cx={c} cy={c} r={discR} fill="none" stroke="rgba(255,255,255,0.95)" strokeWidth="1.2" />
      <circle cx={c} cy={c} r={discR - 1.5} fill="none" stroke="rgba(10,10,10,0.05)" strokeWidth="1" />

      {/* 剩余指针（薄荷） */}
      <g transform={`rotate(${handAngle} ${c} ${c})`}>
        <line
          x1={c}
          y1={c + 10}
          x2={c}
          y2={c - discR + 26}
          stroke="var(--shz-teal)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </g>
      {/* 秒针（墨） */}
      <g transform={`rotate(${secondAngle} ${c} ${c})`}>
        <line
          x1={c}
          y1={c}
          x2={c}
          y2={c - discR + 44}
          stroke="var(--shz-ink)"
          strokeWidth="1.2"
          strokeLinecap="round"
          opacity="0.75"
        />
      </g>

      <circle cx={c} cy={c} r="4.5" fill="var(--shz-teal)" />
      <circle cx={c} cy={c} r="1.8" fill="#ffffff" />
    </svg>
  );
}

/* ============================================================
   时间 / 问候 / 天气
   ============================================================ */
const WEATHER_TEXT: Record<number, string> = {
  0: '晴',
  1: '晴间多云',
  2: '多云',
  3: '阴',
  45: '有雾',
  48: '雾凇',
  51: '毛毛雨',
  53: '小雨',
  55: '细雨',
  61: '小雨',
  63: '中雨',
  65: '大雨',
  71: '小雪',
  73: '中雪',
  75: '大雪',
  77: '雪粒',
  80: '阵雨',
  81: '强阵雨',
  82: '暴雨',
  85: '阵雪',
  86: '强阵雪',
  95: '雷阵雨',
  96: '雷雨冰雹',
  99: '强雷雨',
};

interface Weather {
  temp: number;
  text: string;
  place: string;
}

function useWeather(): Weather | null {
  const [weather, setWeather] = useState<Weather | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const abortTimer = window.setTimeout(() => controller.abort(), 8000);

    const fallback = { lat: 39.9042, lon: 116.4074, place: '北京' };

    const locate = (): Promise<{ lat: number; lon: number; place: string }> =>
      new Promise((resolve) => {
        if (!navigator.geolocation) {
          resolve(fallback);
          return;
        }
        const timer = window.setTimeout(() => resolve(fallback), 5000);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            window.clearTimeout(timer);
            resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude, place: '本地' });
          },
          () => {
            window.clearTimeout(timer);
            resolve(fallback);
          },
          { timeout: 4500, maximumAge: 600000 },
        );
      });

    const run = async () => {
      try {
        const { lat, lon, place } = await locate();
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
          '&current=temperature_2m,weather_code&timezone=auto';
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error('weather http ' + res.status);
        const json = await res.json();
        const temp = Math.round(Number(json?.current?.temperature_2m));
        const code = Number(json?.current?.weather_code);
        if (!Number.isFinite(temp)) throw new Error('bad payload');
        if (!cancelled) {
          setWeather({ temp, text: WEATHER_TEXT[code] ?? '未知', place });
        }
      } catch {
        // 网络/权限失败就静默不显示，不打扰主流程
      } finally {
        window.clearTimeout(abortTimer);
      }
    };

    void run();
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(abortTimer);
    };
  }, []);

  return weather;
}

/** 每秒更新一次的「现在」 */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

function greetingOf(hour: number): { text: string; icon: 'dawn' | 'sun' | 'moon' } {
  if (hour < 6) return { text: '夜深了', icon: 'moon' };
  if (hour < 9) return { text: '早上好', icon: 'dawn' };
  if (hour < 12) return { text: '上午好', icon: 'sun' };
  if (hour < 14) return { text: '中午好', icon: 'sun' };
  if (hour < 18) return { text: '下午好', icon: 'sun' };
  if (hour < 22) return { text: '晚上好', icon: 'moon' };
  return { text: '夜里好', icon: 'moon' };
}

function GreetIcon({ kind }: { kind: 'dawn' | 'sun' | 'moon' }) {
  const common = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  };
  if (kind === 'sun') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
      </svg>
    );
  }
  if (kind === 'dawn') {
    return (
      <svg {...common}>
        <path d="M3 18h18" />
        <path d="M7 18a5 5 0 0 1 10 0" />
        <path d="M12 6v2M5.6 9.6l1.4 1.4M18.4 9.6L17 11" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
    </svg>
  );
}

export default function Pomodoro() {
  const settings = usePomodoroStore((state) => state.settings);
  const stats = usePomodoroStore((state) => state.stats);
  const mode = usePomodoroStore((state) => state.mode);
  const running = usePomodoroStore((state) => state.running);
  const remaining = usePomodoroStore((state) => state.remaining);
  const cycle = usePomodoroStore((state) => state.cycle);
  const notice = usePomodoroStore((state) => state.notice);
  const toggle = usePomodoroStore((state) => state.toggle);
  const stop = usePomodoroStore((state) => state.stop);
  const switchMode = usePomodoroStore((state) => state.switchMode);
  const applySettings = usePomodoroStore((state) => state.applySettings);

  const [display, setDisplay] = useState<PomodoroDisplay>(() => loadPomodoroDisplay());
  const [clockView, setClockView] = useState<PomodoroDisplay>(display);
  const [clockPhase, setClockPhase] = useState<ClockPhase>('idle');
  const clockTimerRef = useRef<number | null>(null);
  const [notes, setNotes] = useState<PomodoroNotes>(() => rolloverPomodoroPlan());
  const [savedAt, setSavedAt] = useState(0);
  const [editingSettings, setEditingSettings] = useState(false);
  const [draft, setDraft] = useState<PomodoroSettings>(settings);
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverTaskId, setDragOverTaskId] = useState<string | null>(null);

  // —— 白噪背景音播放器 ——
  const [ambient, setAmbient] = useState(() => {
    const saved = loadPomodoroAmbient();
    const track = AMBIENCE_TRACKS.find((item) => item.id === saved.trackId) ?? AMBIENCE_TRACKS[0];
    return { trackId: track.id, volume: saved.volume };
  });
  const [ambientPlaying, setAmbientPlaying] = useState(false);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const playOnLoadRef = useRef(false);
  const activeAmbient =
    AMBIENCE_TRACKS.find((item) => item.id === ambient.trackId) ?? AMBIENCE_TRACKS[0];

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = ambient.volume;
  }, [ambient.volume]);

  useEffect(() => {
    const timer = window.setTimeout(() => savePomodoroAmbient(ambient), 200);
    return () => window.clearTimeout(timer);
  }, [ambient]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.load();
    if (playOnLoadRef.current) {
      playOnLoadRef.current = false;
      const promise = audio.play();
      if (promise) {
        promise
          .then(() => setAmbientPlaying(true))
          .catch(() => setAmbientPlaying(false));
      }
    }
  }, [activeAmbient.id]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      audio?.pause();
    };
  }, []);

  useEffect(() => {
    if (!volumeOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.shz-volume')) return;
      setVolumeOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [volumeOpen]);

  const toggleAmbient = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (ambientPlaying) {
      audio.pause();
      setAmbientPlaying(false);
      return;
    }
    audio.loop = true;
    void audio
      .play()
      .then(() => setAmbientPlaying(true))
      .catch(() => setAmbientPlaying(false));
  };

  const handleTrackClick = (id: AmbienceId) => {
    setVolumeOpen(false);
    if (id === ambient.trackId) {
      toggleAmbient();
      return;
    }
    playOnLoadRef.current = true;
    setAmbient((prev) => ({ ...prev, trackId: id }));
  };

  const setAmbientVolume = (volume: number) => {
    setAmbient((prev) => ({ ...prev, volume: Math.min(1, Math.max(0, volume)) }));
  };

  const submitPlan = () => {
    const texts = notes.plan
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (!texts.length) return;
    const stamp = Date.now();
    const created = texts.map((text, index) => ({
      id: uid(),
      text,
      done: false,
      createdAt: stamp + index,
    }));
    setNotes((prev) => ({
      ...prev,
      plan: '',
      tasks: [...prev.tasks, ...created],
      updatedAt: stamp,
    }));
  };

  const togglePlanTask = (id: string) => {
    setNotes((prev) => ({
      ...prev,
      tasks: prev.tasks.map((task) =>
        task.id === id ? { ...task, done: !task.done } : task,
      ),
      updatedAt: Date.now(),
    }));
  };

  const removePlanTask = (id: string) => {
    if (!notes.tasks.some((task) => task.id === id)) return;
    const next: PomodoroNotes = {
      ...notes,
      tasks: notes.tasks.filter((task) => task.id !== id),
      updatedAt: Date.now(),
    };
    setNotes(next);
    savePomodoroNotes(next);
    setDraggingTaskId((prev) => (prev === id ? null : prev));
    setDragOverTaskId((prev) => (prev === id ? null : prev));
  };

  const sortedPlanTasks = useMemo(
    () => [...notes.tasks.filter((task) => !task.done), ...notes.tasks.filter((task) => task.done)],
    [notes.tasks],
  );

  const reorderPlanTasks = (sourceId: string, targetId: string, after: boolean) => {
    setNotes((prev) => {
      const open = prev.tasks.filter((task) => !task.done);
      const done = prev.tasks.filter((task) => task.done);
      const source = open.find((task) => task.id === sourceId);
      const target = open.find((task) => task.id === targetId);
      if (!source || !target || source.id === target.id) return prev;
      const rest = open.filter((task) => task.id !== sourceId);
      const targetIndex = rest.findIndex((task) => task.id === targetId);
      if (targetIndex < 0) return prev;
      const insertAt = targetIndex + (after ? 1 : 0);
      const nextOpen = [...rest.slice(0, insertAt), source, ...rest.slice(insertAt)];
      return { ...prev, tasks: [...nextOpen, ...done], updatedAt: Date.now() };
    });
  };

  const handlePlanDragStart = (event: DragEvent<HTMLSpanElement>, task: PomodoroPlanTask) => {
    if (task.done) {
      event.preventDefault();
      return;
    }
    setDraggingTaskId(task.id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', task.id);
    try {
      const row = event.currentTarget.closest('.shz-plan-tag');
      if (row) event.dataTransfer.setDragImage(row, 16, 20);
    } catch {
      // 某些浏览器不支持自定义拖拽影像，不影响排序
    }
  };

  const handlePlanDragOver = (event: DragEvent<HTMLLIElement>, task: PomodoroPlanTask) => {
    if (!draggingTaskId || task.done) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDragOverTaskId((prev) => (prev === task.id ? prev : task.id));
  };

  const handlePlanDrop = (event: DragEvent<HTMLLIElement>, task: PomodoroPlanTask) => {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData('text/plain') || draggingTaskId;
    if (sourceId && sourceId !== task.id && !task.done) {
      const rect = event.currentTarget.getBoundingClientRect();
      const after = event.clientY > rect.top + rect.height / 2;
      reorderPlanTasks(sourceId, task.id, after);
    }
    setDraggingTaskId(null);
    setDragOverTaskId(null);
  };

  const handlePlanDragEnd = () => {
    setDraggingTaskId(null);
    setDragOverTaskId(null);
  };

  const now = useNow();
  const weather = useWeather();
  const today = isoDay();

  useEffect(() => {
    if (notes.planDate < today) return;
    const timer = window.setTimeout(() => {
      savePomodoroNotes({ ...notes, updatedAt: Date.now() });
      setSavedAt(Date.now());
    }, 600);
    return () => window.clearTimeout(timer);
  }, [notes, today]);

  useEffect(() => {
    if (notes.planDate >= today) return;
    const timer = window.setTimeout(() => {
      const next = rolloverPomodoroPlan(today);
      setNotes(next);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [today, notes.planDate]);

  const planHistory = loadPomodoroPlanHistory();
  const openPlanTasks = sortedPlanTasks.filter((task) => !task.done);
  const openRanks = new Map<string, number>();
  openPlanTasks.forEach((task, index) => {
    openRanks.set(task.id, index + 1);
  });

  const total = minutesOf(mode, settings) * 60;
  const progress = total > 0 ? 1 - remaining / total : 0;
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');

  const todayRecord = stats.days[today];

  const greeting = greetingOf(now.getHours());
  const clockNow = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const dateNow = `${now.getMonth() + 1}月${now.getDate()}日`;

  const minutesLeft = Math.ceil(remaining / 60);
  const caption =
    mode === 'focus'
      ? `还有 ${minutesLeft} 分钟进入${cycle % 4 === 3 ? '长休息' : '休息'}`
      : `还有 ${minutesLeft} 分钟回到专注`;

  const monthCells = useMemo(() => {
    const first = new Date(cursor.year, cursor.month, 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(cursor.year, cursor.month, 1 - offset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      return {
        iso: isoDay(date),
        day: date.getDate(),
        inMonth: date.getMonth() === cursor.month,
      };
    });
  }, [cursor]);

  const activeDays = monthCells.filter(
    (cell) => cell.inMonth && (stats.days[cell.iso]?.sessions ?? 0) > 0,
  ).length;

  const setDisplayMode = (next: PomodoroDisplay) => {
    if (next === display) return;
    setDisplay(next);
    savePomodoroDisplay(next);

    if (clockTimerRef.current !== null) {
      window.clearTimeout(clockTimerRef.current);
      clockTimerRef.current = null;
    }

    const motionOff =
      document.documentElement.dataset.motion === 'off' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (motionOff) {
      setClockPhase('idle');
      setClockView(next);
      return;
    }

    // 过渡中反向切换：取消尚未完成的淡出，保持在当前视图
    if (next === clockView) {
      setClockPhase('idle');
      return;
    }

    setClockPhase('leaving');
    clockTimerRef.current = window.setTimeout(() => {
      clockTimerRef.current = null;
      setClockPhase('entering');
      setClockView(next);
    }, CLOCK_FADE_OUT_MS);
  };

  useEffect(
    () => () => {
      if (clockTimerRef.current !== null) window.clearTimeout(clockTimerRef.current);
    },
    [],
  );

  const handleStop = () => {
    const inProgress = running || remaining !== total || cycle > 0;
    if (
      inProgress &&
      !window.confirm('终止本轮循环？当前这一轮的进度会丢弃，已完成的番茄仍会计入统计。')
    ) {
      return;
    }
    stop();
  };

  const saveSettings = () => {
    const clean: PomodoroSettings = {
      focus: clampMinutes(draft.focus, DEFAULT_POMODORO_SETTINGS.focus, 90),
      short: clampMinutes(draft.short, DEFAULT_POMODORO_SETTINGS.short, 30),
      long: clampMinutes(draft.long, DEFAULT_POMODORO_SETTINGS.long, 60),
    };
    applySettings(clean);
    setDraft(clean);
    setEditingSettings(false);
  };

  const shiftMonth = (delta: number) => {
    setCursor((prev) => {
      const date = new Date(prev.year, prev.month + delta, 1);
      return { year: date.getFullYear(), month: date.getMonth() };
    });
  };

  return (
    <div className="shz-flat">
      {/* ================= 左：计时 + 笔记 ================= */}
      <div className="shz-flat__left">
        <section className="shz-flat__timer">
          <div className="shz-flat__top">
            <span className="shz-flat__eyebrow">
              <b>02</b> FOCUS / 番茄钟
            </span>
            <MomentsInkSwitch
              checked={display === 'digital'}
              onChange={(digital) => setDisplayMode(digital ? 'digital' : 'analog')}
              label="显示方式"
              labelOff="表盘"
              labelOn="数字"
            />
          </div>

          {/* 左侧：已提交的今日计划标签 */}
          <aside className="shz-plan" aria-label="今日计划">
            <span className="shz-flat__eyebrow">TODAY / 今日计划</span>
            {sortedPlanTasks.length === 0 ? (
              <p className="shz-plan__empty">提交今日计划后显示在这里</p>
            ) : (
              <ul className="shz-plan__list">
                {sortedPlanTasks.map((task) => {
                  const rank = openRanks.get(task.id);
                  const dayNumber = planDayNumber(task.createdAt, today);
                  const tagClasses = [
                    'shz-plan-tag',
                    task.done ? 'is-done' : '',
                    draggingTaskId === task.id ? 'is-dragging' : '',
                    dragOverTaskId === task.id && !task.done ? 'is-drag-over' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  return (
                    <li
                      key={task.id}
                      className={tagClasses}
                      data-task-id={task.id}
                      onDragOver={(event) => handlePlanDragOver(event, task)}
                      onDrop={(event) => handlePlanDrop(event, task)}
                    >
                      <span
                        className={`shz-plan-tag__grip${task.done ? ' is-disabled' : ''}`}
                        draggable={!task.done}
                        onDragStart={(event) => handlePlanDragStart(event, task)}
                        onDragEnd={handlePlanDragEnd}
                        title={
                          task.done
                            ? '已完成的任务固定在底部'
                            : '拖动调整优先级（越靠上优先级越高）'
                        }
                      >
                        <GripIcon />
                      </span>

                      <div className="shz-plan-tag__body">
                        <span className="shz-plan-tag__text">{task.text}</span>
                        <span className="shz-plan-tag__meta">
                          {!task.done && rank != null && (
                            <span className="shz-plan-tag__priority">P{rank}</span>
                          )}
                          <span className="shz-plan-tag__day">DAY{dayNumber}</span>
                        </span>
                      </div>

                      <button
                        type="button"
                        className="shz-plan-tag__check"
                        aria-pressed={task.done}
                        aria-label={task.done ? `取消完成：${task.text}` : `标记完成：${task.text}`}
                        title={task.done ? '取消完成' : '标记完成'}
                        onClick={() => togglePlanTask(task.id)}
                      >
                        {task.done ? '✓' : ''}
                      </button>
                      <button
                        type="button"
                        className="shz-plan-tag__delete"
                        aria-label={`删除计划：${task.text}`}
                        title="删除"
                        onClick={() => removePlanTask(task.id)}
                      >
                        ×
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* 白噪背景音：五种音轨图标 + 音量喇叭 */}
          <div className="shz-soundrail" role="group" aria-label="白噪背景音">
            <audio
              ref={audioRef}
              src={activeAmbient.src}
              loop
              preload="none"
              hidden
              onError={() => setAmbientPlaying(false)}
            />
            {AMBIENCE_TRACKS.map((track) => {
              const active = track.id === activeAmbient.id;
              const playing = active && ambientPlaying;
              return (
                <button
                  key={track.id}
                  type="button"
                  className={`shz-soundrail__icon${active ? ' is-active' : ''}${playing ? ' is-playing' : ''}`}
                  aria-pressed={active}
                  aria-label={
                    active
                      ? ambientPlaying
                        ? `暂停${track.name}`
                        : `继续播放${track.name}`
                      : `播放${track.name}`
                  }
                  title={`${track.name} · ${track.hint}`}
                  data-label={track.name}
                  onClick={() => handleTrackClick(track.id)}
                >
                  <SoundIcon kind={track.id} />
                </button>
              );
            })}
            <span className="shz-soundrail__sep" aria-hidden="true" />
            <div className="shz-volume">
              <button
                type="button"
                className={`shz-soundrail__icon${volumeOpen ? ' is-open' : ''}`}
                aria-label="调节背景音音量"
                aria-expanded={volumeOpen}
                title="音量"
                data-label="音量"
                onClick={() => setVolumeOpen((open) => !open)}
              >
                <SoundIcon kind="volume" muted={ambient.volume === 0} />
              </button>
              {volumeOpen && (
                <div className="shz-volpop" role="group" aria-label="背景音音量">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={ambient.volume}
                    onChange={(event) => setAmbientVolume(Number(event.target.value))}
                    aria-label="背景音音量"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="shz-flat__stage">
            {/* 侧边：当前时间 / 问候 / 天气 */}
            <aside className="shz-ambient">
              <div className="shz-ambient__now">{clockNow}</div>
              <div className="shz-ambient__date">{dateNow}</div>
              <div className="shz-ambient__row">
                <GreetIcon kind={greeting.icon} />
                <span>{greeting.text}</span>
              </div>
              {weather && (
                <div className="shz-ambient__row">
                  <span className="shz-ambient__temp">{weather.temp}°</span>
                  <span>
                    {weather.text} · {weather.place}
                  </span>
                </div>
              )}
            </aside>

            {/* 表盘 + 大字时间 */}
            <div className={`shz-clock-wrap${CLOCK_PHASE_CLASS[clockPhase]}`}>
              {clockView === 'analog' ? (
                <GlassClock remaining={remaining} total={total} />
              ) : (
                <div className="shz-clock-digits">
                  <div className="shz-clock-digits__time">
                    {mm}:{ss}
                  </div>
                  <div className="shz-clock-digits__bar">
                    <span style={{ width: `${Math.min(100, progress * 100)}%` }} />
                  </div>
                </div>
              )}

              <div className="shz-clock-readout">
                <span className="shz-clock-readout__time">
                  {mm}:{ss}
                  <span className="shz-clock-readout__unit">{MODE_LABEL[mode]}</span>
                </span>
              </div>
              <p className="shz-clock-caption">{caption}</p>
            </div>
          </div>

          <div className="shz-flat__status">
            <span>
              {MODE_PHASE[mode]} · 共 {minutesOf(mode, settings)} 分钟
              {cycle > 0 ? ` · 本轮第 ${cycle % 4 === 0 ? 4 : cycle % 4} 个` : ''}
            </span>
            <span className={running ? 'shz-flat__live is-on' : 'shz-flat__live'}>
              {running ? '计时中' : '已暂停'}
            </span>
          </div>
        </section>

        <section className="shz-flat__notes">
          <div className="shz-flat__notes-head">
            <span className="shz-flat__eyebrow">NOTES / 今日计划与进度</span>
            <span className="shz-flat__hint">{savedAt > 0 ? '已自动保存' : '自动保存'}</span>
          </div>
          <div className="shz-flat__fields">
            <div className="shz-plan-entry">
              <div className="shz-plan-entry__head">
                <label htmlFor="shz-today-plan" className="shz-flat__label">
                  今日计划
                </label>
                <button
                  type="button"
                  className="shz-plan-submit"
                  onClick={submitPlan}
                  disabled={!notes.plan.trim()}
                  title="按行拆分为左侧计划标签"
                >
                  提交
                </button>
              </div>
              <textarea
                id="shz-today-plan"
                className="shz-flat__input"
                rows={3}
                value={notes.plan}
                onChange={(event) => setNotes((prev) => ({ ...prev, plan: event.target.value }))}
                placeholder="每行一条计划，提交后显示在左侧"
              />
            </div>
            <label>
              <span className="shz-flat__label">目前进度</span>
              <textarea
                className="shz-flat__input"
                rows={3}
                value={notes.progress}
                onChange={(event) => setNotes((prev) => ({ ...prev, progress: event.target.value }))}
                placeholder="这一轮做到哪了、卡在哪…"
              />
            </label>
          </div>
        </section>
      </div>

      {/* ================= 右：控制 + 月历 ================= */}
      <aside className="shz-flat__side">
        <section className="shz-flat__control">
          <span className="shz-flat__eyebrow">CONTROL / 控制</span>
          <div className="shz-flat__time">
            {mm}:{ss}
          </div>
          <div className="shz-flat__sub">{MODE_LABEL[mode]}</div>

          <div className="shz-flat__seg shz-flat__seg--full" role="group" aria-label="选择模式">
            {(Object.keys(MODE_LABEL) as PomodoroMode[]).map((item) => (
              <button
                key={item}
                type="button"
                aria-pressed={mode === item}
                onClick={() => switchMode(item)}
              >
                {MODE_LABEL[item]}
              </button>
            ))}
          </div>

          <div className="shz-flat__actions">
            <button
              type="button"
              className="shz-flat__btn"
              onClick={toggle}
              disabled={remaining === 0}
            >
              {running ? '暂停' : remaining === total ? '开始专注' : '继续'}
            </button>
            <button type="button" className="shz-flat__btn shz-flat__btn--ghost" onClick={handleStop}>
              终止
            </button>
          </div>

          {notice && <p className="shz-flat__notice">{notice}</p>}
          <p className="shz-flat__hint">专注与休息自动衔接成循环；可随时暂停（可继续）或终止整轮。</p>

          <div className="shz-flat__stats">
            <div>
              <b>{todayRecord?.sessions ?? 0}</b>
              <span>今日番茄</span>
            </div>
            <div>
              <b>{stats.totalSessions}</b>
              <span>累计番茄</span>
            </div>
            <div>
              <b>{formatMinutes(stats.totalMinutes)}</b>
              <span>累计专注</span>
            </div>
          </div>

          <div className="shz-flat__settings">
            {editingSettings ? (
              <>
                <div className="shz-flat__durations">
                  {(
                    [
                      ['focus', '专注'],
                      ['short', '短休'],
                      ['long', '长休'],
                    ] as Array<[keyof PomodoroSettings, string]>
                  ).map(([key, label]) => (
                    <label key={key}>
                      <span className="shz-flat__label">{label}</span>
                      <input
                        type="number"
                        min={1}
                        className="shz-flat__input"
                        value={draft[key]}
                        onChange={(event) =>
                          setDraft((prev) => ({ ...prev, [key]: Number(event.target.value) }))
                        }
                      />
                    </label>
                  ))}
                </div>
                <div className="shz-flat__settings-actions">
                  <button type="button" className="shz-flat__mini" onClick={saveSettings}>
                    保存
                  </button>
                  <button
                    type="button"
                    className="shz-flat__mini"
                    onClick={() => setEditingSettings(false)}
                  >
                    取消
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                className="shz-flat__mini"
                onClick={() => {
                  setDraft(settings);
                  setEditingSettings(true);
                }}
              >
                时长设置 {settings.focus} / {settings.short} / {settings.long}
              </button>
            )}
          </div>
        </section>

        <section className="shz-flat__month">
          <div className="shz-flat__month-head">
            <span className="shz-flat__eyebrow">USE / 本月使用</span>
            <div className="shz-flat__month-nav">
              <button type="button" onClick={() => shiftMonth(-1)} aria-label="上个月">
                ←
              </button>
              <span>
                {cursor.year}.{String(cursor.month + 1).padStart(2, '0')}
              </span>
              <button type="button" onClick={() => shiftMonth(1)} aria-label="下个月">
                →
              </button>
            </div>
          </div>

          <div className="shz-flat__month-grid">
            {['一', '二', '三', '四', '五', '六', '日'].map((day) => (
              <span key={day} className="shz-flat__dow">
                {day}
              </span>
            ))}
            {monthCells.map((cell, index) => {
              const dayRecord = stats.days[cell.iso];
              const sessions = dayRecord?.sessions ?? 0;
              const dayMinutes = dayRecord?.minutes ?? 0;
              const dayTasks =
                cell.iso === today
                  ? sortedPlanTasks
                  : [...(planHistory[cell.iso]?.tasks ?? [])].sort(
                      (a, b) => Number(a.done) - Number(b.done),
                    );
              const doneCount = dayTasks.filter((task) => task.done).length;
              const isoParts = cell.iso.split('-').map(Number);
              const dayLabel = `${isoParts[1] || 1}月${isoParts[2] || 1}日`;
              const column = index % 7;
              const cellClass = [
                'shz-flat__daycell',
                column <= 1 ? 'is-pop-start' : column >= 5 ? 'is-pop-end' : '',
              ]
                .filter(Boolean)
                .join(' ');
              const classes = [
                'shz-flat__day',
                cell.inMonth ? '' : 'is-out',
                sessions > 0 ? 'is-used' : '',
                cell.iso === today ? 'is-today' : '',
              ]
                .filter(Boolean)
                .join(' ');
              const titleParts = [
                cell.iso,
                `计划 ${doneCount}/${dayTasks.length} 完成`,
                sessions > 0
                  ? `${sessions} 个番茄 · ${formatMinutes(dayMinutes)}`
                  : '未使用番茄钟',
              ];
              return (
                <div key={cell.iso} className={cellClass}>
                  <button type="button" className={classes} title={titleParts.join(' · ')}>
                    {cell.day}
                  </button>
                  <div className="shz-flat__daypop" role="tooltip">
                    <div className="shz-flat__daypop-head">
                      <span className="shz-flat__daypop-date">{dayLabel}</span>
                      <span className="shz-flat__daypop-stats">
                        {sessions > 0
                          ? `${sessions} 个番茄 · ${formatMinutes(dayMinutes)}`
                          : '暂无番茄'}
                      </span>
                    </div>
                    {dayTasks.length === 0 ? (
                      <p className="shz-flat__daypop-empty">这一天没有计划记录</p>
                    ) : (
                      <ul className="shz-flat__daypop-list">
                        {dayTasks.map((task) => (
                          <li key={task.id} className={task.done ? 'is-done' : ''}>
                            <span className="shz-flat__daypop-mark" aria-hidden="true">
                              {task.done ? '✓' : '○'}
                            </span>
                            <span className="shz-flat__daypop-text">{task.text}</span>
                            <span className="shz-flat__daypop-day">
                              DAY{planDayNumber(task.createdAt, cell.iso)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="shz-flat__daypop-summary">
                      计划 {doneCount}/{dayTasks.length} 完成 · 番茄 {sessions} 个
                      {dayMinutes > 0 ? ` · 专注 ${formatMinutes(dayMinutes)}` : ''}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <p className="shz-flat__hint">
            本月 <b>{activeDays}</b> 天用过番茄钟
          </p>
        </section>
      </aside>
    </div>
  );
}
