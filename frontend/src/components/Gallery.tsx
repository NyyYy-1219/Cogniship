import { useCallback, useEffect, useRef, useState } from 'react';

export interface GalleryItem {
  id: string;
  /** 没有图片时传 null，渲染成占位模板 */
  src: string | null;
  title: string;
  meta?: string;
  /** 占位模板的样式变体 0..3 */
  variant?: number;
}

/** 占位块的宽高比，让瀑布流有节奏感 */
const PLACEHOLDER_RATIO = ['4 / 3', '3 / 4', '1 / 1', '5 / 4'];

export default function Gallery({ items }: { items: GalleryItem[] }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const close = useCallback(() => setOpenIndex(null), []);
  const step = useCallback(
    (delta: number) => {
      setOpenIndex((current) => {
        if (current === null) return current;
        const next = (current + delta + items.length) % items.length;
        return next;
      });
    },
    [items.length],
  );

  // 滚动渐入：进入视口后加 is-in，只触发一次
  useEffect(() => {
    const root = gridRef.current;
    if (!root) return;

    const nodes = Array.from(root.querySelectorAll<HTMLElement>('.shz-gal__item'));
    if (typeof IntersectionObserver === 'undefined') {
      nodes.forEach((node) => node.classList.add('is-in'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );

    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [items.length]);

  // 灯箱：Esc 关闭，左右键切换，锁定页面滚动
  useEffect(() => {
    if (openIndex === null) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'ArrowLeft') step(-1);
      if (event.key === 'ArrowRight') step(1);
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [openIndex, close, step]);

  const current = openIndex === null ? null : items[openIndex];
  const idx = openIndex ?? 0;

  return (
    <>
      <div className="shz-gal" ref={gridRef}>
        {items.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className="shz-gal__item"
            style={{ transitionDelay: `${Math.min(index, 12) * 45}ms` }}
            onClick={() => setOpenIndex(index)}
            aria-label={`查看大图：${item.title}`}
          >
            <span className="shz-gal__frame">
              {item.src ? (
                <img className="shz-gal__img" src={item.src} alt={item.title} loading="lazy" />
              ) : (
                <span
                  className={`shz-gal__ph shz-gal__ph--${item.variant ?? index % 4}`}
                  style={{ aspectRatio: PLACEHOLDER_RATIO[(item.variant ?? index) % 4] }}
                >
                  <b>{String(index + 1).padStart(2, '0')}</b>
                  <span>作品位</span>
                </span>
              )}
              <span className="shz-gal__veil">
                <b>{item.title}</b>
                {item.meta && <i>{item.meta}</i>}
              </span>
            </span>
          </button>
        ))}
      </div>

      {current && (
        <div className="shz-lightbox2" role="dialog" aria-modal="true" aria-label={current.title}>
          <div className="shz-lightbox2__mask" onClick={close} />

          <div className="shz-lightbox2__panel">
            <button
              type="button"
              className="shz-lightbox2__nav shz-lightbox2__nav--prev"
              onClick={() => step(-1)}
              aria-label="上一张"
            >
              ←
            </button>

            {current.src ? (
              <img className="shz-lightbox2__img" src={current.src} alt={current.title} />
            ) : (
              <div
                className={`shz-lightbox2__ph shz-gal__ph shz-gal__ph--${current.variant ?? idx % 4}`}
              >
                <b>作品位</b>
                <span>还没有上传作品图，去学习日历里补一张</span>
              </div>
            )}

            <button
              type="button"
              className="shz-lightbox2__nav shz-lightbox2__nav--next"
              onClick={() => step(1)}
              aria-label="下一张"
            >
              →
            </button>

            <div className="shz-lightbox2__bar">
              <span className="shz-lightbox2__title">{current.title}</span>
              {current.meta && <span className="shz-lightbox2__meta">{current.meta}</span>}
              <span className="shz-lightbox2__count">
                {idx + 1} / {items.length}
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
