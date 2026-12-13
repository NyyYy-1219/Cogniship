import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_POMODORO_SETTINGS,
  isoDay,
  loadPomodoroDisplay,
  loadPomodoroNotes,
  savePomodoroDisplay,
  savePomodoroNotes,
  type PomodoroDisplay,
  type PomodoroMode,
  type PomodoroNotes,
  type PomodoroSettings,
} from '../lib/localStore';
import { MODE_LABEL, minutesOf, usePomodoroStore } from '../store/pomodoroStore';
import { formatMinutes } from '../utils/format';

const MODE_PHASE: Record<PomodoroMode, string> = {
  focus: 'FOCUS SESSION',
  short: 'SHORT BREAK',
  long: 'LONG BREAK',
};

function clampMinutes(value: number, fallback: number, max: number): number {
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded) || rounded <= 0) return fallback;
  return Math.min(max, rounded);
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
  const [notes, setNotes] = useState<PomodoroNotes>(() => loadPomodoroNotes());
  const [savedAt, setSavedAt] = useState(0);
  const [editingSettings, setEditingSettings] = useState(false);
  const [draft, setDraft] = useState<PomodoroSettings>(settings);
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  const now = useNow();
  const weather = useWeather();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      savePomodoroNotes({ ...notes, updatedAt: Date.now() });
      setSavedAt(Date.now());
    }, 600);
    return () => window.clearTimeout(timer);
  }, [notes]);

  const total = minutesOf(mode, settings) * 60;
  const progress = total > 0 ? 1 - remaining / total : 0;
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');

  const today = isoDay();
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
    setDisplay(next);
    savePomodoroDisplay(next);
  };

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
            <div className="shz-flat__seg" role="group" aria-label="显示方式">
              <button
                type="button"
                aria-pressed={display === 'analog'}
                onClick={() => setDisplayMode('analog')}
              >
                表盘
              </button>
              <button
                type="button"
                aria-pressed={display === 'digital'}
                onClick={() => setDisplayMode('digital')}
              >
                数字
              </button>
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
            <div className="shz-clock-wrap">
              {display === 'analog' ? (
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
            <label>
              <span className="shz-flat__label">今日计划</span>
              <textarea
                className="shz-flat__input"
                rows={3}
                value={notes.plan}
                onChange={(event) => setNotes((prev) => ({ ...prev, plan: event.target.value }))}
                placeholder="今天想推进哪几件事？"
              />
            </label>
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
            {monthCells.map((cell) => {
              const sessions = stats.days[cell.iso]?.sessions ?? 0;
              const classes = [
                'shz-flat__day',
                cell.inMonth ? '' : 'is-out',
                sessions > 0 ? 'is-used' : '',
                cell.iso === today ? 'is-today' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <span
                  key={cell.iso}
                  className={classes}
                  title={
                    sessions > 0
                      ? `${cell.iso} · ${sessions} 个番茄 · ${formatMinutes(stats.days[cell.iso]?.minutes ?? 0)}`
                      : `${cell.iso} · 未使用`
                  }
                >
                  {cell.day}
                </span>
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
