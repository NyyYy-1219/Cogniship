import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  fileToCompressedDataURL,
  loadBlogMedia,
  loadPosts,
  saveBlogMedia,
  savePosts,
  uid,
  type BlogPost,
  type PostKind,
} from '../lib/localStore';
import Markdown from '../components/Markdown';

const TOOL_WRAP = [
  { label: '加粗', title: '加粗（**文字**）', before: '**', after: '**', placeholder: '加粗文字' },
  { label: '斜体', title: '斜体（*文字*）', before: '*', after: '*', placeholder: '斜体文字' },
  { label: '高亮', title: '高亮（==文字==）', before: '==', after: '==', placeholder: '高亮文字' },
  { label: '代码', title: '行内代码（`代码`）', before: '`', after: '`', placeholder: '代码' },
];

const TOOL_BLOCK = [
  { label: '标题', title: '二级标题（## 小标题）', prefix: '## ', placeholder: '小标题' },
  { label: '列表', title: '无序列表（- 条目）', prefix: '- ', placeholder: '列表条目' },
  { label: '引用', title: '引用（> 内容）', prefix: '> ', placeholder: '引用内容' },
];

/** 标签以 # 开头；空标签 / 没有 # 的文本不会成为标签 */
function normalizeTag(raw: string): string | null {
  const value = raw.trim();
  if (!value.startsWith('#')) return null;
  const tag = value.replace(/^#+/, '').trim();
  return tag || null;
}

export default function BlogPostEditor() {
  const { postId } = useParams();
  return <BlogPostEditorInner key={postId ?? '__new__'} postId={postId} />;
}

function BlogPostEditorInner({ postId }: { postId: string | undefined }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const existing = useMemo(
    () => (postId ? loadPosts().find((post) => post.id === postId) : undefined),
    [postId],
  );
  const initialKind: PostKind =
    existing?.kind ?? (searchParams.get('kind') === 'article' ? 'article' : 'note');

  const [kind, setKind] = useState<PostKind>(initialKind);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [content, setContent] = useState(existing?.content ?? '');
  const [tagList, setTagList] = useState<string[]>(() =>
    Array.from(new Set(existing?.tags ?? [])).filter(Boolean).slice(0, 6),
  );
  const [tagDraft, setTagDraft] = useState('');
  const [cover, setCover] = useState<string | null>(existing?.image ?? null);
  const [error, setError] = useState('');
  const [coverBusy, setCoverBusy] = useState(false);
  const [inlineBusy, setInlineBusy] = useState(false);

  const contentRef = useRef<HTMLTextAreaElement>(null);
  const tagInputRef = useRef<HTMLInputElement>(null);
  const tagComposingRef = useRef(false);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const inlineInputRef = useRef<HTMLInputElement>(null);
  const inlineSelectionRef = useRef<{ start: number; end: number } | null>(null);

  const contentLength = Array.from(content).length;
  const isArticle = kind === 'article';

  /** 当前选区：如果焦点不在正文里，默认插入到末尾，避免误插到开头 */
  const getActiveSelection = () => {
    const el = contentRef.current;
    const value = el?.value ?? content;
    if (!el || document.activeElement !== el) {
      return { value, start: value.length, end: value.length };
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? start;
    return { value, start, end };
  };

  const replaceRange = (
    start: number,
    end: number,
    insert: string,
    selectStart?: number,
    selectEnd?: number,
  ) => {
    const el = contentRef.current;
    const value = el?.value ?? content;
    const safeStart = Math.max(0, Math.min(start, value.length));
    const safeEnd = Math.max(safeStart, Math.min(end, value.length));
    const next = `${value.slice(0, safeStart)}${insert}${value.slice(safeEnd)}`;
    const nextStart = safeStart + (selectStart ?? insert.length);
    const nextEnd = safeStart + (selectEnd ?? insert.length);
    setContent(next);
    window.requestAnimationFrame(() => {
      const target = contentRef.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(nextStart, nextEnd);
    });
  };

  const applyWrap = (before: string, after: string, placeholder: string) => {
    const { value, start, end } = getActiveSelection();
    const selected = value.slice(start, end);
    const inner = selected || placeholder;
    const insert = `${before}${inner}${after}`;
    replaceRange(start, end, insert, before.length, before.length + inner.length);
  };

  const applyBlock = (prefix: string, placeholder: string) => {
    const { value, start, end } = getActiveSelection();
    const lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineEndRaw = value.indexOf('\n', end);
    const lineEnd = lineEndRaw === -1 ? value.length : lineEndRaw;
    const block = value.slice(lineStart, lineEnd);

    if (end > start) {
      const updated = block
        .split('\n')
        .map((line) => `${prefix}${line}`)
        .join('\n');
      replaceRange(lineStart, lineEnd, updated, updated.length, updated.length);
      return;
    }
    if (!block.trim()) {
      const insert = `${prefix}${placeholder}`;
      replaceRange(lineStart, lineEnd, insert, prefix.length, insert.length);
      return;
    }
    replaceRange(lineStart, lineStart, prefix, start + prefix.length, start + prefix.length);
  };

  const handleInlineImageClick = () => {
    const { start, end } = getActiveSelection();
    inlineSelectionRef.current = { start, end };
    inlineInputRef.current?.click();
  };

  const handleInlineImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('请选择图片文件');
      return;
    }
    if (file.size > 40 * 1024 * 1024) {
      setError('图片太大（超过 40MB），请先压缩再用');
      return;
    }
    setError('');
    setInlineBusy(true);
    try {
      const dataUrl = await fileToCompressedDataURL(file, 1200, 0.8);
      const media = loadBlogMedia();
      const id = `media-${uid()}`;
      media[id] = dataUrl;
      if (!saveBlogMedia(media)) {
        throw new Error('本地存储空间不足，图片保存失败。请先导出备份并清理旧图片。');
      }

      const el = contentRef.current;
      const value = el?.value ?? content;
      const saved = inlineSelectionRef.current;
      const start = Math.max(0, Math.min(saved?.start ?? value.length, value.length));
      const end = Math.max(start, Math.min(saved?.end ?? start, value.length));
      const alt = file.name.replace(/\.[^.]+$/, '').replace(/[[\]\r\n]/g, ' ').trim() || '插图';
      const markdown = `![${alt}](blog-media:${id})`;
      const leading = start > 0 && value[start - 1] !== '\n' ? '\n\n' : '';
      const trailing = end < value.length && value[end] !== '\n' ? '\n\n' : '';
      const next = `${value.slice(0, start)}${leading}${markdown}${trailing}${value.slice(end)}`;
      setContent(next);
      const cursor = start + leading.length + markdown.length + trailing.length;
      window.requestAnimationFrame(() => {
        const target = contentRef.current;
        if (!target) return;
        target.focus();
        target.setSelectionRange(cursor, cursor);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片插入失败');
    } finally {
      setInlineBusy(false);
      inlineSelectionRef.current = null;
    }
  };

  const handleCover = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('请选择图片文件');
      return;
    }
    setError('');
    setCoverBusy(true);
    try {
      setCover(await fileToCompressedDataURL(file, 1280, 0.82));
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片处理失败');
    } finally {
      setCoverBusy(false);
    }
  };

  const appendTags = (tokens: string[]) => {
    const normalized = tokens.map(normalizeTag).filter((tag): tag is string => Boolean(tag));
    if (!normalized.length) return;
    setTagList((prev) => {
      const next = [...prev];
      for (const tag of normalized) {
        if (next.length >= 6) break;
        if (!next.includes(tag)) next.push(tag);
      }
      return next;
    });
  };

  const commitTagDraft = () => {
    if (normalizeTag(tagDraft)) appendTags([tagDraft]);
    setTagDraft('');
  };

  const handleTagDraftChange = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    if (tagComposingRef.current) {
      setTagDraft(value);
      return;
    }
    if (!/\s/.test(value)) {
      setTagDraft(value);
      return;
    }
    const tokens = value.split(/\s+/);
    const endsWithSpace = /\s$/.test(value);
    const completed = endsWithSpace ? tokens.filter(Boolean) : tokens.slice(0, -1).filter(Boolean);
    appendTags(completed);
    setTagDraft(endsWithSpace ? '' : (tokens[tokens.length - 1] ?? ''));
  };

  const handleTagKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === ' ' || (event.key === 'Enter' && tagDraft.trim())) {
      event.preventDefault();
      commitTagDraft();
      return;
    }
    if (event.key === 'Backspace' && !tagDraft) {
      setTagList((prev) => prev.slice(0, -1));
    }
  };

  const handleTagBlur = () => {
    if (tagDraft) commitTagDraft();
  };

  const removeTag = (tag: string) => {
    setTagList((prev) => prev.filter((item) => item !== tag));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanContent = content.trim();
    const length = Array.from(cleanContent).length;
    if (!cleanContent) {
      setError('正文还没写呢');
      return;
    }
    if (kind === 'note' && length > 200) {
      setError(`随手记最多 200 字，现在 ${length} 字，请精简一下`);
      return;
    }
    const cleanTitle = title.trim();
    if (kind === 'article' && !cleanTitle) {
      setError('给文章起个标题吧');
      return;
    }
    const finalTitle = cleanTitle || '随手记';
    const pendingTag = normalizeTag(tagDraft);
    const finalTags = [...tagList];
    if (pendingTag && finalTags.length < 6 && !finalTags.includes(pendingTag)) {
      finalTags.push(pendingTag);
    }
    const posts = loadPosts();
    const now = Date.now();
    const id = existing?.id ?? uid();
    const nextPosts: BlogPost[] = existing
      ? posts.map((post) =>
          post.id === existing.id
            ? {
                ...post,
                kind,
                title: finalTitle,
                content: cleanContent,
                tags: finalTags,
                image: cover,
                updatedAt: now,
              }
            : post,
        )
      : [
          {
            id,
            kind,
            title: finalTitle,
            content: cleanContent,
            tags: finalTags,
            image: cover,
            createdAt: now,
            updatedAt: now,
          },
          ...posts,
        ];
    if (!savePosts(nextPosts)) {
      setError('保存失败：本地存储空间不足。请删掉一些旧图片，或先到个人主页导出备份。');
      return;
    }
    navigate(`/blog/${id}`);
  };

  if (postId && !existing) {
    return (
      <div className="shz-postpage shz-editorpage">
        <Link to="/blog" className="shz-postpage__back">
          ← 返回个人主页
        </Link>
        <div className="shz-empty">
          没有找到这条动态，可能已经被删除了。
          <div style={{ marginTop: 12 }}>
            <Link to="/blog" className="shz-btn shz-btn--sm">
              返回个人主页
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const kindLabel = isArticle ? '长文章' : '随手记';
  const heading = existing ? `编辑${kindLabel}` : isArticle ? '写长文章' : '写随手记';
  const backTo = existing ? `/blog/${existing.id}` : '/blog';
  const backLabel = existing ? '← 返回文章' : '← 返回个人主页';

  return (
    <div className="shz-postpage shz-editorpage">
      <div className="shz-postpage__top">
        <Link to={backTo} className="shz-postpage__back">
          {backLabel}
        </Link>
        <span className="shz-chip">本地保存 · 未发布到网络</span>
      </div>

      <section className="shz-card shz-postpage__article shz-editorpage__card">
        <div className="shz-postpage__kind">
          {existing ? 'EDIT' : 'NEW'} / {isArticle ? 'ARTICLE' : 'NOTE'}
        </div>
        <h1 className="shz-editorpage__title">{heading}</h1>

        <form className="shz-editor-form" onSubmit={handleSubmit}>
          <div className="shz-kindseg" role="group" aria-label="动态类型">
            <button
              type="button"
              aria-pressed={kind === 'note'}
              onClick={() => setKind('note')}
            >
              随手记
            </button>
            <button
              type="button"
              aria-pressed={isArticle}
              onClick={() => setKind('article')}
            >
              长文章
            </button>
          </div>

          <label>
            <span className="shz-label">标题{kind === 'note' ? '（可选）' : ''}</span>
            <input
              className="shz-field"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={kind === 'note' ? '可以不写标题' : '例如：我终于搞懂了事件循环'}
            />
          </label>

          <div>
            <span className="shz-label">标签（# 开头，空格结束，最多 6 个）</span>
            <div
              className="shz-taginput"
              onClick={() => tagInputRef.current?.focus()}
            >
              {tagList.map((tag) => (
                <span key={tag} className="shz-taginput__tag">
                  #{tag}
                  <button
                    type="button"
                    className="shz-taginput__remove"
                    aria-label={`移除标签 ${tag}`}
                    title={`移除标签 ${tag}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      removeTag(tag);
                    }}
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                ref={tagInputRef}
                className="shz-taginput__field"
                type="text"
                value={tagDraft}
                onChange={handleTagDraftChange}
                onKeyDown={handleTagKeyDown}
                onBlur={handleTagBlur}
                onCompositionStart={() => {
                  tagComposingRef.current = true;
                }}
                onCompositionEnd={() => {
                  tagComposingRef.current = false;
                }}
                placeholder={
                  tagList.length >= 6
                    ? '最多 6 个标签，可删除后继续输入'
                    : tagList.length === 0
                      ? '#JavaScript #复盘 #读书'
                      : '继续输入 #标签，空格结束'
                }
                aria-label="输入 #标签，按空格完成"
              />
            </div>
            <p className="shz-note" style={{ margin: '6px 0 0' }}>
              输入 #标签 后按空格完成，例如 #JavaScript 空格 #复盘；最多 6 个。
            </p>
          </div>

          <div>
            <span className="shz-label">封面图（可选，用于动态卡片；正文插图请用下方工具栏）</span>
            <div className="shz-editor-cover">
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                onChange={handleCover}
                hidden
              />
              <button
                type="button"
                className="shz-btn shz-btn--ghost shz-btn--sm"
                onClick={() => coverInputRef.current?.click()}
                disabled={coverBusy}
              >
                {coverBusy ? '处理中…' : cover ? '换一张封面' : '上传封面'}
              </button>
              {cover && (
                <>
                  <img className="shz-editor-cover__preview" src={cover} alt="封面预览" />
                  <button type="button" className="shz-linkbtn" onClick={() => setCover(null)}>
                    移除
                  </button>
                </>
              )}
              <span className="shz-note">封面只用于列表卡片；长文章正文里的图片可用工具栏“插入图片”。</span>
            </div>
          </div>

          <div className="shz-editor-grid">
            <div className="shz-editor-pane">
              <div className="shz-editor-pane__head">
                <span>MARKDOWN / 正文</span>
                <span className={kind === 'note' && contentLength > 200 ? 'shz-note--warn' : undefined}>
                  {kind === 'note' ? `${contentLength} / 200` : `${contentLength} 字符`}
                </span>
              </div>
              <div className="shz-md-toolbar" role="toolbar" aria-label="Markdown 格式工具栏">
                {TOOL_WRAP.map((tool) => (
                  <button
                    key={tool.label}
                    type="button"
                    className="shz-md-tool"
                    title={tool.title}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyWrap(tool.before, tool.after, tool.placeholder)}
                  >
                    {tool.label}
                  </button>
                ))}
                {TOOL_BLOCK.map((tool) => (
                  <button
                    key={tool.label}
                    type="button"
                    className="shz-md-tool"
                    title={tool.title}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyBlock(tool.prefix, tool.placeholder)}
                  >
                    {tool.label}
                  </button>
                ))}
                <button
                  type="button"
                  className="shz-md-tool"
                  title="链接（https://…）"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => applyWrap('[', '](https://)', '链接文字')}
                >
                  链接
                </button>
                {isArticle && (
                  <>
                    <span className="shz-md-toolbar__sep" aria-hidden="true" />
                    <input
                      ref={inlineInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleInlineImage}
                      hidden
                    />
                    <button
                      type="button"
                      className="shz-md-tool"
                      title="插入本地图片（自动压缩后嵌入正文）"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={handleInlineImageClick}
                      disabled={inlineBusy}
                    >
                      {inlineBusy ? '处理中…' : '插入图片'}
                    </button>
                  </>
                )}
              </div>
              <textarea
                ref={contentRef}
                className="shz-field shz-editor-textarea"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder={
                  kind === 'note'
                    ? '随手记一下此刻的想法（200 字以内，支持 Markdown）…'
                    : '正文（支持 Markdown：# 标题、**加粗**、*斜体*、==高亮==、- 列表、> 引用、`代码`）…'
                }
                aria-label="正文"
              />
              <div className="shz-editor-pane__foot">
                <span>
                  支持 Markdown：**加粗**、*斜体*、==高亮==、# 标题、- 列表、&gt; 引用、`代码`
                </span>
                {isArticle ? (
                  <span>
                    图片：{inlineBusy ? '处理中…' : '用上方“插入图片”插入正文（自动压缩保存到本地）'}
                  </span>
                ) : (
                  <span>随手记 200 字以内；需要插图请切换为长文章。</span>
                )}
              </div>
            </div>

            <div className="shz-editor-preview" aria-label="实时预览">
              <div className="shz-editor-pane__head">
                <span>PREVIEW / 实时预览</span>
              </div>
              <div className="shz-editor-preview__body">
                <div className="shz-eyebrow">
                  {isArticle ? '文章预览' : '随手记预览'}
                </div>
                <h2 className="shz-editor-preview__title">
                  {title.trim() || (isArticle ? '未命名文章' : '随手记')}
                </h2>
                {cover && <img className="shz-editor-preview__cover" src={cover} alt="" />}
                {content.trim() ? (
                  <Markdown source={content} className="shz-editor-preview__md" />
                ) : (
                  <p className="shz-editor-preview__empty">
                    预览会显示在这里。支持 **加粗**、*斜体*、==高亮== 与 Markdown 标题、列表、引用、代码。
                  </p>
                )}
              </div>
            </div>
          </div>

          {error && (
            <div className="shz-alert" role="alert">
              {error}
            </div>
          )}

          <div className="shz-editor-actions">
            <button type="submit" className="shz-btn shz-btn--sm">
              {existing ? '保存修改' : '发布'}
            </button>
            <Link to={backTo} className="shz-btn shz-btn--ghost shz-btn--sm">
              取消
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
