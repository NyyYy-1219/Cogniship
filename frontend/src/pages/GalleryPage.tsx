import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NumTag } from '../components/Decor';
import { loadCalendar, type CalendarEntry } from '../lib/localStore';

interface Tile {
  id: string;
  src: string | null;
  title: string;
  date: string;
}

const MIN_TILES = 12;
/** 弧半径（px）：越小弧线越陡 */
const ARC_RADIUS = 780;
/** 相邻卡片的水平间距 = 卡宽 × 该系数；小于 1 即产生堆叠重叠 */
const GAP_RATIO = 0.76;
/** 弧线上移量：把「顶点」抬到画面偏上，两端自然垂到下方 */
const ARC_OFFSET_Y = 120;
/** 圆心左右各显示几格 */
const VISIBLE_SLOTS = 3;

function buildTiles(entries: CalendarEntry[]): Tile[] {
  const real: Tile[] = entries
    .filter((entry) => entry.image)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((entry) => ({
      id: entry.id,
      src: entry.image,
      title: entry.title,
      date: entry.date,
    }));

  const placeholders: Tile[] = Array.from(
    { length: Math.max(0, MIN_TILES - real.length) },
    (_, index) => ({
      id: `arc-placeholder-${index}`,
      src: null,
      title: `作品位 ${String(index + 1).padStart(2, '0')}`,
      date: '待补充',
    }),
  );

  return [...real, ...placeholders];
}

/**
 * 作品集：半圆环。
 * 卡片沿一段圆弧平铺，左右按钮让弧面偏移，新图从对应一侧进入；
 * 两端用渐变压暗淡出；悬停放大并显示跟随光斑。无拖拽。
 */
