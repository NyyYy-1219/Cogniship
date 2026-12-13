import { Link } from 'react-router-dom';
import { Folder, NumTag, SelectFrame, Star } from '../components/Decor';

/** 首页功能索引：与左侧导航保持一致 */
const LEGEND = [
  { to: '/pomodoro', num: '02', label: '番茄钟' },
  { to: '/calendar', num: '03', label: '学习日历' },
  { to: '/blog', num: '04', label: '个人主页' },
];

/**
 * 首页：大标题 + 扁平拼贴装饰，不放任何正文文案。
 */
export default function Home() {
  return (
    <div className="shz-landing">
      {/* —— 装饰：散落的星 —— */}
      <Star className="shz-deco shz-deco--float" size={22} style={{ left: '7%', top: '11%' }} />
      <Star className="shz-deco" size={13} filled style={{ left: '31%', top: '5%' }} />
      <Star className="shz-deco shz-deco--float-2" size={30} style={{ right: '27%', top: '17%' }} />
      <Star className="shz-deco" size={16} style={{ right: '10%', bottom: '24%' }} />
      <Star className="shz-deco shz-deco--float" size={11} filled style={{ left: '16%', bottom: '16%' }} />
      <Star className="shz-deco" size={18} style={{ left: '44%', bottom: '6%' }} />

      {/* —— 装饰：文件夹 —— */}
      <Folder className="shz-deco shz-folder" size={36} style={{ right: '17%', top: '7%', opacity: 0.45 }} />
      <Folder className="shz-deco shz-folder" size={24} style={{ right: '9%', top: '15%', opacity: 0.3 }} />

      {/* —— 装饰：描边大字 —— */}
      <span
        className="shz-deco shz-outline"
        style={{
          right: '1%',
          bottom: '0%',
          fontSize: 'clamp(38px, 7vw, 92px)',
          opacity: 0.7,
          letterSpacing: '0.02em',
        }}
      >
        SINCE 2026
      </span>
      <span
        className="shz-deco shz-outline"
        style={{
          left: '0%',
          bottom: '9%',
          fontSize: 'clamp(26px, 4vw, 54px)',
          opacity: 0.38,
        }}
      >
        ( 2026 )
      </span>

      {/* —— 同心环 —— */}
      <div className="shz-orbit-deco" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>

      {/* —— 内容 —— */}
      <div className="shz-landing__index" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <NumTag num="00" label="COGNISHIP" />
        <span>· 个人学习空间</span>
      </div>

      <h1 className="shz-landing__title">
        <SelectFrame style={{ padding: '0.02em 0.1em' }}>
          识<span className="shz-landing__mark">舟</span>
        </SelectFrame>
      </h1>

      <nav className="shz-legend" aria-label="功能索引">
        {LEGEND.map((item) => (
          <Link key={item.to} to={item.to}>
            <span className="shz-numtag__num">{item.num}</span>
            <span className="shz-legend__label">{item.label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
