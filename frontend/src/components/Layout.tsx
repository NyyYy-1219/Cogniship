import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../store/authStore';
import ShizhouMark from './ShizhouMark';
import AmbientBackground from './AmbientBackground';
import { MODE_LABEL, usePomodoroStore } from '../store/pomodoroStore';
import '../styles/motion.css';

// 左侧侧栏导航：编号 + 中文
// 注：「学习目标 / 学习记录 / 自我考核」暂不在导航里露出，
// 代码与路由都还在，直接访问 /goals、/logs、/assessments 仍可使用。
const navItems = [
  { to: '/', idx: '01', label: '首页', end: true },
  { to: '/pomodoro', idx: '02', label: '番茄钟', end: false },
  { to: '/calendar', idx: '03', label: '学习日历', end: false },
  { to: '/blog', idx: '04', label: '个人主页', end: false },
];

/** 这些是旧「工作台」系列页面，需要 app-skin 的配色变量才能正常渲染 */
const LEGACY_PREFIXES = ['/goals', '/logs', '/assessments'];

/** 每个路由的窗口标题 */
const TITLES: Record<string, string> = {
  '/': '识舟 · 学海无涯苦作舟',
  '/pomodoro': '识舟 · 番茄钟',
  '/calendar': '识舟 · 学习日历',
  '/blog': '识舟 · 个人主页',
  '/goals': '识舟 · 学习目标',
  '/logs': '识舟 · 学习记录',
  '/assessments': '识舟 · 自我考核',
};

function titleFor(pathname: string): string {
  if (TITLES[pathname]) return TITLES[pathname];
  if (pathname.startsWith('/blog/')) return '识舟 · 个人主页';
  if (pathname.startsWith('/goals/')) return '识舟 · 学习目标';
  return '识舟 · 学海无涯苦作舟';
}

export default function Layout() {
  const username = useAuthStore((state) => state.username);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const logout = useAuthStore((state) => state.logout);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();

  const isLegacy = LEGACY_PREFIXES.some((prefix) => location.pathname.startsWith(prefix));

  // 番茄钟要铺满整个内容区（去掉内边距与最大宽度），其它页面保持居中留白
  const isBleed = location.pathname === '/pomodoro';

  const pomoRunning = usePomodoroStore((state) => state.running);
  const pomoRemaining = usePomodoroStore((state) => state.remaining);
  const pomoMode = usePomodoroStore((state) => state.mode);

  const clockText = `${String(Math.floor(pomoRemaining / 60)).padStart(2, '0')}:${String(
    pomoRemaining % 60,
  ).padStart(2, '0')}`;

  // 换页时更新窗口标题；番茄钟运行中改为显示倒计时，切到任何页面都看得到
  useEffect(() => {
    if (!pomoRunning) {
      document.title = titleFor(location.pathname);
      return;
    }
    document.title = `${clockText} · ${MODE_LABEL[pomoMode]} · 识舟`;
  }, [location.pathname, pomoRunning, pomoRemaining, pomoMode, clockText]);

  const handleLogout = () => {
    logout();
    // 清掉缓存，避免下一个账号看到上一个账号的数据
    queryClient.clear();
    navigate('/', { replace: true });
  };

  return (
    <div className={`shz-shell${isBleed ? ' shz-shell--bleed' : ''}`} style={{ minHeight: '100vh' }}>
      {/* 原有那套动态背景（点阵 / 蓝图 / 光团 / 认知拓扑 canvas / 雷达 / 暗角），
          换成白纸 + 明黄的配色变体 */}
      <AmbientBackground variant="shizhou" />

      {/* 左侧竖向导航：品牌 / 01–04 导航 / 计时条与账号 */}
      <aside className="shz-side" aria-label="侧边导航">
        <Link to="/" className="shz-side__brand" aria-label="识舟 首页">
          <ShizhouMark className="shz-side__mark" />
          <span className="shz-side__names">
            <span className="shz-side__name">识舟</span>
            <span className="shz-side__en">COGNISHIP</span>
          </span>
        </Link>

        <nav className="shz-side__nav" aria-label="主导航">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} data-idx={item.idx}>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="shz-side__foot">
          {pomoRunning && (
            <Link to="/pomodoro" className="shz-side__timer" title="正在计时，点击回到番茄钟">
              <span className="shz-side__timer-dot" aria-hidden="true" />
              <span className="shz-side__timer-mode">{MODE_LABEL[pomoMode]}</span>
              <span className="shz-side__timer-time">{clockText}</span>
            </Link>
          )}

          <div className="shz-side__user">
            <span className="shz-side__dot" aria-hidden="true" />
            <span className="shz-side__meta">
              <span className="shz-side__label">{isAuthenticated ? 'ACCOUNT' : 'GUEST'}</span>
              <span className="shz-side__who">{isAuthenticated ? username ?? '—' : '未登录'}</span>
            </span>
          </div>

          {isAuthenticated ? (
            <button
              type="button"
              className="shz-side__acct"
              onClick={handleLogout}
              title="点击退出登录"
            >
              退出登录
            </button>
          ) : (
            <Link to="/login" className="shz-side__acct">
              登录
            </Link>
          )}
        </div>
      </aside>

      <main className="shz-main">
        {/* key 变化才重放动画：换页时淡入，同页内刷新状态不闪 */}
        <div key={location.pathname} className="page-enter">
          {isLegacy ? (
            <div className="shz-legacy">
              <Outlet />
            </div>
          ) : (
            <Outlet />
          )}
        </div>
      </main>
    </div>
  );
}
