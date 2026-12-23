import { create } from 'zustand';
import { clearTokens } from '../api/client';
import {
  getLocalAuthSnapshot,
  loginLocal,
  logoutLocal,
  registerLocal,
  type LocalAuthResult,
} from '../lib/localAuth';

const initial = getLocalAuthSnapshot();

// 登录页已改为本地账号，不再使用 Django JWT；清理旧版本遗留的令牌，避免混淆。
if (initial.isAuthenticated) {
  clearTokens();
}

interface AuthState {
  isAuthenticated: boolean;
  username: string | null;
  login: (username: string, password: string) => Promise<LocalAuthResult>;
  register: (
    username: string,
    password: string,
    passwordConfirm: string,
  ) => Promise<LocalAuthResult>;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  isAuthenticated: initial.isAuthenticated,
  username: initial.username,

  login: async (username, password) => {
    const result = await loginLocal(username, password);
    if (result.ok) {
      clearTokens();
      set({ isAuthenticated: true, username: result.username });
    }
    return result;
  },

  register: async (username, password, passwordConfirm) => {
    const result = await registerLocal(username, password, passwordConfirm);
    if (result.ok) {
      clearTokens();
      set({ isAuthenticated: true, username: result.username });
    }
    return result;
  },

  logout: () => {
    logoutLocal();
    clearTokens();
    set({ isAuthenticated: false, username: null });
  },
}));
