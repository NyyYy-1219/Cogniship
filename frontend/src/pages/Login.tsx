import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import RhineMark from '../components/RhineMark';
import AmbientBackground from '../components/AmbientBackground';
import '../styles/rhine-lab.css';

type AuthMode = 'login' | 'register';

export default function Login() {
  const [searchParams, setSearchParams] = useSearchParams();
  const mode: AuthMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const isRegister = mode === 'register';

  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [registerUsername, setRegisterUsername] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [registerPasswordConfirm, setRegisterPasswordConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const [sessionId] = useState(() =>
    Math.random().toString(16).slice(2, 10).toUpperCase().padEnd(8, '0'),
  );

  const login = useAuthStore((state) => state.login);
  const register = useAuthStore((state) => state.register);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const username = useAuthStore((state) => state.username);

  // 顶栏的实时时钟，纯装饰
  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const switchMode = (next: AuthMode) => {
    if (next === mode) return;
    setError('');
    setSubmitting(false);
    setSearchParams(next === 'register' ? { mode: 'register' } : {}, { replace: true });
  };

  const handleLogin = async (event: FormEvent) => {
    event.preventDefault();

    const trimmed = loginUsername.trim();
    if (!trimmed || !loginPassword) {
      setError('请输入用户名和密码');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const result = await login(trimmed, loginPassword);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      window.location.assign('/');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (event: FormEvent) => {
    event.preventDefault();

    const trimmed = registerUsername.trim();
    if (!trimmed) {
      setError('请输入用户名');
      return;
    }
    if (!registerPassword) {
      setError('请输入密码');
      return;
    }
    if (Array.from(registerPassword).length <= 8) {
      setError('密码必须大于 8 位');
      return;
    }
    if (!registerPasswordConfirm) {
      setError('请再次输入密码');
      return;
    }
    if (registerPassword !== registerPasswordConfirm) {
      setError('两次输入的密码不一致');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const result = await register(trimmed, registerPassword, registerPasswordConfirm);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      window.location.assign('/');
    } finally {
      setSubmitting(false);
    }
  };

  const dateText = clock.toLocaleDateString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const timeText = clock.toLocaleTimeString('zh-CN', { hour12: false });

  return (
    <div className={`rhine${isRegister ? ' rhine--tall' : ''}`}>
      <AmbientBackground variant="paper" />
      <div className="rhine__grid" aria-hidden="true" />
      <div className="rhine__scan" aria-hidden="true" />

      <header className="rhine__topbar">
        <div className="rhine__topbar-left">
          <RhineMark className="rhine__topbar-mark" />
          <span className="rhine__brand-name">RHINE LAB</span>
          <span className="rhine__sep">/</span>
          <span className="rhine__muted">莱茵生命 · 认知研究科</span>
        </div>
        <div className="rhine__topbar-right">
          <span className="rhine__dot" aria-hidden="true" />
          <span>{isRegister ? 'LOCAL ENROLLMENT' : 'LOCAL SESSION'}</span>
          <span className="rhine__muted">
            {dateText} {timeText}
          </span>
        </div>
      </header>

      <main className="rhine__panel">
        <section className="rhine__ident">
          <div className="rhine__mark-box">
            <RhineMark className="rhine__mark" animated />
          </div>
          <div className="rhine__wordmark">
            RHINE
            <br />
            LAB
          </div>
          <div className="rhine__sub">
            COGNITIVE DIVISION
            <br />
            认知研究部门 · 识舟计划
          </div>

          <div className="rhine__readout">
            <span>REG.</span>
            <b>RL-0427-C</b>
            <span>DIV.</span>
            <b>COGNITION</b>
            <span>ACCESS</span>
            <b>{isRegister ? 'PENDING' : 'LOCAL'}</b>
            <span>NODE</span>
            <b>SHIZHOU-01</b>
          </div>

          <div className="rhine__barcode" aria-hidden="true" />
        </section>

        <section className="rhine__auth">
          <div>
            <div className="rhine__eyebrow">
              {isRegister ? 'OPERATOR ENROLLMENT' : 'OPERATOR AUTHENTICATION'}
            </div>
            <h1 className="rhine__title">{isRegister ? '注册新用户' : '身份验证'}</h1>
            <p className="rhine__hint">
              {isRegister
                ? '创建新的本地账号。用户名不可重复，密码必须大于 8 位；新账号的数据与现有账号隔离。'
                : '使用本地账号进入识舟。账号、登录态与数据均保存在当前浏览器。'}
            </p>
          </div>

          <div className="rhine__tabs" role="tablist" aria-label="账号操作">
            <button
              type="button"
              role="tab"
              id="auth-tab-login"
              aria-selected={!isRegister}
              aria-controls="auth-panel"
              className={`rhine__tab${!isRegister ? ' is-active' : ''}`}
              onClick={() => switchMode('login')}
              disabled={submitting}
            >
              <span>登录</span>
              <span className="rhine__tab-en">SIGN IN</span>
            </button>
            <button
              type="button"
              role="tab"
              id="auth-tab-register"
              aria-selected={isRegister}
              aria-controls="auth-panel"
              className={`rhine__tab${isRegister ? ' is-active' : ''}`}
              onClick={() => switchMode('register')}
              disabled={submitting}
            >
              <span>注册新用户</span>
              <span className="rhine__tab-en">REGISTER</span>
            </button>
          </div>

          {isRegister ? (
            <form
              className="rhine__form"
              id="auth-panel"
              role="tabpanel"
              aria-labelledby="auth-tab-register"
              onSubmit={handleRegister}
            >
              <div className="rhine__field">
                <label className="rhine__label" htmlFor="register-username">
                  <span className="rhine__idx">01</span>
                  用户名 / OPERATOR ID
                </label>
                <div className="rhine__input-wrap">
                  <input
                    id="register-username"
                    className="rhine__input"
                    type="text"
                    value={registerUsername}
                    onChange={(event) => setRegisterUsername(event.target.value)}
                    placeholder="设定用户名"
                    autoComplete="username"
                    required
                  />
                </div>
              </div>

              <div className="rhine__field">
                <label className="rhine__label" htmlFor="register-password">
                  <span className="rhine__idx">02</span>
                  密码 / ACCESS KEY
                </label>
                <div className="rhine__input-wrap">
                  <input
                    id="register-password"
                    className="rhine__input"
                    type="password"
                    value={registerPassword}
                    onChange={(event) => setRegisterPassword(event.target.value)}
                    placeholder="至少 9 位（大于 8 位）"
                    autoComplete="new-password"
                    required
                  />
                </div>
                <p className="rhine__fieldhint">密码必须大于 8 位，即至少 9 位。</p>
              </div>

              <div className="rhine__field">
                <label className="rhine__label" htmlFor="register-password-confirm">
                  <span className="rhine__idx">03</span>
                  再次确认密码 / CONFIRM KEY
                </label>
                <div className="rhine__input-wrap">
                  <input
                    id="register-password-confirm"
                    className="rhine__input"
                    type="password"
                    value={registerPasswordConfirm}
                    onChange={(event) => setRegisterPasswordConfirm(event.target.value)}
                    placeholder="再次输入密码"
                    autoComplete="new-password"
                    required
                  />
                </div>
              </div>

              {error && (
                <div className="rhine__alert" role="alert">
                  <span className="rhine__alert-tag">ERROR</span>
                  <span>{error}</span>
                </div>
              )}

              <button className="rhine__submit" type="submit" disabled={submitting}>
                <span>{submitting ? '注册中…' : '注 册'}</span>
                <span className="rhine__submit-en">REGISTER</span>
              </button>
            </form>
          ) : (
            <form
              className="rhine__form"
              id="auth-panel"
              role="tabpanel"
              aria-labelledby="auth-tab-login"
              onSubmit={handleLogin}
            >
              <div className="rhine__field">
                <label className="rhine__label" htmlFor="login-username">
                  <span className="rhine__idx">01</span>
                  用户名 / OPERATOR ID
                </label>
                <div className="rhine__input-wrap">
                  <input
                    id="login-username"
                    className="rhine__input"
                    type="text"
                    value={loginUsername}
                    onChange={(event) => setLoginUsername(event.target.value)}
                    placeholder="输入用户名"
                    autoComplete="username"
                    required
                  />
                </div>
              </div>

              <div className="rhine__field">
                <label className="rhine__label" htmlFor="login-password">
                  <span className="rhine__idx">02</span>
                  密码 / ACCESS KEY
                </label>
                <div className="rhine__input-wrap">
                  <input
                    id="login-password"
                    className="rhine__input"
                    type="password"
                    value={loginPassword}
                    onChange={(event) => setLoginPassword(event.target.value)}
                    placeholder="输入密码"
                    autoComplete="current-password"
                    required
                  />
                </div>
              </div>

              {error && (
                <div className="rhine__alert" role="alert">
                  <span className="rhine__alert-tag">ERROR</span>
                  <span>{error}</span>
                </div>
              )}

              <button className="rhine__submit" type="submit" disabled={submitting}>
                <span>{submitting ? '认证中…' : '认 证'}</span>
                <span className="rhine__submit-en">AUTHENTICATE</span>
              </button>
            </form>
          )}

          <div className="rhine__foot">
            <span className="rhine__muted">
              {isAuthenticated
                ? `当前已登录：${username ?? '—'}`
                : '本地账号 · 账号与数据保存在当前浏览器'}
            </span>
          </div>

          <div className="rhine__sys" aria-hidden="true">
            <span>{isRegister ? 'SYS.ENROLL' : 'SYS.READY'}</span>
            <span className="rhine__bar">
              <i />
            </span>
            <span>{sessionId}</span>
          </div>
        </section>
      </main>
    </div>
  );
}
