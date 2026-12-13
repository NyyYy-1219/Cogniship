import type { CSSProperties, ReactNode } from 'react';

const HANDLES = ['tl', 'tm', 'tr', 'ml', 'mr', 'bl', 'bm', 'br'] as const;

/** 五角星：描边或实心，扁平装饰用 */
export function Star({
  size = 16,
  filled = false,
  className = '',
  style,
}: {
  size?: number;
  filled?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      className={className}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 2.6l2.9 5.9 6.5.94-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.94z" />
    </svg>
  );
}

/** 选框：一圈青绿细线 + 8 个控制点，像在设计软件里选中了一块内容 */
export function SelectFrame({
  children,
  handles = true,
  className = '',
  style,
}: {
  children: ReactNode;
  handles?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={`shz-frame ${className}`.trim()} style={style}>
      {children}
      {handles &&
        HANDLES.map((pos) => <span key={pos} className="shz-frame__h" data-pos={pos} />)}
    </span>
  );
}

/** 编号小方块 + 名称，对应拼贴里的「01 glasses」标签 */
export function NumTag({ num, label }: { num: string; label: string }) {
  return (
    <span className="shz-numtag">
      <span className="shz-numtag__num">{num}</span>
      <span>{label}</span>
    </span>
  );
}

/** 薄荷绿气泡标签 */
export function Bubble({ children }: { children: ReactNode }) {
  return <span className="shz-bubble">{children}</span>;
}

/** 文件夹剪影 */
export function Folder({
  size = 30,
  className = 'shz-folder',
  style,
}: {
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      className={className}
      style={style}
      width={size}
      height={(size * 26) / 32}
      viewBox="0 0 32 26"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M1.5 5.5a3 3 0 0 1 3-3h6.2l2.6 3h13.2a3 3 0 0 1 3 3v12.5a3 3 0 0 1-3 3h-22a3 3 0 0 1-3-3z"
        fill="currentColor"
        opacity="0.92"
      />
      <path d="M1.5 10.5h29" stroke="#ffffff" strokeWidth="1.6" />
    </svg>
  );
}
