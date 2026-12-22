import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import {
  fileToCompressedDataURL,
  isoDay,
  loadCalendar,
  saveCalendar,
  uid,
  type CalendarEntry,
} from '../lib/localStore';
import { NumTag } from '../components/Decor';
import { formatMinutes } from '../utils/format';
import { exportMonthCalendarImage } from '../utils/calendarExport';
import { usePomodoroStore } from '../store/pomodoroStore';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];

/** 返回某月的 42 个格子（周一起始），跨月部分标 muted */
function buildMonthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  // getDay(): 0=周日；换算成周一起始的偏移
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - offset);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    return {
      date,
      iso: isoDay(date),
      inMonth: date.getMonth() === month,
    };
  });
}

function monthLabel(year: number, month: number): string {
  return `${year} 年 ${month + 1} 月`;
}

function prettyDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()];
  return `${year} 年 ${month} 月 ${day} 日 · ${weekday}`;
}

export default function Calendar() {
  const today = isoDay();
  const now = new Date();

  const [cursor, setCursor] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selected, setSelected] = useState(today);
  const [entries, setEntries] = useState<CalendarEntry[]>(() => loadCalendar());
  const pomodoro = usePomodoroStore((state) => state.stats);

  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [lightbox, setLightbox] = useState<CalendarEntry | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // 大图打开时：Esc 关闭并锁定页面滚动
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [lightbox]);

  const grid = useMemo(() => buildMonthGrid(cursor.year, cursor.month), [cursor]);

  /** 每个日期：代表图 + 条数（用于格子里的缩略图墙） */
  const days = useMemo(() => {
    const map = new Map<string, { image: string | null; count: number; titles: string[] }>();
    for (const entry of entries) {
      const current = map.get(entry.date) ?? { image: null, count: 0, titles: [] };
      current.count += 1;
      if (entry.title) current.titles.push(entry.title);
      // 优先用有图的那条当封面
      if (!current.image && entry.image) current.image = entry.image;
      map.set(entry.date, current);
    }
    return map;
  }, [entries]);

  const dayEntries = useMemo(
    () => entries.filter((entry) => entry.date === selected).sort((a, b) => b.createdAt - a.createdAt),
    [entries, selected],
  );

  const monthCount = useMemo(
    () =>
      entries.filter((entry) => {
        const [year, month] = entry.date.split('-').map(Number);
        return year === cursor.year && month === cursor.month + 1;
      }).length,
    [entries, cursor],
  );

  const persist = (next: CalendarEntry[]): boolean => {
    if (!saveCalendar(next)) return false;
    setEntries(next);
    return true;
  };

  const shiftMonth = (delta: number) => {
    setCursor((prev) => {
      const date = new Date(prev.year, prev.month + delta, 1);
      return { year: date.getFullYear(), month: date.getMonth() };
    });
  };

  const goToday = () => {
    const date = new Date();
    setCursor({ year: date.getFullYear(), month: date.getMonth() });
    setSelected(isoDay(date));
  };

  const handleExport = async () => {
    if (exporting) return;
    setExportError('');
    setExporting(true);
    try {
      const monthEntries = entries.filter((entry) => {
        const [year, month] = entry.date.split('-').map(Number);
        return year === cursor.year && month === cursor.month + 1;
      });
      const activeDays = new Set(monthEntries.map((entry) => entry.date)).size;
      await exportMonthCalendarImage({
        year: cursor.year,
        month: cursor.month,
        days,
        today,
        totalEntries: monthCount,
        activeDays,
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : '导出失败，请稍后重试');
    } finally {
      setExporting(false);
    }
  };

  const pickDay = (iso: string, month: number, year: number) => {
    setSelected(iso);
    if (month !== cursor.month || year !== cursor.year) {
      setCursor({ year, month });
    }
    setError('');
  };

  const acceptFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('请选择图片文件');
      return;
    }
    if (file.size > 40 * 1024 * 1024) {
      setError('图片太大（超过 40MB），请先压缩再用');
      return;
    }
    setError('');
    setBusy(true);
    try {
      setImage(await fileToCompressedDataURL(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片处理失败');
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // 允许重复选择同一张
    if (file) await acceptFile(file);
  };

  const handleDrop = async (event: DragEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) await acceptFile(file);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() && !note.trim() && !image) {
      setError('写点什么，或者传一张作品图吧');
      return;
    }
    setError('');

    const entry: CalendarEntry = {
      id: uid(),
      date: selected,
      title: title.trim() || '今日成果',
      note: note.trim(),
      image,
      createdAt: Date.now(),
    };

    if (!persist([entry, ...entries])) {
      setError('本地存储空间不足，保存失败。请删掉一些旧图片，或先到个人主页导出备份。');
      return;
    }
    setTitle('');
    setNote('');
    setImage(null);
  };

  const handleDelete = (entry: CalendarEntry) => {
    if (!window.confirm(`确定删除「${entry.title}」这条成果吗？`)) return;
    if (persist(entries.filter((item) => item.id !== entry.id))) setLightbox(null);
  };

  const dayMinutes = pomodoro.days[selected]?.minutes ?? 0;
  const selectedDay = days.get(selected);

  return (
    <div>
      <section>
        <NumTag num="03" label="CALENDAR" />
        <h1 className="shz-title">学习日历</h1>
      </section>

      {/* ========== 照片墙 ========== */}
      <section className="shz-card shz-photo">
        <div className="shz-photo__toolbar">
          <button type="button" className="shz-cal__nav" onClick={() => shiftMonth(-1)} aria-label="上个月">
            ←
          </button>
          <div className="shz-photo__month">{monthLabel(cursor.year, cursor.month)}</div>
          <button type="button" className="shz-btn shz-btn--ghost shz-btn--sm" onClick={goToday}>
            今天
          </button>
          <span className="shz-chip">本月 {monthCount} 条</span>
          <button
            type="button"
            className="shz-btn shz-btn--ghost shz-btn--sm shz-photo__export"
            onClick={handleExport}
            disabled={exporting}
            title="导出当前月份的作品日历图（PNG）"
          >
            {exporting ? '导出中…' : '导出日历图'}
          </button>
          <button type="button" className="shz-cal__nav" onClick={() => shiftMonth(1)} aria-label="下个月">
            →
          </button>
        </div>

        {exportError && (
          <div className="shz-alert" role="alert" style={{ marginBottom: 12 }}>
            {exportError}
          </div>
        )}

        <div className="shz-photo__grid">
          {WEEKDAYS.map((day) => (
            <div key={day} className="shz-photo__dow">
              {day}
            </div>
          ))}

          {grid.map((cell) => {
            const info = days.get(cell.iso);
            const classes = [
              'shz-day',
              cell.inMonth ? '' : 'shz-day--muted',
              cell.iso === today ? 'shz-day--today' : '',
              cell.iso === selected ? 'shz-day--selected' : '',
              info?.image ? 'shz-day--has-image' : 'shz-day--empty',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <button
                key={cell.iso}
                type="button"
                className={classes}
                onClick={() => pickDay(cell.iso, cell.date.getMonth(), cell.date.getFullYear())}
                title={
                  info
                    ? `${prettyDate(cell.iso)} · ${info.count} 条${info.titles[0] ? ` · ${info.titles[0]}` : ''}`
                    : `${prettyDate(cell.iso)} · 还没有记录`
                }
              >
                {info?.image ? (
                  <img className="shz-day__img" src={info.image} alt={info.titles[0] ?? cell.iso} loading="lazy" />
                ) : (
                  <span className="shz-day__plus" aria-hidden="true">
                    ＋
                  </span>
                )}
                <span className="shz-day__num">{cell.date.getDate()}</span>
                {info && info.count > 1 && <span className="shz-day__count">{info.count}</span>}
              </button>
            );
          })}
        </div>

      </section>

      {/* ========== 选中日期：上传 + 成果 ========== */}
      <div className="shz-detail">
        <section className="shz-card" style={{ padding: 20 }}>
          <div className="shz-eyebrow">SELECTED / 选中日期</div>
          <div className="shz-detail__date">{prettyDate(selected)}</div>
          <div className="shz-detail__chips">
            <span className="shz-chip">{dayEntries.length} 条成果</span>
            <span className="shz-chip shz-chip--yellow">专注 {formatMinutes(dayMinutes)}</span>
            {selectedDay && selectedDay.count > 0 && dayEntries[0]?.image && (
              <button
                type="button"
                className="shz-btn shz-btn--ghost shz-btn--sm"
                onClick={() => setLightbox(dayEntries.find((entry) => entry.image) ?? dayEntries[0])}
              >
                看当天封面
              </button>
            )}
          </div>

          <form
            onSubmit={handleSubmit}
            className={`shz-upload${dragging ? ' shz-upload--drag' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <input
              className="shz-field"
              type="text"
              placeholder="今天学成了什么？例如：手写 Promise，跑通了 3 个用例"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <textarea
              className="shz-field"
              rows={3}
              placeholder="补充说明（可选）：卡在哪里、怎么解决的、下一步…"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />

            <input ref={fileRef} type="file" accept="image/*" onChange={handleFile} style={{ display: 'none' }} />

            <div className="shz-upload__row">
              <button
                type="button"
                className="shz-btn shz-btn--ghost shz-btn--sm"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
              >
                {busy ? '处理中…' : image ? '换一张作品图' : '上传作品图'}
              </button>

              {image && (
                <>
                  <img className="shz-upload__preview" src={image} alt="作品预览" />
                  <button
                    type="button"
                    className="shz-btn shz-btn--ghost shz-btn--sm"
                    onClick={() => setImage(null)}
                  >
                    移除
                  </button>
                </>
              )}

              <button type="submit" className="shz-btn shz-btn--sm" style={{ marginLeft: 'auto' }}>
                记下今天
              </button>
            </div>

            {error && <div className="shz-alert">{error}</div>}
          </form>
        </section>

        <section className="shz-card" style={{ padding: 20 }}>
          <div className="shz-detail__listhead">
            <div className="shz-eyebrow">RESULTS / 当日成果</div>
            <span className="shz-note">{dayEntries.length} 条</span>
          </div>

          {dayEntries.length === 0 ? (
            <div className="shz-empty">这一天还是空的，写下第一笔吧。</div>
          ) : (
            <div className="shz-entry-list">
              {dayEntries.map((entry) => (
                <article
                  key={entry.id}
                  className={`shz-entry${entry.image ? '' : ' shz-entry--text'}`}
                >
                  {entry.image && (
                    <button
                      type="button"
                      className="shz-entry__thumbwrap"
                      onClick={() => setLightbox(entry)}
                      title="点击查看大图"
                    >
                      <img className="shz-entry__thumb" src={entry.image} alt={entry.title} loading="lazy" />
                    </button>
                  )}

                  <div className="shz-entry__body">
                    <div className="shz-entry__title">{entry.title}</div>
                    {entry.note && <p className="shz-entry__note">{entry.note}</p>}
                  </div>

                  <button type="button" className="shz-entry__del" onClick={() => handleDelete(entry)}>
                    删除
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ========== 大图 ========== */}
      {lightbox && (
        <div className="shz-modal" role="dialog" aria-modal="true">
          <div className="shz-modal__mask" onClick={() => setLightbox(null)} />
          <div className="shz-lightbox">
            <div className="shz-lightbox__head">
              <div>
                <div className="shz-eyebrow">{prettyDate(lightbox.date)}</div>
                <div className="shz-modal__title" style={{ marginTop: 4 }}>
                  {lightbox.title}
                </div>
              </div>
              <button
                type="button"
                className="shz-modal__close"
                onClick={() => setLightbox(null)}
                aria-label="关闭"
              >
                ×
              </button>
            </div>

            {lightbox.image && (
              <img className="shz-lightbox__img" src={lightbox.image} alt={lightbox.title} />
            )}

            {lightbox.note && <p className="shz-lightbox__note">{lightbox.note}</p>}

            <div className="shz-lightbox__foot">
              <button
                type="button"
                className="shz-btn shz-btn--ghost shz-btn--sm"
                onClick={() => handleDelete(lightbox)}
              >
                删除这条
              </button>
              <button
                type="button"
                className="shz-btn shz-btn--sm"
                onClick={() => setLightbox(null)}
                style={{ marginLeft: 'auto' }}
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
