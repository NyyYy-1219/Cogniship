import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  clearAllLocalData,
  createBackup,
  isoDay,
  loadCalendar,
  loadCollections,
  loadPosts,
  loadProfile,
  localDataUsage,
  restoreBackup,
  saveCalendar,
  saveCollections,
  savePosts,
  saveProfile,
  uid,
  type BlogPost,
  type CalendarEntry,
  type Collection,
  type Profile,
} from '../lib/localStore';
import { createDemoPosts, DEMO_SEED_FLAG } from '../lib/demoPosts';
import { isSeedAccountActive } from '../lib/localAuth';
import { useAuthStore } from '../store/authStore';
import RollingNumber from '../components/RollingNumber';
import Gallery, { type GalleryItem } from '../components/Gallery';
import MomentsHoldButton from '../components/MomentsHoldButton';
import UserAvatarIcon from '../components/UserAvatarIcon';
import Markdown from '../components/Markdown';
import { markdownToPlain } from '../utils/markdown';
import { NumTag } from '../components/Decor';
import { usePomodoroStore } from '../store/pomodoroStore';
import { formatBytes, formatMinutes } from '../utils/format';

function formatDateTime(ts: number): string {
  const date = new Date(ts);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function formatMonthDay(ts: number): string {
  const date = new Date(ts);
  return `${date.getMonth() + 1}.${String(date.getDate()).padStart(2, '0')}`;
}

function excerptOf(content: string, limit = 150): string {
  const flat = content.replace(/\s+/g, ' ').trim();
  return flat.length > limit ? `${flat.slice(0, limit)}…` : flat;
}

/** 随手记折叠高度，与 .shz-dyn__note.is-collapsed 的 max-height 对应 */
const NOTE_COLLAPSED_EM = 5.4;

/**
 * 模糊匹配：不区分大小写，支持子串与「按顺序跳过字符」的子序列匹配。
 * 多个以空格分隔的关键词需要全部命中；例：「事循」能匹配「事件循环」。
 */
function fuzzyMatches(text: string, query: string): boolean {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const haystack = text.toLowerCase();
  return tokens.every((token) => {
    if (haystack.includes(token)) return true;
    // 短英文词只做子串匹配，避免 "ae" 以子序列误命中长篇正文里的 a…e
    const allowFuzzy = token.length >= 3 || /[\u3400-\u9fff]/.test(token);
    if (!allowFuzzy) return false;
    let index = 0;
    for (const char of haystack) {
      if (char === token[index]) index += 1;
      if (index === token.length) return true;
    }
    return false;
  });
}

function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="shz-modal" role="dialog" aria-modal="true">
      <div className="shz-modal__mask" onClick={onClose} />
      <div className="shz-modal__panel">{children}</div>
    </div>
  );
}

type ModalState = { type: 'profile' } | null;

type SpaceTab = 'feed' | 'works' | 'collections' | 'data';

interface ActivityItem {
  id: string;
  ts: number;
  text: string;
  detail?: string;
  to?: string;
}

type CropKind = 'avatar' | 'banner';

interface CropSession {
  kind: CropKind;
  url: string;
  image: HTMLImageElement;
  iw: number;
  ih: number;
  zoom: number;
  fx: number;
  fy: number;
}

function decodeImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片读取失败，请换一张图片试试'));
    image.src = url;
  });
}

