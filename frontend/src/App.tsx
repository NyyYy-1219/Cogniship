import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from './store/authStore';
import Layout from './components/Layout';

// 路由级懒加载：首屏只下载当前页面需要的代码，其余页面按需再取
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Home = lazy(() => import('./pages/Home'));
const Pomodoro = lazy(() => import('./pages/Pomodoro'));
const Calendar = lazy(() => import('./pages/Calendar'));
const Blog = lazy(() => import('./pages/Blog'));
const BlogPostPage = lazy(() => import('./pages/BlogPostPage'));
const BlogPostEditor = lazy(() => import('./pages/BlogPostEditor'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const GoalDetail = lazy(() => import('./pages/GoalDetail'));
const Logs = lazy(() => import('./pages/Logs'));
const Assessments = lazy(() => import('./pages/Assessments'));

// 初始化 TanStack Query 的客户端
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 30_000,
    },
  },
});

// 路由守卫：未登录一律踢回登录页
function ProtectedRoute() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

/** 给懒加载页面一个轻量的加载占位，避免切换时整块空白 */
function loadable(node: ReactNode) {
  return (
    <Suspense
      fallback={
        <div className="shz-route-loading" role="status" aria-live="polite">
          加载中…
        </div>
      }
    >
      {node}
    </Suspense>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          {/* 公开路由 */}
          <Route path="/login" element={loadable(<Login />)} />
          <Route path="/register" element={loadable(<Register />)} />

          {/* 统一外壳：公开页面 + 受保护的工作台共用同一套底部导航 */}
          <Route element={<Layout />}>
            <Route index element={loadable(<Home />)} />
            <Route path="pomodoro" element={loadable(<Pomodoro />)} />
            <Route path="calendar" element={loadable(<Calendar />)} />
            <Route path="blog" element={loadable(<Blog />)} />
            <Route path="blog/new" element={loadable(<BlogPostEditor />)} />
            <Route path="blog/:postId/edit" element={loadable(<BlogPostEditor />)} />
            <Route path="blog/:postId" element={loadable(<BlogPostPage />)} />

            {/* 需要登录才能用的旧工作台功能 */}
            <Route element={<ProtectedRoute />}>
              <Route path="goals" element={loadable(<Dashboard />)} />
              <Route path="goals/:goalId" element={loadable(<GoalDetail />)} />
              <Route path="logs" element={loadable(<Logs />)} />
              <Route path="assessments" element={loadable(<Assessments />)} />
            </Route>
          </Route>

          {/* 兜底路由 */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
