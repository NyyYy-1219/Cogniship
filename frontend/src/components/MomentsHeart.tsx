import { useRef } from 'react';

/**
 * Like Burst —— 适配自 UI Moments（MIT，guanmo-ai）
 * https://github.com/guanmo-ai/ui-moments
 * 在原有红心按钮上叠加：心形回弹、外圈扩散、8 颗火花散开。
 */
interface MomentsHeartProps {
  hearted: boolean;
  onToggle: () => void;
  className?: string;
  labelOn?: string;
  labelOff?: string;
}

const SPARK_COUNT = 8;

function canAnimate(): boolean {
  if (document.documentElement.dataset.motion === 'off') return false;
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function MomentsHeart({
  hearted,
  onToggle,
  className = '',
  labelOn = '取消红心',
  labelOff = '点亮红心',
}: MomentsHeartProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  const handleClick = () => {
    const button = buttonRef.current;
    if (button && !hearted && canAnimate()) {
      const icon = button.querySelector<SVGElement>('.shz-moment-like__icon');
      const ring = button.querySelector<HTMLElement>('.shz-moment-like__ring');
      const sparks = Array.from(
        button.querySelectorAll<HTMLElement>('.shz-moment-like__sparks i'),
      );

      icon?.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'scale(.68)', offset: 0.3 },
          { transform: 'scale(1.28)', offset: 0.62 },
          { transform: 'scale(.94)', offset: 0.82 },
          { transform: 'scale(1)' },
        ],
        { duration: 560, easing: 'cubic-bezier(.3,.7,.4,1)' },
      );

      ring?.animate(
        [
          { transform: 'scale(.45)', opacity: 0.9 },
          { transform: 'scale(1.65)', opacity: 0 },
        ],
        { duration: 560, easing: 'cubic-bezier(.2,.7,.3,1)' },
      );

      sparks.forEach((spark, index) => {
        const angle = (index / sparks.length) * Math.PI * 2 + 0.2;
        const distance = index % 2 ? 36 : 46;
        spark.animate(
          [
            { transform: 'translate(0, 0) scale(1)', opacity: 1 },
            {
              transform: `translate(${Math.cos(angle) * distance}px, ${
                Math.sin(angle) * distance
              }px) scale(.15)`,
              opacity: 0,
            },
          ],
          {
            duration: 560,
            delay: 50 + (index % 3) * 20,
            easing: 'cubic-bezier(.15,.75,.3,1)',
          },
        );
      });
    }

    onToggle();
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      className={`shz-moment-like${hearted ? ' is-hearted' : ''}${
        className ? ` ${className}` : ''
      }`}
      aria-pressed={hearted}
      aria-label={hearted ? labelOn : labelOff}
      title={hearted ? labelOn : labelOff}
      onClick={handleClick}
    >
      <span className="shz-moment-like__ring" aria-hidden="true" />
      <span className="shz-moment-like__sparks" aria-hidden="true">
        {Array.from({ length: SPARK_COUNT }, (_, index) => (
          <i key={index} />
        ))}
      </span>
      <svg className="shz-moment-like__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 2.9c0 5.6-7.5 10.2-7.5 10.2Z" />
      </svg>
    </button>
  );
}