function clampValue(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 计算裁剪舞台里的图片显示尺寸与偏移（zoom=1 时刚好铺满舞台） */
function cropGeometry(crop: CropSession, sw: number, sh: number) {
  const width = Math.max(1, sw);
  const height = Math.max(1, sh);
  const base = Math.max(width / crop.iw, height / crop.ih);
  const scale = base * Math.max(1, crop.zoom);
  const dw = crop.iw * scale;
  const dh = crop.ih * scale;
  const minFx = width / (2 * dw);
  const maxFx = 1 - width / (2 * dw);
  const minFy = height / (2 * dh);
  const maxFy = 1 - height / (2 * dh);
  const fx = clampValue(crop.fx, minFx, maxFx);
  const fy = clampValue(crop.fy, minFy, maxFy);
  const tx = width / 2 - fx * dw;
  const ty = height / 2 - fy * dh;
  return { scale, dw, dh, fx, fy, tx, ty, minFx, maxFx, minFy, maxFy };
}

export default function Blog() {
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  const [posts, setPosts] = useState<BlogPost[]>(() => {
    const existing = loadPosts();
    if (existing.length > 0) return existing;
    if (!isSeedAccountActive()) return existing;
    try {
      if (localStorage.getItem(DEMO_SEED_FLAG)) return existing;
      const demo = createDemoPosts();
      savePosts(demo);
      localStorage.setItem(DEMO_SEED_FLAG, '1');
      return demo;
    } catch {
      return existing;
    }
  });
  const navigate = useNavigate();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const username = useAuthStore((state) => state.username);
  const [modal, setModal] = useState<ModalState>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<SpaceTab>('feed');
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTag = searchParams.get('tag');
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [overflowingNotes, setOverflowingNotes] = useState<Record<string, boolean>>({});
  const noteBodyRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [backupMsg, setBackupMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  // —— 动态 / 标签模糊搜索 ——
  const [feedQuery, setFeedQuery] = useState('');
  const [tagQuery, setTagQuery] = useState('');

  // —— 作品红心筛选 ——
  const [onlyHearted, setOnlyHearted] = useState(false);

  // —— 收藏夹 ——
  const [collections, setCollections] = useState<Collection[]>(() => loadCollections());
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [collectionError, setCollectionError] = useState('');
  const [renamingCollectionId, setRenamingCollectionId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [pickCollectionId, setPickCollectionId] = useState<string | null>(null);
  const [pickIds, setPickIds] = useState<string[]>([]);
  const [pickQuery, setPickQuery] = useState('');

  // —— 头像 / 封面裁剪 ——
  const [crop, setCrop] = useState<CropSession | null>(null);
  const [cropStage, setCropStage] = useState({ w: 0, h: 0 });
  const cropStageRef = useRef<HTMLDivElement>(null);
  const cropDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    fx: number;
    fy: number;
  } | null>(null);
  const cropOpen = crop !== null;
  const cropUrl = crop?.url ?? null;

  // 弹窗打开时：Esc 关闭并锁定页面滚动（裁剪弹层打开时先交给裁剪层处理 Esc）
  useEffect(() => {
    if (modal === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && crop === null) setModal(null);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [modal, crop]);

  // 裁剪弹层：Esc 关闭
  useEffect(() => {
    if (!crop) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCrop(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [crop]);

  // 裁剪舞台尺寸（响应式）
  useEffect(() => {
    if (!cropOpen) return;
    const el = cropStageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) setCropStage({ w: rect.width, h: rect.height });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [cropOpen]);

  // 释放裁剪预览的 object URL（只在 URL 改变时清理，避免拖动时反复 revoke）
  useEffect(() => {
    if (!cropUrl) return;
    return () => URL.revokeObjectURL(cropUrl);
  }, [cropUrl]);

  // 收藏夹选文弹窗：Esc 关闭并锁定背景滚动
  useEffect(() => {
    if (!pickCollectionId) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPickCollectionId(null);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [pickCollectionId]);

  // —— 资料编辑 ——
  const [draftName, setDraftName] = useState('');
  const [draftBio, setDraftBio] = useState('');
  const [draftAvatar, setDraftAvatar] = useState<string | null>(null);
  const [draftBanner, setDraftBanner] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [bannerBusy, setBannerBusy] = useState(false);
  const avatarRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLInputElement>(null);

  const sorted = useMemo(() => [...posts].sort((a, b) => b.updatedAt - a.updatedAt), [posts]);
  const postIdSet = useMemo(() => new Set(posts.map((post) => post.id)), [posts]);

  const tagCounts = useMemo(() => {
    const map = new Map<string, number>();
    posts.forEach((post) => {
      new Set(post.tags).forEach((tag) => {
        map.set(tag, (map.get(tag) ?? 0) + 1);
      });
    });
    return map;
  }, [posts]);

  const tagList = useMemo(
    () =>
      Array.from(tagCounts.entries()).sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      ),
    [tagCounts],
  );

  const visibleTagList = useMemo(
    () => tagList.filter(([tag]) => fuzzyMatches(tag, tagQuery)),
    [tagList, tagQuery],
  );

  const searchedPosts = useMemo(() => {
    const query = feedQuery.trim();
    if (!query) return sorted;
    return sorted.filter((post) =>
      fuzzyMatches(
        `${post.title}\n${markdownToPlain(post.content)}\n${post.tags.join(' ')}`,
        query,
      ),
    );
  }, [sorted, feedQuery]);

  const feedPosts = useMemo(
    () => (activeTag ? searchedPosts.filter((post) => post.tags.includes(activeTag)) : searchedPosts),
    [searchedPosts, activeTag],
  );

  // 随手记：只在真实内容高度超过折叠高度时显示「展开」按钮。
  useEffect(() => {
    if (tab !== 'feed') return;
    const measure = () => {
      setOverflowingNotes((prev) => {
        const next: Record<string, boolean> = {};
        let changed = false;
        for (const post of feedPosts) {
          if (post.kind !== 'note') continue;
          const body = noteBodyRefs.current[post.id];
          if (!body) continue;
          const fontSize = parseFloat(getComputedStyle(body).fontSize) || 14;
          const overflow = body.scrollHeight > fontSize * NOTE_COLLAPSED_EM + 1;
          next[post.id] = overflow;
          if (prev[post.id] !== overflow) changed = true;
        }
        if (!changed) {
          const prevKeys = Object.keys(prev);
          if (prevKeys.length === Object.keys(next).length) return prev;
        }
        return next;
      });
    };

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    for (const post of feedPosts) {
      if (post.kind !== 'note') continue;
      const body = noteBodyRefs.current[post.id];
      if (body) observer?.observe(body);
    }
    const frame = window.requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [feedPosts, tab]);

  const selectedCollection =
    collections.find((collection) => collection.id === activeCollectionId) ??
    collections[0] ??
    null;

  const collectionPosts = useMemo(
    () =>
      selectedCollection
        ? sorted.filter((post) => selectedCollection.postIds.includes(post.id))
        : [],
    [sorted, selectedCollection],
  );

  const pickCollection = pickCollectionId
    ? collections.find((collection) => collection.id === pickCollectionId) ?? null
    : null;

  const pickPosts = useMemo(() => {
    const query = pickQuery.trim();
    if (!query) return sorted;
    return sorted.filter((post) =>
      fuzzyMatches(
        `${post.title}\n${markdownToPlain(post.content)}\n${post.tags.join(' ')}`,
        query,
      ),
    );
  }, [sorted, pickQuery]);

  const persistPosts = (next: BlogPost[]): boolean => {
    if (!savePosts(next)) {
      setError('本地存储空间不足，保存失败。请删掉一些旧图片，或到「数据与备份」导出备份。');
      return false;
    }
    setPosts(next);
    return true;
  };

  const persistCollections = (next: Collection[]): boolean => {
    if (!saveCollections(next)) {
      setCollectionError('本地存储空间不足，收藏夹保存失败。');
      return false;
    }
    setCollections(next);
    setCollectionError('');
    return true;
  };

  const handleCreateCollection = (event: FormEvent) => {
    event.preventDefault();
    const name = newCollectionName.trim();
    if (!name) {
      setCollectionError('给收藏夹起个名字吧');
      return;
    }
    if (collections.some((collection) => collection.name === name)) {
      setCollectionError('已经有同名收藏夹了');
      return;
    }
    const now = Date.now();
    const collection: Collection = {
      id: uid(),
      name,
      postIds: [],
      createdAt: now,
      updatedAt: now,
    };
    if (!persistCollections([collection, ...collections])) return;
    setNewCollectionName('');
    setActiveCollectionId(collection.id);
  };

  const handleDeleteCollection = (collection: Collection) => {
    if (!window.confirm(`确定删除收藏夹「${collection.name}」吗？`)) return;
    const next = collections.filter((item) => item.id !== collection.id);
    if (!persistCollections(next)) return;
    if (activeCollectionId === collection.id) setActiveCollectionId(null);
    if (renamingCollectionId === collection.id) setRenamingCollectionId(null);
  };

  const handleRenameCollection = (event: FormEvent, id: string) => {
    event.preventDefault();
    const name = renameValue.trim();
    if (!name) {
      setCollectionError('收藏夹名称不能为空');
      return;
    }
    if (collections.some((collection) => collection.id !== id && collection.name === name)) {
      setCollectionError('已经有同名收藏夹了');
      return;
    }
    const next = collections.map((collection) =>
      collection.id === id ? { ...collection, name, updatedAt: Date.now() } : collection,
    );
    if (!persistCollections(next)) return;
    setRenamingCollectionId(null);
    setRenameValue('');
  };

  const openPicker = (collection: Collection) => {
    setPickCollectionId(collection.id);
    setPickIds(collection.postIds.filter((id) => postIdSet.has(id)));
    setPickQuery('');
    setCollectionError('');
  };

  const togglePickId = (id: string) => {
    setPickIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSavePick = () => {
    if (!pickCollectionId) return;
    const next = collections.map((collection) =>
      collection.id === pickCollectionId
        ? {
            ...collection,
            postIds: pickIds.filter((id) => postIdSet.has(id)),
            updatedAt: Date.now(),
          }
        : collection,
    );
    if (!persistCollections(next)) return;
    setPickCollectionId(null);
  };

  const handleRemoveFromCollection = (collectionId: string, postId: string) => {
    const next = collections.map((collection) =>
      collection.id === collectionId
        ? {
            ...collection,
            postIds: collection.postIds.filter((id) => id !== postId),
            updatedAt: Date.now(),
          }
        : collection,
    );
    if (!persistCollections(next)) return;
  };

  const applyTag = (tag: string) => {
    const next = new URLSearchParams(searchParams);
    if (next.get('tag') === tag) next.delete('tag');
    else next.set('tag', tag);
    setSearchParams(next);
    setTab('feed');
  };

  const clearTagFilter = () => {
    if (activeTag) applyTag(activeTag);
  };

  const toggleNote = (id: string) => {
    setExpandedNotes((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // ---------- 资料 ----------
  const openProfile = () => {
    setDraftName(profile.name);
    setDraftBio(profile.bio);
    setDraftAvatar(profile.avatar);
    setDraftBanner(profile.banner);
    setError('');
    setModal({ type: 'profile' });
  };

  const startCrop = async (file: File, kind: CropKind) => {
    setError('');
    if (!file.type.startsWith('image/')) {
      setError('请选择图片文件');
      return;
    }
    const setBusy = kind === 'avatar' ? setAvatarBusy : setBannerBusy;
    setBusy(true);
    let url = '';
    try {
      url = URL.createObjectURL(file);
      const image = await decodeImage(url);
      setCrop({
        kind,
        url,
        image,
        iw: image.naturalWidth,
        ih: image.naturalHeight,
        zoom: 1,
        fx: 0.5,
        fy: 0.5,
      });
      setCropStage(kind === 'avatar' ? { w: 280, h: 280 } : { w: 520, h: 160 });
    } catch (err) {
      if (url) URL.revokeObjectURL(url);
      setError(err instanceof Error ? err.message : '图片读取失败');
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void startCrop(file, 'avatar');
  };

  const handleBannerPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void startCrop(file, 'banner');
  };

  const updateCropZoom = (zoom: number) => {
    setCrop((prev) => {
      if (!prev) return prev;
      const next = { ...prev, zoom };
      const geo = cropGeometry(next, cropStage.w, cropStage.h);
      return {
        ...next,
        fx: clampValue(prev.fx, geo.minFx, geo.maxFx),
        fy: clampValue(prev.fy, geo.minFy, geo.maxFy),
      };
    });
  };

  const onCropPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!crop) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    cropDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      fx: crop.fx,
      fy: crop.fy,
    };
  };

  const onCropPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = cropDragRef.current;
    if (!crop || !drag || drag.pointerId !== event.pointerId) return;
    const geo = cropGeometry(crop, cropStage.w, cropStage.h);
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    const fx = clampValue(drag.fx - dx / geo.dw, geo.minFx, geo.maxFx);
    const fy = clampValue(drag.fy - dy / geo.dh, geo.minFy, geo.maxFy);
    setCrop((prev) => (prev ? { ...prev, fx, fy } : prev));
  };

  const onCropPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (cropDragRef.current?.pointerId === event.pointerId) {
      cropDragRef.current = null;
    }
  };

  const cancelCrop = () => {
    cropDragRef.current = null;
    setCrop(null);
  };

  const confirmCrop = () => {
    if (!crop) return;
    const geo = cropGeometry(crop, cropStage.w, cropStage.h);
    const srcW = cropStage.w / geo.scale;
    const srcH = cropStage.h / geo.scale;
    const srcX = -geo.tx / geo.scale;
    const srcY = -geo.ty / geo.scale;
    const outW = crop.kind === 'avatar' ? 400 : 1200;
    const outH = Math.max(1, Math.round(outW * (cropStage.h / cropStage.w)));
    try {
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('当前浏览器无法处理图片');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(crop.image, srcX, srcY, srcW, srcH, 0, 0, outW, outH);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      if (crop.kind === 'avatar') setDraftAvatar(dataUrl);
      else setDraftBanner(dataUrl);
      setCrop(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '裁剪失败');
    }
  };

  const saveProfileDraft = (event: FormEvent) => {
    event.preventDefault();
    const next: Profile = {
      name: draftName.trim(),
      bio: draftBio.trim(),
      avatar: draftAvatar,
      banner: draftBanner,
    };
    if (!saveProfile(next)) {
      setError('保存失败：本地存储空间不足。');
      return;
    }
    setProfile(next);
    setModal(null);
  };

  // ---------- 帖子入口 ----------
  const openNew = () => navigate('/blog/new');
  const openNewArticle = () => navigate('/blog/new?kind=article');
  const openEdit = (post: BlogPost) => navigate(`/blog/${post.id}/edit`);

  const handleDelete = (post: BlogPost) => {
    if (!window.confirm(`确定删除「${post.title}」吗？`)) return;
    if (!persistPosts(posts.filter((item) => item.id !== post.id))) return;
    const nextCollections = collections.map((collection) =>
      collection.postIds.includes(post.id)
        ? {
            ...collection,
            postIds: collection.postIds.filter((id) => id !== post.id),
            updatedAt: Date.now(),
          }
        : collection,
    );
    if (nextCollections.some((collection, index) => collection !== collections[index])) {
      persistCollections(nextCollections);
    }
    setModal(null);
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
    clearAllLocalData();
    window.location.reload();
  };

  const handleLoadDemo = () => {
    const demo = createDemoPosts();
    const existingIds = new Set(posts.map((post) => post.id));
    const fresh = demo.filter((post) => !existingIds.has(post.id));
    if (fresh.length === 0) {
      setBackupMsg({ kind: 'ok', text: '示例文章已经在列表里了。' });
      return;
    }
    if (!persistPosts([...fresh, ...posts])) return;
    try {
      localStorage.setItem(DEMO_SEED_FLAG, '1');
    } catch {
      // 忽略
    }
    setTab('feed');
    setBackupMsg({ kind: 'ok', text: `已载入 ${fresh.length} 条示例文章。` });
  };

  const displayName = isAuthenticated
    ? profile.name.trim() || username || '识舟人'
    : '识舟人';
  const bio = profile.bio.trim();

  // —— 汇总数据：个人主页顶部与侧栏都会用到 ——
  const today = isoDay();
  const pomodoro = usePomodoroStore((state) => state.stats);
  const usage = localDataUsage();
  const [calendar, setCalendar] = useState<CalendarEntry[]>(() => loadCalendar());
  const todayFocus = pomodoro.days[today]?.minutes ?? 0;
  const studyDays = useMemo(
    () => new Set([...calendar.map((entry) => entry.date), ...Object.keys(pomodoro.days)]).size,
    [calendar, pomodoro.days],
  );
  const realWorks = useMemo(() => calendar.filter((entry) => entry.image).length, [calendar]);
  const heartedWorks = useMemo(
    () => calendar.filter((entry) => entry.image && entry.hearted).length,
    [calendar],
  );
  // 作品画廊：只展示学习日历里真实上传过的作品（不再有占位块）
  const galleryItems = useMemo<GalleryItem[]>(() => {
    return calendar
      .filter((entry) => entry.image && (!onlyHearted || entry.hearted))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((entry) => ({
        id: entry.id,
        src: entry.image as string,
        title: entry.title,
        meta: entry.date,
        hearted: Boolean(entry.hearted),
      }));
  }, [calendar, onlyHearted]);

  const toggleWorkHeart = (id: string) => {
    const next = calendar.map((entry) =>
      entry.id === id ? { ...entry, hearted: !entry.hearted } : entry,
    );
    if (!saveCalendar(next)) {
      setBackupMsg({ kind: 'err', text: '本地存储空间不足，红心保存失败。' });
      return;
    }
    setCalendar(next);
  };

  // —— 最新动态：由动态 / 学习日历 / 番茄钟记录汇总的近期操作时间轴 ——
  const activities = useMemo<ActivityItem[]>(() => {
    const events: ActivityItem[] = [];

    sorted.forEach((post) => {
      const label = post.kind === 'note' ? '随手记' : '长文章';
      const detail = post.title === '随手记' ? undefined : post.title;
      events.push({
        id: `post-${post.id}`,
        ts: post.createdAt,
        text: `新增一条${label}`,
        detail,
        to: `/blog/${post.id}`,
      });
      if (post.updatedAt > post.createdAt + 60_000) {
        events.push({
          id: `post-u-${post.id}`,
          ts: post.updatedAt,
          text: `更新了一条${label}`,
          detail,
          to: `/blog/${post.id}`,
        });
      }
    });

    calendar.forEach((entry) => {
      events.push({
        id: `calendar-${entry.id}`,
        ts: entry.createdAt,
        text: entry.image ? '上传了一件作品' : '记了一条学习记录',
        detail: entry.title,
        to: '/calendar',
      });
    });

    Object.entries(pomodoro.days).forEach(([day, record]) => {
      if (record.sessions > 0) {
        events.push({
          id: `pomo-${day}`,
          ts: new Date(`${day}T12:00:00`).getTime(),
          text: `完成了 ${record.sessions} 个番茄`,
          detail: `${record.minutes} 分钟`,
          to: '/pomodoro',
        });
      }
    });

    return events.sort((a, b) => b.ts - a.ts).slice(0, 8);
  }, [sorted, calendar, pomodoro.days]);

  const cropGeo = crop ? cropGeometry(crop, cropStage.w, cropStage.h) : null;

  return (
    <div className="shz-space">
      {/* 顶部封面：B 站个人空间式横幅 */}
      <div
        className={`shz-space__banner${profile.banner ? ' has-image' : ''}`}
        style={profile.banner ? { backgroundImage: `url(${profile.banner})` } : undefined}
      >
        <div className="shz-space__banner-top">
          <NumTag num="04" label="PERSONAL SPACE" />
          <span className="shz-space__banner-en">COGNISHIP / 识舟</span>
        </div>
        <span className="shz-space__banner-word" aria-hidden="true">
          COGNISHIP
        </span>
      </div>

      {/* 头像 + 身份 + 数据 + 操作 */}
      <header className="shz-space__head">
        <div className="shz-space__avatar">
          {isAuthenticated && profile.avatar ? (
            <img src={profile.avatar} alt={displayName} />
          ) : (
            <UserAvatarIcon className="shz-user-icon" />
          )}
        </div>

        <div className="shz-space__intro">
          <div className="shz-space__name-row">
            <h1 className="shz-space__name">{displayName}</h1>
            <span className="shz-space__badge">STUDY LOG</span>
          </div>
          {bio && <p className="shz-space__bio">{bio}</p>}
          <div className="shz-space__stats">
            <div>
              <b>
                <RollingNumber value={todayFocus} format={(v) => formatMinutes(Math.round(v))} />
              </b>
              <span>今日专注</span>
            </div>
            <div>
              <b>
                <RollingNumber value={pomodoro.totalSessions} />
              </b>
              <span>累计番茄</span>
            </div>
            <div>
              <b>
                <RollingNumber value={studyDays} />
              </b>
              <span>学习天数</span>
            </div>
            <div>
              <b>
                <RollingNumber value={posts.length} />
              </b>
              <span>心得</span>
            </div>
          </div>
        </div>

        <div className="shz-space__actions">
          <button type="button" className="shz-btn shz-btn--ghost shz-btn--sm" onClick={openProfile}>
            编辑资料
          </button>
          <button
            type="button"
            className="shz-btn shz-btn--ghost shz-btn--sm"
            onClick={openNewArticle}
          >
            写长文章
          </button>
          <button type="button" className="shz-btn shz-btn--sm" onClick={openNew}>
            写动态
          </button>
        </div>
      </header>

      {/* 标签页：动态 / 作品 / 数据与备份 */}
      <div className="shz-space__tabs" role="tablist" aria-label="个人主页分区">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'feed'}
          className={`shz-space__tab${tab === 'feed' ? ' is-active' : ''}`}
          onClick={() => setTab('feed')}
        >
          动态<span className="shz-space__count">{feedPosts.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'works'}
          className={`shz-space__tab${tab === 'works' ? ' is-active' : ''}`}
          onClick={() => setTab('works')}
        >
          作品<span className="shz-space__count">{realWorks}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'collections'}
          className={`shz-space__tab${tab === 'collections' ? ' is-active' : ''}`}
          onClick={() => setTab('collections')}
        >
          收藏<span className="shz-space__count">{collections.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'data'}
          className={`shz-space__tab${tab === 'data' ? ' is-active' : ''}`}
          onClick={() => setTab('data')}
        >
          数据与备份
        </button>
      </div>

      <div className="shz-space__layout">
        <div className="shz-space__main">
          {tab === 'feed' && (
            <section aria-label="全部动态">
              <div className="shz-section-head" style={{ margin: '2px 0 12px' }}>
                <h2 className="shz-section-head__title" style={{ fontSize: 18 }}>
                  {activeTag ? `标签 #${activeTag}` : '全部动态'}
                </h2>
                <div className="shz-space__feedmeta">
                  <span className="shz-note">{feedPosts.length} 条</span>
                  {activeTag && (
                    <button type="button" className="shz-linkbtn" onClick={clearTagFilter}>
                      清除筛选
                    </button>
                  )}
                </div>
              </div>

              <div className="shz-searchbar">
                <input
                  className="shz-searchbar__input"
                  type="search"
                  value={feedQuery}
                  onChange={(event) => setFeedQuery(event.target.value)}
                  placeholder="搜索动态"
                  aria-label="模糊搜索动态"
                />
                {feedQuery && (
                  <button
                    type="button"
                    className="shz-searchbar__clear"
                    onClick={() => setFeedQuery('')}
                  >
                    清除
                  </button>
                )}
              </div>

              {sorted.length === 0 ? (
                <div className="shz-empty">
                  还没有动态
                  <div
                    style={{
                      marginTop: 12,
                      display: 'flex',
                      gap: 10,
                      justifyContent: 'center',
                      flexWrap: 'wrap',
                    }}
                  >
                    <button type="button" className="shz-btn shz-btn--sm" onClick={openNew}>
                      写第一条动态
                    </button>
                    <button
                      type="button"
                      className="shz-btn shz-btn--ghost shz-btn--sm"
                      onClick={openNewArticle}
                    >
                      写第一篇长文章
                    </button>
                  </div>
                </div>
              ) : feedPosts.length === 0 ? (
                <div className="shz-empty">
                  <div>
                    {feedQuery.trim() ? '没有找到匹配的动态。' : `没有带 #${activeTag} 的动态。`}
                  </div>
                  <div
                    style={{
                      marginTop: 12,
                      display: 'flex',
                      gap: 10,
                      justifyContent: 'center',
                      flexWrap: 'wrap',
                    }}
                  >
                    {feedQuery.trim() && (
                      <button
                        type="button"
                        className="shz-btn shz-btn--ghost shz-btn--sm"
                        onClick={() => setFeedQuery('')}
                      >
                        清除搜索
                      </button>
                    )}
                    {activeTag && (
                      <button
                        type="button"
                        className="shz-btn shz-btn--ghost shz-btn--sm"
                        onClick={clearTagFilter}
                      >
                        清除标签筛选
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="shz-feed">
                  {feedPosts.map((post) => {
                    const isNote = post.kind === 'note';
                    const kindLabel = isNote ? '随手记' : '长文章';
                    const expanded = !!expandedNotes[post.id];
                    const overflowing = !!overflowingNotes[post.id];
                    const showTitle = !isNote || post.title !== '随手记';
                    const plainText = markdownToPlain(post.content);
                    const articleExcerpt = plainText.startsWith(post.title)
                      ? plainText.slice(post.title.length).trim()
                      : plainText;

                    return (
                      <article key={post.id} className={`shz-dyn shz-dyn--${post.kind}`}>
                        <div className="shz-dyn__head">
                          <div className="shz-dyn__avatar">
                            {isAuthenticated && profile.avatar ? (
                              <img src={profile.avatar} alt="" />
                            ) : (
                              <UserAvatarIcon className="shz-user-icon" />
                            )}
                          </div>
                          <div className="shz-dyn__who">
                            <b>{displayName}</b>
                            <span>{formatDateTime(post.updatedAt)}</span>
                          </div>
                          <span className="shz-dyn__kind">{kindLabel}</span>
                        </div>

                        {showTitle && <h3 className="shz-dyn__title">{post.title}</h3>}

                        {isNote ? (
                          <div
                            className={`shz-dyn__note${overflowing ? ' is-overflowing' : ''}${
                              expanded ? '' : ' is-collapsed'
                            }`}
                            onClick={overflowing ? () => toggleNote(post.id) : undefined}
                            title={overflowing ? (expanded ? '点击收起' : '点击展开') : undefined}
                          >
                            <div
                              className="shz-dyn__note-body"
                              ref={(element) => {
                                noteBodyRefs.current[post.id] = element;
                              }}
                            >
                              <Markdown source={post.content} />
                            </div>
                          </div>
                        ) : (
                          <p className="shz-dyn__text">{excerptOf(articleExcerpt)}</p>
                        )}

                        {post.image && (
                          <img
                            className="shz-dyn__image"
                            src={post.image}
                            alt={post.title}
                            loading="lazy"
                          />
                        )}

                        <div className="shz-dyn__foot">
                          <div className="shz-dyn__tags">
                            {post.tags.map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                className={`shz-tag shz-tag--btn${
                                  activeTag === tag ? ' is-active' : ''
                                }`}
                                onClick={() => applyTag(tag)}
                              >
                                #{tag}
                                <span className="shz-tag__count">{tagCounts.get(tag) ?? 0}</span>
                              </button>
                            ))}
                          </div>

                          <div className="shz-dyn__actions">
                            {isNote && overflowing && (
                              <button
                                type="button"
                                className="shz-dyn__act"
                                aria-expanded={expanded}
                                onClick={() => toggleNote(post.id)}
                              >
                                {expanded ? '收起' : '展开'}
                              </button>
                            )}
                            <Link to={`/blog/${post.id}`} className="shz-dyn__more">
                              阅读全文 →
                            </Link>
                            <button
                              type="button"
                              className="shz-dyn__act"
                              onClick={() => openEdit(post)}
                            >
                              编辑
                            </button>
                            <button
                              type="button"
                              className="shz-dyn__act shz-dyn__act--danger"
                              onClick={() => handleDelete(post)}
                            >
                              删除
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {tab === 'works' && (
            <section aria-label="作品">
              <div className="shz-section-head" style={{ margin: '2px 0 12px' }}>
                <h2 className="shz-section-head__title" style={{ fontSize: 18 }}>
                  作品
                </h2>
                <div className="shz-works-tools">
                  <button
                    type="button"
                    className={`shz-heartfilter${onlyHearted ? ' is-active' : ''}`}
                    aria-pressed={onlyHearted}
                    onClick={() => setOnlyHearted((value) => !value)}
                  >
                    {onlyHearted ? '♥' : '♡'} 只看红心 {heartedWorks}
                  </button>
                  <Link to="/calendar" className="shz-section-head__more">
                    去学习日历上传 →
                  </Link>
                </div>
              </div>
              {galleryItems.length === 0 ? (
                <div className="shz-empty">
                  {onlyHearted
                    ? '还没有点亮红心的作品。'
                    : '还没有作品。去学习日历上传一张作品图，就会出现在这里。'}
                  <div style={{ marginTop: 12 }}>
                    {onlyHearted ? (
                      <button
                        type="button"
                        className="shz-btn shz-btn--ghost shz-btn--sm"
                        onClick={() => setOnlyHearted(false)}
                      >
                        查看全部作品
                      </button>
                    ) : (
                      <Link to="/calendar" className="shz-btn shz-btn--sm">
                        去学习日历上传
                      </Link>
                    )}
                  </div>
                </div>
              ) : (
                <Gallery items={galleryItems} onToggleHeart={toggleWorkHeart} />
              )}
            </section>
          )}

          {tab === 'collections' && (
            <section aria-label="收藏夹">
              <div className="shz-section-head" style={{ margin: '2px 0 12px' }}>
                <h2 className="shz-section-head__title" style={{ fontSize: 18 }}>
                  收藏
                </h2>
                <span className="shz-note">
                  {collections.length} 个收藏夹 · 共{' '}
                  {collections.reduce(
                    (sum, collection) =>
                      sum + collection.postIds.filter((id) => postIdSet.has(id)).length,
                    0,
                  )}{' '}
                  篇
                </span>
              </div>

              {collections.length === 0 ? (
                <div className="shz-empty">
                  还没有收藏夹。新建一个收藏夹，把想反复看的文章放进去。
                  <form
                    className="shz-coll__create"
                    onSubmit={handleCreateCollection}
                    style={{ marginTop: 14 }}
                  >
                    <input
                      className="shz-field"
                      type="text"
                      value={newCollectionName}
                      onChange={(event) => setNewCollectionName(event.target.value)}
                      placeholder="收藏夹名称"
                      aria-label="新收藏夹名称"
                    />
                    <button type="submit" className="shz-btn shz-btn--sm">
                      新建收藏夹
                    </button>
                  </form>
                  {collectionError && (
                    <div className="shz-note shz-note--warn" style={{ marginTop: 8 }}>
                      {collectionError}
                    </div>
                  )}
                </div>
              ) : (
                <div className="shz-coll">
                  <aside className="shz-coll__side">
                    <div className="shz-eyebrow">COLLECTIONS / 收藏夹</div>
                    <form className="shz-coll__create" onSubmit={handleCreateCollection}>
                      <input
                        className="shz-field"
                        type="text"
                        value={newCollectionName}
                        onChange={(event) => setNewCollectionName(event.target.value)}
                        placeholder="新建收藏夹…"
                        aria-label="新收藏夹名称"
                      />
                      <button type="submit" className="shz-btn shz-btn--sm">
                        新建
                      </button>
                    </form>
                    {collectionError && (
                      <div className="shz-note shz-note--warn" style={{ marginTop: 6 }}>
                        {collectionError}
                      </div>
                    )}
                    <div className="shz-coll__folders">
                      {collections.map((collection) => (
                        <button
                          key={collection.id}
                          type="button"
                          className={`shz-coll__folder${
                            selectedCollection?.id === collection.id ? ' is-active' : ''
                          }`}
                          onClick={() => {
                            setActiveCollectionId(collection.id);
                            setRenamingCollectionId(null);
                          }}
                        >
                          <span>{collection.name}</span>
                          <span className="shz-coll__folder-count">
                            {collection.postIds.filter((id) => postIdSet.has(id)).length}
                          </span>
                        </button>
                      ))}
                    </div>
                  </aside>

                  {selectedCollection && (
                    <div className="shz-coll__main">
                      <div className="shz-coll__head">
                        {renamingCollectionId === selectedCollection.id ? (
                          <form
                            className="shz-coll__rename"
                            onSubmit={(event) =>
                              handleRenameCollection(event, selectedCollection.id)
                            }
                          >
                            <input
                              className="shz-field"
                              type="text"
                              value={renameValue}
                              onChange={(event) => setRenameValue(event.target.value)}
                              aria-label="收藏夹名称"
                              autoFocus
                            />
                            <button type="submit" className="shz-btn shz-btn--sm">
                              保存
                            </button>
                            <button
                              type="button"
                              className="shz-btn shz-btn--ghost shz-btn--sm"
                              onClick={() => setRenamingCollectionId(null)}
                            >
                              取消
                            </button>
                          </form>
                        ) : (
                          <>
                            <div>
                              <div className="shz-eyebrow">COLLECTION / 收藏夹</div>
                              <h3 className="shz-coll__name">{selectedCollection.name}</h3>
                            </div>
                            <div className="shz-coll__actions">
                              <button
                                type="button"
                                className="shz-btn shz-btn--sm"
                                onClick={() => openPicker(selectedCollection)}
                              >
                                添加文章
                              </button>
                              <button
                                type="button"
                                className="shz-btn shz-btn--ghost shz-btn--sm"
                                onClick={() => {
                                  setRenamingCollectionId(selectedCollection.id);
                                  setRenameValue(selectedCollection.name);
                                }}
                              >
                                重命名
                              </button>
                              <button
                                type="button"
                                className="shz-btn shz-btn--ghost shz-btn--sm"
                                onClick={() => handleDeleteCollection(selectedCollection)}
                              >
                                删除
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      {collectionPosts.length === 0 ? (
                        <div className="shz-empty">
                          这个收藏夹还是空的。点「添加文章」挑几篇文章放进来吧。
                        </div>
                      ) : (
                        <div className="shz-coll__posts">
                          {collectionPosts.map((post) => (
                            <article key={post.id} className="shz-collpost">
                              <div className="shz-collpost__head">
                                <span className="shz-dyn__kind">
                                  {post.kind === 'note' ? '随手记' : '长文章'}
                                </span>
                                <span className="shz-collpost__date">
                                  {formatDateTime(post.updatedAt)}
                                </span>
                              </div>
                              <h4 className="shz-collpost__title">{post.title}</h4>
                              <p className="shz-collpost__text">
                                {excerptOf(markdownToPlain(post.content), 90)}
                              </p>
                              <div className="shz-collpost__foot">
                                <div className="shz-dyn__tags">
                                  {post.tags.map((tag) => (
                                    <span key={tag} className="shz-tag">
                                      #{tag}
                                    </span>
                                  ))}
                                </div>
                                <div className="shz-dyn__actions">
                                  <Link to={`/blog/${post.id}`} className="shz-dyn__more">
                                    阅读全文 →
                                  </Link>
                                  <button
                                    type="button"
                                    className="shz-dyn__act"
                                    onClick={() =>
                                      handleRemoveFromCollection(selectedCollection.id, post.id)
                                    }
                                  >
                                    移出收藏
                                  </button>
                                </div>
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {tab === 'data' && (
            <section className="shz-card shz-backup shz-space__data">
              <div className="shz-section-head" style={{ margin: '0 0 10px' }}>
                <h2 className="shz-section-head__title" style={{ fontSize: 18 }}>
                  数据与备份
                </h2>
                <span className="shz-note">本地已用约 {formatBytes(usage.bytes)}</span>
              </div>
              <p className="shz-note" style={{ margin: '0 0 14px' }}>
                当前账号的资料、学习日历、心得和番茄统计只保存在这台设备的浏览器里，不同账号之间互相隔离。
                清除浏览器数据或换设备后可能丢失，建议定期导出当前账号的备份；换设备时用导入恢复即可。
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
                  className="shz-btn shz-btn--ghost shz-btn--sm"
                  onClick={handleLoadDemo}
                >
                  载入示例文章
                </button>
                <MomentsHoldButton
                  onConfirm={handleClearAll}
                  ariaLabel="按住确认清空当前账号数据"
                  hint="请按住约 1 秒确认"
                >
                  按住清空当前账号数据
                </MomentsHoldButton>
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
          )}
        </div>

        {/* 右侧资料栏：资料 / 标签 / 最新动态时间轴 */}
        <aside className="shz-space__aside">
          <section className="shz-card shz-space__about">
            <div className="shz-eyebrow">PROFILE / 资料</div>
            {bio && <p className="shz-space__about-bio">{bio}</p>}
            <div className="shz-space__meta">
              <span className="shz-chip">{posts.length} 篇心得</span>
              <span className="shz-chip">{realWorks} 件作品</span>
            </div>
            <button
              type="button"
              className="shz-btn shz-btn--ghost shz-btn--sm"
              onClick={openProfile}
            >
              编辑资料
            </button>
          </section>

          <section className="shz-card shz-space__tags-card">
            <div className="shz-eyebrow">TAGS / 标签</div>
            {tagList.length > 0 && (
              <div className="shz-searchbar shz-searchbar--sm">
                <input
                  className="shz-searchbar__input"
                  type="search"
                  value={tagQuery}
                  onChange={(event) => setTagQuery(event.target.value)}
                  placeholder="搜索标签"
                  aria-label="模糊搜索标签"
                />
                {tagQuery && (
                  <button
                    type="button"
                    className="shz-searchbar__clear"
                    onClick={() => setTagQuery('')}
                    aria-label="清除标签搜索"
                  >
                    ×
                  </button>
                )}
              </div>
            )}
            {tagList.length === 0 ? (
              <p className="shz-note" style={{ margin: '8px 0 0' }}>
                暂无标签
              </p>
            ) : visibleTagList.length === 0 ? (
              <p className="shz-note" style={{ margin: '10px 0 0' }}>
                没有匹配的标签。
              </p>
            ) : (
              <div className="shz-space__tags">
                {visibleTagList.map(([tag, count]) => (
                  <button
                    key={tag}
                    type="button"
                    className={`shz-tag shz-tag--btn${activeTag === tag ? ' is-active' : ''}`}
                    onClick={() => applyTag(tag)}
                  >
                    #{tag}
                    <span className="shz-tag__count">{count}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="shz-card shz-space__timeline">
            <div className="shz-eyebrow">LATEST / 最新动态</div>
            {activities.length === 0 ? (
              <p className="shz-note" style={{ margin: '8px 0 0' }}>
                最近还没有操作记录。
              </p>
            ) : (
              <ol className="shz-timeline">
                {activities.map((item) => (
                  <li key={item.id} className="shz-timeline__item">
                    <span className="shz-timeline__date">{formatMonthDay(item.ts)}</span>
                    <div className="shz-timeline__body">
                      {item.to ? (
                        <Link to={item.to} className="shz-timeline__text">
                          {item.text}
                        </Link>
                      ) : (
                        <span className="shz-timeline__text">{item.text}</span>
                      )}
                      {item.detail && (
                        <span className="shz-timeline__detail">{item.detail}</span>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </div>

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
                  <UserAvatarIcon className="shz-user-icon" />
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

            <div>
              <span className="shz-label">主页封面</span>
              <div className="shz-space__cover-edit">
                <div
                  className="shz-space__cover-preview"
                  style={
                    draftBanner ? { backgroundImage: `url(${draftBanner})` } : undefined
                  }
                >
                  {!draftBanner && <span>默认封面</span>}
                </div>
                <div className="shz-space__cover-actions">
                  <input
                    ref={bannerRef}
                    type="file"
                    accept="image/*"
                    onChange={handleBannerPick}
                    style={{ display: 'none' }}
                  />
                  <button
                    type="button"
                    className="shz-btn shz-btn--ghost shz-btn--sm"
                    onClick={() => bannerRef.current?.click()}
                    disabled={bannerBusy}
                  >
                    {bannerBusy ? '处理中…' : draftBanner ? '换一张封面' : '上传封面'}
                  </button>
                  {draftBanner && (
                    <button
                      type="button"
                      className="shz-note"
                      style={{ border: 0, background: 'none', cursor: 'pointer', padding: 0 }}
                      onClick={() => setDraftBanner(null)}
                    >
                      移除
                    </button>
                  )}
                  <p className="shz-note" style={{ margin: 0 }}>
                    建议横图；上传后会自动压缩。
                  </p>
                </div>
              </div>
            </div>

            <label>
              <span className="shz-label">昵称</span>
              <input
                className="shz-field"
                type="text"
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                placeholder="显示名称"
              />
            </label>

            <label>
              <span className="shz-label">一句话介绍</span>
              <textarea
                className="shz-field"
                rows={3}
                value={draftBio}
                onChange={(event) => setDraftBio(event.target.value)}
                placeholder="一句话介绍自己"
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

      {/* —— 添加到收藏夹：文章选择 —— */}
      {pickCollection && (
        <Modal onClose={() => setPickCollectionId(null)}>
          <div className="shz-modal__head">
            <div>
              <div className="shz-eyebrow">ADD TO COLLECTION / 添加文章</div>
              <div className="shz-modal__title" style={{ marginTop: 4 }}>
                添加到「{pickCollection.name}」
              </div>
            </div>
            <button
              type="button"
              className="shz-modal__close"
              onClick={() => setPickCollectionId(null)}
              aria-label="关闭"
            >
              ×
            </button>
          </div>

          <div className="shz-searchbar shz-picksearch">
            <input
              className="shz-searchbar__input"
              type="search"
              value={pickQuery}
              onChange={(event) => setPickQuery(event.target.value)}
              placeholder="搜索文章"
              aria-label="搜索要收藏的文章"
            />
            {pickQuery && (
              <button
                type="button"
                className="shz-searchbar__clear"
                onClick={() => setPickQuery('')}
              >
                清除
              </button>
            )}
          </div>

          {pickPosts.length === 0 ? (
            <div className="shz-empty">没有找到匹配的文章。</div>
          ) : (
            <div className="shz-picklist">
              {pickPosts.map((post) => {
                const checked = pickIds.includes(post.id);
                return (
                  <label
                    key={post.id}
                    className={`shz-pickrow${checked ? ' is-checked' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePickId(post.id)}
                    />
                    <span className="shz-pickrow__main">
                      <b>{post.title}</b>
                      <i>
                        {post.kind === 'note' ? '随手记' : '长文章'} ·{' '}
                        {formatDateTime(post.updatedAt)}
                      </i>
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          <div className="shz-pickactions">
            <button type="button" className="shz-btn shz-btn--sm" onClick={handleSavePick}>
              保存（{pickIds.length} 篇）
            </button>
            <button
              type="button"
              className="shz-btn shz-btn--ghost shz-btn--sm"
              onClick={() => setPickCollectionId(null)}
            >
              取消
            </button>
          </div>
        </Modal>
      )}

      {/* —— 头像 / 封面裁剪 —— */}
      {crop && cropGeo && (
        <div
          className="shz-crop"
          role="dialog"
          aria-modal="true"
          aria-label={crop.kind === 'avatar' ? '裁剪头像' : '裁剪主页封面'}
        >
          <div className="shz-modal__mask" onClick={cancelCrop} />
          <div className="shz-crop__panel">
            <div className="shz-modal__head">
              <div>
                <div className="shz-eyebrow">CROP / 裁剪</div>
                <div className="shz-modal__title" style={{ marginTop: 4 }}>
                  {crop.kind === 'avatar' ? '裁剪头像' : '裁剪主页封面'}
                </div>
              </div>
              <button
                type="button"
                className="shz-modal__close"
                onClick={cancelCrop}
                aria-label="关闭"
              >
                ×
              </button>
            </div>

            <div
              ref={cropStageRef}
              className={`shz-crop__stage${crop.kind === 'avatar' ? ' shz-crop__stage--square' : ''}`}
              style={{
                aspectRatio: crop.kind === 'avatar' ? '1 / 1' : '520 / 160',
                backgroundImage: `url(${crop.url})`,
                backgroundSize: `${cropGeo.dw}px ${cropGeo.dh}px`,
                backgroundPosition: `${cropGeo.tx}px ${cropGeo.ty}px`,
                backgroundRepeat: 'no-repeat',
              }}
              onPointerDown={onCropPointerDown}
              onPointerMove={onCropPointerMove}
              onPointerUp={onCropPointerUp}
              onPointerCancel={onCropPointerUp}
            >
              <span className="shz-crop__grid" aria-hidden="true" />
            </div>

            <div className="shz-crop__controls">
              <label className="shz-crop__zoom">
                <span className="shz-label">缩放</span>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.01}
                  value={crop.zoom}
                  onChange={(event) => updateCropZoom(Number(event.target.value))}
                />
              </label>
              <div className="shz-crop__actions">
                <button type="button" className="shz-btn shz-btn--sm" onClick={confirmCrop}>
                  使用这张图片
                </button>
                <button
                  type="button"
                  className="shz-btn shz-btn--ghost shz-btn--sm"
                  onClick={cancelCrop}
                >
                  取消
                </button>
              </div>
            </div>
            <p className="shz-note" style={{ margin: '12px 0 0' }}>
              拖动图片调整位置，滑动缩放；头像为 1:1 方形，封面为 3.2:1 横图。
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
