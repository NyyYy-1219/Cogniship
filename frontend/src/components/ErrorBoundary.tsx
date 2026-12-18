import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * 兜底错误边界：页面渲染抛错时不至于白屏。
 * 本地数据都还在 localStorage 里，刷新通常能恢复。
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('页面渲染出错：', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="shz-fallback">
          <div className="shz-eyebrow">ERROR / 出了点问题</div>
          <h1 className="shz-title">页面不小心走丢了</h1>
          <p className="shz-note">
            本地数据都还在。可以先刷新页面重试；如果反复出现，刷新后到「个人主页 → 数据与备份」导出一份备份，再清理浏览器数据。
          </p>
          <p className="shz-note" style={{ wordBreak: 'break-word' }}>
            错误信息：{this.state.error.message || '未知错误'}
          </p>
          <button
            type="button"
            className="shz-btn shz-btn--sm"
            onClick={() => window.location.reload()}
          >
            刷新页面
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
