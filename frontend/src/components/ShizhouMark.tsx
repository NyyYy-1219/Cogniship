import type { CSSProperties } from 'react';

interface ShizhouMarkProps {
  className?: string;
  style?: CSSProperties;
}

/**
 * 识舟品牌标记：一只纸折小舟 + 上方一轮「识」的太阳。
 * 纯 SVG 单线几何，与点阵背景、玻璃卡片同一套克制的语言。
 */
export default function ShizhouMark({ className, style }: ShizhouMarkProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label="识舟"
    >
      {/* 太阳：识 / 洞见 */}
      <circle cx="16" cy="5.6" r="2.4" fill="currentColor" stroke="none" />
      {/* 桅杆 */}
      <path d="M16 9.5 V 18.5" />
      {/* 船帆：右帆实、左帆虚，形成一叶纸舟的剪影 */}
      <path d="M16 10.5 L23 18 L16 18 Z" fill="currentColor" stroke="none" opacity="0.9" />
      <path d="M16 10.5 L9 18 L16 18 Z" />
      {/* 船体 / 一道水波 */}
      <path d="M6.5 22.5 Q16 27.5 25.5 22.5" />
    </svg>
  );
}
