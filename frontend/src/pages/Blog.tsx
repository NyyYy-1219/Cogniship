import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  clearAllLocalData,
  createBackup,
  fileToCompressedDataURL,
  isoDay,
  loadCalendar,
  loadPosts,
  loadProfile,
  localDataUsage,
  restoreBackup,
  savePosts,
  saveProfile,
  uid,
  type BlogPost,
  type Profile,
} from '../lib/localStore';
import RollingNumber from '../components/RollingNumber';
import Gallery, { type GalleryItem } from '../components/Gallery';
import ShizhouMark from '../components/ShizhouMark';
import { NumTag } from '../components/Decor';
import { usePomodoroStore } from '../store/pomodoroStore';
import { formatBytes, formatMinutes } from '../utils/format';

function formatDate(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

function excerptOf(content: string): string {
  const flat = content.replace(/\s+/g, ' ').trim();
  return flat.length > 90 ? `${flat.slice(0, 90)}…` : flat;
}

function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="shz-modal" role="dialog" aria-modal="true">
      <div className="shz-modal__mask" onClick={onClose} />
      <div className="shz-modal__panel">{children}</div>
    </div>
  );
}

type ModalState =
  | { type: 'profile' }
  | { type: 'new' }
  | { type: 'edit'; post: BlogPost }
  | { type: 'view'; post: BlogPost }
  | null;

