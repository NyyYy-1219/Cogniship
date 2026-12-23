import type { CSSProperties } from 'react';

interface ShizhouMarkProps {
  className?: string;
  style?: CSSProperties;
}

/**
 * 识舟品牌标记：单色帆船 / 书页 / 水波图形。
 * 资源来自用户提供的 coinship_favicon_monochrome.png（透明底），已裁掉多余边距。
 */
export default function ShizhouMark({ className, style }: ShizhouMarkProps) {
  return (
    <img
      className={className}
      style={style}
      src="/logo-mark.png"
      alt="识舟"
      draggable={false}
    />
  );
}
