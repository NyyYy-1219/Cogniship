import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from './store/authStore';
import Layout from './components/Layout';
import Login from './pages/Login';
import Register from './pages/Register';
import Home from './pages/Home';
import Pomodoro from './pages/Pomodoro';
import Calendar from './pages/Calendar';
import Blog from './pages/Blog';
import GalleryPage from './pages/GalleryPage';
import Dashboard from './pages/Dashboard';
import GoalDetail from './pages/GoalDetail';
import Logs from './pages/Logs';
import Assessments from './pages/Assessments';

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

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          {/* 公开路由 */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          {/* 统一外壳：公开页面 + 受保护的工作台共用同一套顶栏 */}
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="pomodoro" element={<Pomodoro />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="blog" element={<Blog />} />
            <Route path="gallery" element={<GalleryPage />} />

            {/* 需要登录才能用的旧工作台功能 */}
            <Route element={<ProtectedRoute />}>
              <Route path="goals" element={<Dashboard />} />
              <Route path="goals/:goalId" element={<GoalDetail />} />
              <Route path="logs" element={<Logs />} />
              <Route path="assessments" element={<Assessments />} />
            </Route>
          </Route>

          {/* 兜底路由 */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
