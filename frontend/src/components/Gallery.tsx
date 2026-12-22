import { useCallback, useEffect, useRef, useState } from 'react';

export interface GalleryItem {
  id: string;
  /** 只渲染真实作品图；不再生成占位块 */
  src: string;
  title: string;
  meta?: string;
  /** 作品图是否被点亮红心 */
  hearted?: boolean;
}

interface GalleryProps {
  items: GalleryItem[];
  /** 传入后每张图右上角出现红心按钮（画廊与灯箱都会联动） */
  onToggleHeart?: (id: string) => void;
}

export default function Gallery({ items, onToggleHeart }: GalleryProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const close = useCallback(() => setOpenIndex(null), []);
  const step = useCallback(
    (delta: number) => {
      setOpenIndex((current) => {
        if (current === null) return current;
        return (current + delta + items.length) % items.length;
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
          <div key={item.id} className="shz-gal__slot">
            <button
              type="button"
              className="shz-gal__item"
              style={{ transitionDelay: `${Math.min(index, 12) * 45}ms` }}
              onClick={() => setOpenIndex(index)}
              aria-label={`查看大图：${item.title}`}
            >
              <span className="shz-gal__frame">
                <img className="shz-gal__img" src={item.src} alt={item.title} loading="lazy" />
                <span className="shz-gal__veil">
                  <b>{item.title}</b>
                  {item.meta && <i>{item.meta}</i>}
                </span>
              </span>
            </button>

            {onToggleHeart && (
              <button
                type="button"
                className={`shz-gal__heart${item.hearted ? ' is-hearted' : ''}`}
                aria-pressed={Boolean(item.hearted)}
                aria-label={item.hearted ? `取消红心：${item.title}` : `点亮红心：${item.title}`}
                title={item.hearted ? '取消红心' : '点亮红心'}
                onClick={() => onToggleHeart(item.id)}
              >
                {item.hearted ? '♥' : '♡'}
              </button>
            )}
          </div>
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

            <img className="shz-lightbox2__img" src={current.src} alt={current.title} />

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
              {onToggleHeart && (
                <button
                  type="button"
                  className={`shz-lightbox2__heart${current.hearted ? ' is-hearted' : ''}`}
                  aria-pressed={Boolean(current.hearted)}
                  aria-label={current.hearted ? '取消红心' : '点亮红心'}
                  onClick={() => onToggleHeart(current.id)}
                >
                  {current.hearted ? '♥' : '♡'}
                </button>
              )}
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
