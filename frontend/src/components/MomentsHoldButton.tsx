import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

/**
 * Hold to Confirm —— 适配自 UI Moments（MIT，guanmo-ai）
 * https://github.com/guanmo-ai/ui-moments
 * 按住时进度从左向右填充；提前松开或快速点击会显示提示；
 * 按住满指定时长才调用 onConfirm。支持鼠标、触摸和键盘 Space / Enter。
 */
interface MomentsHoldButtonProps {
  children: ReactNode;
  onConfirm: () => void;
  className?: string;
  duration?: number;
  hint?: string;
  ariaLabel?: string;
}

const QUICK_RELEASE_MS = 240;

export default function MomentsHoldButton({
  children,
  onConfirm,
  className = '',
  duration = 1100,
  hint = '请按住约 1 秒确认',
  ariaLabel = '按住确认',
}: MomentsHoldButtonProps) {
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const holdTimer = useRef<number | null>(null);
  const hintTimer = useRef<number | null>(null);
  const holdStarted = useRef(0);
  const holdingRef = useRef(false);
  const doneRef = useRef(false);

  useEffect(
    () => () => {
      if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
      if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
      holdingRef.current = false;
    },
    [],
  );

  const clearHoldTimer = () => {
    if (holdTimer.current !== null) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };

  const clearHintTimer = () => {
    if (hintTimer.current !== null) {
      window.clearTimeout(hintTimer.current);
      hintTimer.current = null;
    }
  };

  const begin = () => {
    if (doneRef.current || holdingRef.current) return;
    clearHintTimer();
    setShowHint(false);
    holdingRef.current = true;
    setHolding(true);
    holdStarted.current = performance.now();
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = null;
      holdingRef.current = false;
      setHolding(false);
      doneRef.current = true;
      setDone(true);
      onConfirm();
    }, duration);
  };

  const cancel = () => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    setHolding(false);
    clearHoldTimer();
    if (performance.now() - holdStarted.current < QUICK_RELEASE_MS) {
      setShowHint(true);
      clearHintTimer();
      hintTimer.current = window.setTimeout(() => {
        hintTimer.current = null;
        setShowHint(false);
      }, 1400);
    }
  };

  return (
    <span className="shz-moment-hold-wrap">
      <button
        type="button"
        className={`shz-moment-hold${holding ? ' is-holding' : ''}${
          done ? ' is-done' : ''
        }${className ? ` ${className}` : ''}`}
        aria-label={done ? '已确认' : ariaLabel}
        disabled={done}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          begin();
        }}
        onPointerUp={cancel}
        onPointerCancel={cancel}
        onPointerLeave={cancel}
        onKeyDown={(event) => {
          if (event.key !== ' ' && event.key !== 'Enter') return;
          event.preventDefault();
          if (!event.repeat) begin();
        }}
        onKeyUp={(event) => {
          if (event.key !== ' ' && event.key !== 'Enter') return;
          cancel();
        }}
        onBlur={cancel}
        onContextMenu={(event) => event.preventDefault()}
        onDragStart={(event) => event.preventDefault()}
      >
        <span
          className="shz-moment-hold__fill"
          style={holding ? { transitionDuration: `${duration}ms` } : undefined}
          aria-hidden="true"
        />
        <span className="shz-moment-hold__label">{children}</span>
        <svg
          className="shz-moment-hold__check"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </button>
      <span
        className={`shz-moment-hold__hint${showHint ? ' is-visible' : ''}`}
        role="status"
        aria-live="polite"
      >
        {showHint ? hint : ''}
      </span>
    </span>
  );
}