export default function GalleryPage() {
  const entries = useMemo(() => loadCalendar(), []);
  const tiles = useMemo(() => buildTiles(entries), [entries]);

  const viewportRef = useRef<HTMLDivElement>(null);
  const [stageW, setStageW] = useState(1200);

  const [offset, setOffset] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [lightbox, setLightbox] = useState<number | null>(null);

  const total = tiles.length;
  const half = total / 2;

  // 量的不是窗口，而是轨道实际宽度（侧栏会让它更窄）
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const measure = () => {
      const width = el.getBoundingClientRect().width;
      if (width > 0) setStageW(width);
    };

    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const cardW = Math.min(296, Math.max(168, stageW * 0.19));
  const spacing = cardW * GAP_RATIO;

  const shift = useCallback((dir: 1 | -1) => {
    setOffset((current) => current + dir);
  }, []);

  // ← → 键
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (lightbox !== null) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        shift(-1);
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        shift(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shift, lightbox]);

  const close = useCallback(() => setLightbox(null), []);
  const stepLightbox = useCallback(
    (delta: number) => {
      setLightbox((current) => {
        if (current === null) return current;
        return (current + delta + total) % total;
      });
    },
    [total],
  );

  useEffect(() => {
    if (lightbox === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'ArrowLeft') stepLightbox(-1);
      if (event.key === 'ArrowRight') stepLightbox(1);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [lightbox, close, stepLightbox]);

  // 光斑跟随鼠标
  const trackSpot = (event: React.PointerEvent<HTMLButtonElement>) => {
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    el.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };

  const current = lightbox === null ? null : tiles[lightbox];

  return (
    <>
      <div className="shz-arc">
        <div className="shz-arc__top">
          <NumTag num="05" label="GALLERY" />
          <span className="shz-arc__pos">
            {String((((offset % total) + total) % total) + 1).padStart(2, '0')} /{' '}
            {String(total).padStart(2, '0')}
          </span>
        </div>

        <div className="shz-arc__viewport" ref={viewportRef}>
          <div className="shz-arc__track">
            {tiles.map((tile, index) => {
              // 环形取模：两侧永远有新图补进来
              let slot = index - offset;
              slot = ((slot % total) + total) % total;
              if (slot > half) slot -= total;

              const x = slot * spacing;
              const ratio = Math.max(-0.98, Math.min(0.98, x / ARC_RADIUS));
              // 朝下的弧：中间最高、两端向下垂（卡片保持正立，不跟随切线旋转）
              const y = ARC_RADIUS - Math.sqrt(1 - ratio * ratio) * ARC_RADIUS - ARC_OFFSET_Y;

              // 越靠中心越大、越靠边缘越小越淡
              const near = 1 - Math.abs(ratio);
              const scale = 0.62 + near * 0.5;
              const fade = Math.pow(near, 0.85);
              const hovered = hoverIndex === index;
              const outside = Math.abs(slot) > VISIBLE_SLOTS;

              return (
                <button
                  key={tile.id}
                  type="button"
                  className={`shz-arc__card${hovered ? ' is-hover' : ''}${
                    outside ? ' is-outside' : ''
                  }`}
                  style={{
                    width: `${cardW}px`,
                    transform: `translate(-50%, -50%) translateX(${x.toFixed(1)}px) translateY(${y.toFixed(
                      1,
                    )}px) scale(${(scale * (hovered ? 1.12 : 1)).toFixed(3)})`,
                    opacity: outside ? 0 : Math.min(1, fade * (hovered ? 1.15 : 1)),
                    // 中间那张压在最上层，越往两侧越靠后 —— 形成堆叠层次
                    zIndex: hovered ? 200 : 100 - Math.round(Math.abs(slot) * 10),
                  }}
                  onMouseEnter={() => setHoverIndex(index)}
                  onMouseLeave={() => setHoverIndex(null)}
                  onPointerMove={trackSpot}
                  onClick={() => setLightbox(index)}
                  aria-label={`查看大图：${tile.title}`}
                >
                  {tile.src ? (
                    <img className="shz-arc__img" src={tile.src} alt={tile.title} loading="lazy" />
                  ) : (
                    <span className="shz-arc__ph">{String(index + 1).padStart(2, '0')}</span>
                  )}
                  <span className="shz-arc__spot" aria-hidden="true" />
                  <span className="shz-arc__caption">
                    <b>{tile.title}</b>
                    <i>{tile.date}</i>
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="shz-arc__arrow shz-arc__arrow--prev"
            onClick={() => shift(-1)}
            aria-label="向左偏移"
          >
            ←
          </button>
          <button
            type="button"
            className="shz-arc__arrow shz-arc__arrow--next"
            onClick={() => shift(1)}
            aria-label="向右偏移"
          >
            →
          </button>
        </div>

        <p className="shz-arc__hint">左右按钮或 ← → 键偏移弧面 · 悬停放大 · 点击看大图</p>
      </div>

      {current && (
        <div className="shz-lightbox2" role="dialog" aria-modal="true" aria-label={current.title}>
          <div className="shz-lightbox2__mask" onClick={close} />

          <div className="shz-lightbox2__panel">
            <button
              type="button"
              className="shz-lightbox2__nav shz-lightbox2__nav--prev"
              onClick={() => stepLightbox(-1)}
              aria-label="上一张"
            >
              ←
            </button>

            {current.src ? (
              <img className="shz-lightbox2__img" src={current.src} alt={current.title} />
            ) : (
              <div className="shz-lightbox2__ph shz-deck__ph--solid">
                <b>作品位</b>
                <span>还没有上传作品图，去学习日历里补一张</span>
              </div>
            )}

            <button
              type="button"
              className="shz-lightbox2__nav shz-lightbox2__nav--next"
              onClick={() => stepLightbox(1)}
              aria-label="下一张"
            >
              →
            </button>

            <div className="shz-lightbox2__bar">
              <span className="shz-lightbox2__title">{current.title}</span>
              <span className="shz-lightbox2__meta">{current.date}</span>
              <span className="shz-lightbox2__count">
                {(lightbox ?? 0) + 1} / {total}
              </span>
              <button type="button" className="shz-lightbox2__close" onClick={close} aria-label="关闭">
                ×
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