export default function Blog() {
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  const [posts, setPosts] = useState<BlogPost[]>(() => loadPosts());
  const [modal, setModal] = useState<ModalState>(null);
  const [error, setError] = useState('');
  const [backupMsg, setBackupMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  // 弹窗打开时：Esc 关闭并锁定页面滚动
  useEffect(() => {
    if (modal === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setModal(null);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [modal]);

  // —— 资料编辑 ——
  const [draftName, setDraftName] = useState('');
  const [draftBio, setDraftBio] = useState('');
  const [draftAvatar, setDraftAvatar] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarRef = useRef<HTMLInputElement>(null);

  // —— 帖子编辑 ——
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postTags, setPostTags] = useState('');
  const [postImage, setPostImage] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const postImageRef = useRef<HTMLInputElement>(null);

  const sorted = useMemo(() => [...posts].sort((a, b) => b.updatedAt - a.updatedAt), [posts]);

  const tagSet = useMemo(() => {
    const set = new Set<string>();
    posts.forEach((post) => post.tags.forEach((tag) => set.add(tag)));
    return Array.from(set).slice(0, 8);
  }, [posts]);

  const persistPosts = (next: BlogPost[]): boolean => {
    if (!savePosts(next)) {
      setError('本地存储空间不足，保存失败。请删掉一些旧图片，或先到页面底部导出备份。');
      return false;
    }
    setPosts(next);
    return true;
  };

  // ---------- 资料 ----------
  const openProfile = () => {
    setDraftName(profile.name);
    setDraftBio(profile.bio);
    setDraftAvatar(profile.avatar);
    setError('');
    setModal({ type: 'profile' });
  };

  const handleAvatarPick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setAvatarBusy(true);
    try {
      setDraftAvatar(await fileToCompressedDataURL(file, 400, 0.85));
    } catch (err) {
      setError(err instanceof Error ? err.message : '头像处理失败');
    } finally {
      setAvatarBusy(false);
    }
  };

  const saveProfileDraft = (event: FormEvent) => {
    event.preventDefault();
    const next: Profile = {
      name: draftName.trim(),
      bio: draftBio.trim(),
      avatar: draftAvatar,
    };
    if (!saveProfile(next)) {
      setError('保存失败：本地存储空间不足。');
      return;
    }
    setProfile(next);
    setModal(null);
  };

  // ---------- 帖子 ----------
  const openNew = () => {
    setEditingId(null);
    setPostTitle('');
    setPostContent('');
    setPostTags('');
    setPostImage(null);
    setError('');
    setModal({ type: 'new' });
  };

  const openEdit = (post: BlogPost) => {
    setEditingId(post.id);
    setPostTitle(post.title);
    setPostContent(post.content);
    setPostTags(post.tags.join('、'));
    setPostImage(post.image);
    setError('');
    setModal({ type: 'edit', post });
  };

  const handlePostImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImageBusy(true);
    try {
      setPostImage(await fileToCompressedDataURL(file, 1280, 0.82));
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片处理失败');
    } finally {
      setImageBusy(false);
    }
  };

  const savePost = (event: FormEvent) => {
    event.preventDefault();

    const title = postTitle.trim();
    const content = postContent.trim();
    if (!title) {
      setError('给它一个标题吧');
      return;
    }
    if (!content) {
      setError('正文还没写呢');
      return;
    }

    const tags = postTags
      .split(/[,，、\s]+/)
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 6);

    if (editingId) {
      const saved = persistPosts(
        posts.map((post) =>
          post.id === editingId
            ? { ...post, title, content, tags, image: postImage, updatedAt: Date.now() }
            : post,
        ),
      );
      if (saved) setModal(null);
      return;
    }

    const now = Date.now();
    const post: BlogPost = {
      id: uid(),
      title,
      content,
      tags,
      image: postImage,
      createdAt: now,
      updatedAt: now,
    };
    if (persistPosts([post, ...posts])) setModal(null);
  };

  const handleDelete = (post: BlogPost) => {
    if (!window.confirm(`确定删除「${post.title}」吗？`)) return;
    if (persistPosts(posts.filter((item) => item.id !== post.id))) setModal(null);
  };

  // ---------- 数据备份 / 恢复 ----------
  const handleExport = () => {
    try {
      const backup = createBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const stamp = new Date();
      const pad = (value: number) => String(value).padStart(2, '0');
      const link = document.createElement('a');
      link.href = url;
      link.download = `shizhou-backup-${isoDay()}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setBackupMsg({ kind: 'ok', text: '备份已导出，请妥善保存这个 JSON 文件。' });
    } catch {
      setBackupMsg({ kind: 'err', text: '导出失败，请换个浏览器重试。' });
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const result = restoreBackup(parsed);
      if (!result.ok) {
        setBackupMsg({ kind: 'err', text: result.error });
        return;
      }
      setBackupMsg({ kind: 'ok', text: '备份已恢复，正在刷新页面…' });
      window.setTimeout(() => window.location.reload(), 600);
    } catch {
      setBackupMsg({ kind: 'err', text: '读取失败：这不是一个有效的备份文件。' });
    }
  };

  const handleClearAll = () => {
    if (
      !window.confirm('确定清空全部本地数据吗？资料、学习日历、心得和番茄统计都会被删除，且无法恢复。')
    ) {
      return;
    }
    if (!window.confirm('再确认一次：真的要清空吗？')) return;
    clearAllLocalData();
    window.location.reload();
  };

  const initial = (profile.name || '识').slice(0, 1);

  // —— 汇总数据：原先放在首页的统计，全部收拢到个人主页 ——
  const today = isoDay();
  const pomodoro = usePomodoroStore((state) => state.stats);
  const usage = localDataUsage();
  const calendar = useMemo(() => loadCalendar(), []);
  const todayFocus = pomodoro.days[today]?.minutes ?? 0;
  const studyDays = useMemo(
    () => new Set([...calendar.map((entry) => entry.date), ...Object.keys(pomodoro.days)]).size,
    [calendar, pomodoro.days],
  );
  // 作品画廊：真实作品（来自学习日历）+ 不足时用占位模板补齐
  const galleryItems = useMemo<GalleryItem[]>(() => {
    const real: GalleryItem[] = calendar
      .filter((entry) => entry.image)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((entry) => ({
        id: entry.id,
        src: entry.image,
        title: entry.title,
        meta: entry.date,
      }));

    const MIN_SLOTS = 9;
    const placeholders: GalleryItem[] = Array.from(
      { length: Math.max(0, MIN_SLOTS - real.length) },
      (_, index) => ({
        id: `placeholder-${index}`,
        src: null,
        title: '作品位',
        meta: '待补充',
        variant: index % 4,
      }),
    );

    return [...real, ...placeholders];
  }, [calendar]);

  return (
    <div>
      <section>
        <NumTag num="04" label="PROFILE" />
        <h1 className="shz-title">个人主页</h1>
      </section>

      {/* 资料卡 */}
      <section className="shz-card shz-profile">
        <div className="shz-profile__avatar">
          {profile.avatar ? (
            <img
              src={profile.avatar}
              alt={profile.name || '头像'}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          ) : (
            initial
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="shz-profile__name">{profile.name || '还没有名字的航海者'}</div>
          <p className="shz-profile__bio">
            {profile.bio || '写一句介绍自己吧——在学什么、想成为什么样的人。'}
          </p>
          <div className="shz-profile__meta">
            <span className="shz-chip">{posts.length} 篇心得</span>
            {tagSet.length > 0 &&
              tagSet.slice(0, 4).map((tag) => (
                <span key={tag} className="shz-chip">
                  #{tag}
                </span>
              ))}
          </div>
        </div>

        <button type="button" className="shz-btn shz-btn--ghost shz-btn--sm" onClick={openProfile}>
          编辑资料
        </button>
      </section>

      {/* 累计数据（原来在首页，现在汇总到个人主页） */}
      <section className="shz-stats shz-stats--inline">
        <div className="shz-card shz-stat">
          <div className="shz-stat__value">
            <RollingNumber value={todayFocus} format={(v) => formatMinutes(Math.round(v))} />
          </div>
          <div className="shz-stat__label">今日专注</div>
        </div>
        <div className="shz-card shz-stat">
          <div className="shz-stat__value">
            <RollingNumber value={pomodoro.totalSessions} />
          </div>
          <div className="shz-stat__label">累计番茄</div>
        </div>
        <div className="shz-card shz-stat">
          <div className="shz-stat__value">
            <RollingNumber value={studyDays} />
          </div>
          <div className="shz-stat__label">学习天数</div>
        </div>
        <div className="shz-card shz-stat">
          <div className="shz-stat__value">
            <RollingNumber value={posts.length} />
          </div>
          <div className="shz-stat__label">心得篇数</div>
        </div>
      </section>

      {/* 作品画廊：瀑布流，点击看大图 */}
      <section style={{ marginTop: 26 }}>
        <div className="shz-section-head" style={{ margin: '0 0 12px' }}>
          <h2 className="shz-section-head__title" style={{ fontSize: 18 }}>
            作品画廊
          </h2>
          <Link to="/calendar" className="shz-section-head__more">
            去学习日历上传 →
          </Link>
        </div>
        <Gallery items={galleryItems} />
      </section>

      <div className="shz-section-head">
        <h2 className="shz-section-head__title">学习心得</h2>
        <button type="button" className="shz-btn shz-btn--sm" onClick={openNew}>
          写一篇
        </button>
      </div>

      {sorted.length === 0 ? (
        <div className="shz-empty">
          还没有帖子。第一篇不需要写得完美，先把今天学到的那一点写清楚就够了。
        </div>
      ) : (
        <div className="shz-postgrid">
          {sorted.map((post) => (
            <article
              key={post.id}
              className="shz-card shz-card--hover shz-post"
              onClick={() => setModal({ type: 'view', post })}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setModal({ type: 'view', post });
                }
              }}
            >
              {post.image && <img className="shz-post__image" src={post.image} alt={post.title} />}
              <div className="shz-post__title">{post.title}</div>
              <p className="shz-post__excerpt">{excerptOf(post.content)}</p>
              <div className="shz-post__meta">
                <span>{formatDate(post.updatedAt)}</span>
                {post.tags.slice(0, 2).map((tag) => (
                  <span key={tag} className="shz-tag">
                    #{tag}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* 数据与备份：所有内容只存在这台设备的浏览器里 */}
      <section className="shz-card shz-backup">
        <div className="shz-section-head" style={{ margin: '0 0 10px' }}>
          <h2 className="shz-section-head__title" style={{ fontSize: 18 }}>
            数据与备份
          </h2>
          <span className="shz-note">本地已用约 {formatBytes(usage.bytes)}</span>
        </div>
        <p className="shz-note" style={{ margin: '0 0 14px' }}>
          资料、学习日历、心得和番茄统计只保存在这台设备的浏览器里，清除浏览器数据或换设备就会丢失。
          建议定期导出备份；换设备时用导入恢复即可。
        </p>
        <div className="shz-backup__actions">
          <button type="button" className="shz-btn shz-btn--sm" onClick={handleExport}>
            导出备份
          </button>
          <button
            type="button"
            className="shz-btn shz-btn--ghost shz-btn--sm"
            onClick={() => importRef.current?.click()}
          >
            导入备份
          </button>
          <button
            type="button"
            className="shz-btn shz-btn--ghost shz-btn--sm shz-backup__danger"
            onClick={handleClearAll}
          >
            清空全部数据
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            style={{ display: 'none' }}
          />
        </div>
        {backupMsg && (
          <div
            className={backupMsg.kind === 'err' ? 'shz-alert' : 'shz-note'}
            style={{ marginTop: 10 }}
          >
            {backupMsg.text}
          </div>
        )}
      </section>

      {/* —— 资料编辑 —— */}
      {modal?.type === 'profile' && (
        <Modal onClose={() => setModal(null)}>
          <div className="shz-modal__head">
            <div>
              <div className="shz-eyebrow">PROFILE / 资料</div>
              <div className="shz-modal__title" style={{ marginTop: 4 }}>
                编辑个人资料
              </div>
            </div>
            <button
              type="button"
              className="shz-modal__close"
              onClick={() => setModal(null)}
              aria-label="关闭"
            >
              ×
            </button>
          </div>

          <form onSubmit={saveProfileDraft} style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div className="shz-profile__avatar" style={{ width: 64, height: 64, fontSize: 24 }}>
                {draftAvatar ? (
                  <img
                    src={draftAvatar}
                    alt="头像预览"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  (draftName || '识').slice(0, 1)
                )}
              </div>
              <input
                ref={avatarRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarPick}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className="shz-btn shz-btn--ghost shz-btn--sm"
                onClick={() => avatarRef.current?.click()}
                disabled={avatarBusy}
              >
                {avatarBusy ? '处理中…' : '上传头像'}
              </button>
              {draftAvatar && (
                <button
                  type="button"
                  className="shz-note"
                  style={{ border: 0, background: 'none', cursor: 'pointer', padding: 0 }}
                  onClick={() => setDraftAvatar(null)}
                >
                  移除
                </button>
              )}
            </div>

            <label>
              <span className="shz-label">昵称</span>
              <input
                className="shz-field"
                type="text"
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                placeholder="例如：小舟"
              />
            </label>

            <label>
              <span className="shz-label">一句话介绍</span>
              <textarea
                className="shz-field"
                rows={3}
                value={draftBio}
                onChange={(event) => setDraftBio(event.target.value)}
                placeholder="在学什么、想成为什么样的人…"
              />
            </label>

            {error && <div className="shz-alert">{error}</div>}

            <div style={{ display: 'flex', gap: 10 }}>
              <button type="submit" className="shz-btn shz-btn--sm">
                保存
              </button>
              <button
                type="button"
                className="shz-btn shz-btn--ghost shz-btn--sm"
                onClick={() => setModal(null)}
              >
                取消
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* —— 新建 / 编辑帖子 —— */}
      {(modal?.type === 'new' || modal?.type === 'edit') && (
        <Modal onClose={() => setModal(null)}>
          <div className="shz-modal__head">
            <div>
              <div className="shz-eyebrow">
                {modal.type === 'edit' ? 'EDIT / 编辑' : 'NEW POST / 新心得'}
              </div>
              <div className="shz-modal__title" style={{ marginTop: 4 }}>
                {modal.type === 'edit' ? '修改这篇心得' : '写一篇学习心得'}
              </div>
            </div>
            <button
              type="button"
              className="shz-modal__close"
              onClick={() => setModal(null)}
              aria-label="关闭"
            >
              ×
            </button>
          </div>

          <form onSubmit={savePost} style={{ display: 'grid', gap: 12 }}>
            <label>
              <span className="shz-label">标题</span>
              <input
                className="shz-field"
                type="text"
                value={postTitle}
                onChange={(event) => setPostTitle(event.target.value)}
                placeholder="例如：我终于搞懂了事件循环"
              />
            </label>

            <label>
              <span className="shz-label">正文</span>
              <textarea
                className="shz-field"
                rows={9}
                value={postContent}
                onChange={(event) => setPostContent(event.target.value)}
                placeholder="今天学了什么？卡在哪？怎么想通的？下次怎么做得更好？"
              />
            </label>

            <label>
              <span className="shz-label">标签（用逗号分隔，最多 6 个）</span>
              <input
                className="shz-field"
                type="text"
                value={postTags}
                onChange={(event) => setPostTags(event.target.value)}
                placeholder="JavaScript、复盘、读书"
              />
            </label>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <input
                ref={postImageRef}
                type="file"
                accept="image/*"
                onChange={handlePostImage}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                className="shz-btn shz-btn--ghost shz-btn--sm"
                onClick={() => postImageRef.current?.click()}
                disabled={imageBusy}
              >
                {imageBusy ? '处理中…' : postImage ? '换一张配图' : '加一张配图'}
              </button>
              {postImage && (
                <>
                  <img
                    src={postImage}
                    alt="配图预览"
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 8,
                      objectFit: 'cover',
                      border: '1px solid var(--shz-line)',
                    }}
                  />
                  <button
                    type="button"
                    className="shz-note"
                    style={{ border: 0, background: 'none', cursor: 'pointer', padding: 0 }}
                    onClick={() => setPostImage(null)}
                  >
                    移除
                  </button>
                </>
              )}
            </div>

            {error && <div className="shz-alert">{error}</div>}

            <div style={{ display: 'flex', gap: 10 }}>
              <button type="submit" className="shz-btn shz-btn--sm">
                发布
              </button>
              <button
                type="button"
                className="shz-btn shz-btn--ghost shz-btn--sm"
                onClick={() => setModal(null)}
              >
                取消
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* —— 查看帖子 —— */}
      {modal?.type === 'view' && (
        <Modal onClose={() => setModal(null)}>
          <div className="shz-modal__head">
            <div>
              <div className="shz-eyebrow">{formatDate(modal.post.updatedAt)}</div>
              <div className="shz-modal__title" style={{ marginTop: 4 }}>
                {modal.post.title}
              </div>
            </div>
            <button
              type="button"
              className="shz-modal__close"
              onClick={() => setModal(null)}
              aria-label="关闭"
            >
              ×
            </button>
          </div>

          {modal.post.image && (
            <img
              src={modal.post.image}
              alt={modal.post.title}
              style={{
                width: '100%',
                borderRadius: 14,
                marginBottom: 16,
                border: '1px solid var(--shz-line)',
              }}
            />
          )}

          <div
            style={{
              fontSize: 14.5,
              lineHeight: 1.85,
              color: 'var(--shz-ink-soft)',
              whiteSpace: 'pre-wrap',
            }}
          >
            {modal.post.content}
          </div>

          {modal.post.tags.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
              {modal.post.tags.map((tag) => (
                <span key={tag} className="shz-tag">
                  #{tag}
                </span>
              ))}
            </div>
          )}

          <div
            style={{
              display: 'flex',
              gap: 10,
              marginTop: 20,
              paddingTop: 16,
              borderTop: '1px solid var(--shz-line)',
            }}
          >
            <button
              type="button"
              className="shz-btn shz-btn--sm"
              onClick={() => openEdit(modal.post)}
            >
              编辑
            </button>
            <button
              type="button"
              className="shz-btn shz-btn--ghost shz-btn--sm"
              onClick={() => handleDelete(modal.post)}
            >
              删除
            </button>
            <span
              style={{
                marginLeft: 'auto',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                color: 'var(--shz-muted)',
                fontSize: 12,
              }}
            >
              <ShizhouMark style={{ width: 16, height: 16 }} />
              识舟
            </span>
          </div>
        </Modal>
      )}
    </div>
  );
}
