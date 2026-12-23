import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { loadPosts, loadProfile } from '../lib/localStore';
import { useAuthStore } from '../store/authStore';
import Markdown from '../components/Markdown';
import UserAvatarIcon from '../components/UserAvatarIcon';

function formatDate(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

/** 动态详情页：长文章的阅读页（随手记点「阅读全文」也到这里） */
export default function BlogPostPage() {
  const { postId } = useParams();
  const posts = useMemo(() => loadPosts(), []);
  const profile = useMemo(() => loadProfile(), []);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const username = useAuthStore((state) => state.username);
  const displayName = isAuthenticated
    ? profile.name.trim() || username || '识舟人'
    : '识舟人';
  const post = postId ? posts.find((item) => item.id === postId) : undefined;

  if (!post) {
    return (
      <div className="shz-postpage">
        <div className="shz-empty">
          动态不存在
          <div style={{ marginTop: 12 }}>
            <Link to="/blog" className="shz-btn shz-btn--sm">
              返回个人主页
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const kindLabel = post.kind === 'note' ? '随手记' : '长文章';

  return (
    <div className="shz-postpage">
      <div className="shz-postpage__top">
        <Link to="/blog" className="shz-postpage__back">
          ← 返回个人主页
        </Link>
        <Link to={`/blog/${post.id}/edit`} className="shz-btn shz-btn--ghost shz-btn--sm">
          编辑
        </Link>
      </div>

      <article className="shz-card shz-postpage__article">
        <div className="shz-postpage__kind">{kindLabel}</div>
        <h1 className="shz-postpage__title">{post.title}</h1>

        <div className="shz-postpage__meta">
          <span className="shz-dyn__avatar shz-postpage__avatar">
            {isAuthenticated && profile.avatar ? (
              <img src={profile.avatar} alt="" />
            ) : (
              <UserAvatarIcon className="shz-user-icon" />
            )}
          </span>
          <b>{displayName}</b>
          <span>{formatDate(post.updatedAt)}</span>
        </div>

        {post.image && <img className="shz-postpage__cover" src={post.image} alt={post.title} />}

        <Markdown source={post.content} className="shz-postpage__md" />

        {post.tags.length > 0 && (
          <div className="shz-postpage__tags">
            {post.tags.map((tag) => (
              <Link
                key={tag}
                to={`/blog?tag=${encodeURIComponent(tag)}`}
                className="shz-tag shz-tag--link"
              >
                #{tag}
              </Link>
            ))}
          </div>
        )}
      </article>
    </div>
  );
}
