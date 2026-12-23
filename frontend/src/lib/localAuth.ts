// ============================================================
// 识舟 · 本地账号
// 登录/注册不依赖 Django，账号、会话与密码哈希均保存在当前浏览器。
// 数据按账号隔离：
//   - NyyYy（种子账号）沿用旧的 shizhou: 前缀，接管现有本地内容；
//   - 其他账号使用 shizhou:acct:<id>: 前缀；
//   - 未登录使用 shizhou:guest: 前缀（空数据）。
// ============================================================

const AUTH_ACCOUNTS_KEY = 'shizhou.auth.accounts';
const AUTH_SESSION_KEY = 'shizhou.auth.session';

const DATA_ROOT = 'shizhou:';
const GUEST_DATA_PREFIX = 'shizhou:guest:';
const ACCOUNT_DATA_PREFIX = 'shizhou:acct:';

export const SEED_ACCOUNT_ID = 'seed-nyyyy';
export const SEED_USERNAME = 'NyyYy';

// PBKDF2-HMAC-SHA256，120,000 次；盐值与哈希在构建时生成，不保存明文密码。
const SEED_PASSWORD_SALT = 'BBbyMtC4HEL7/XykzLpRWg==';
const SEED_PASSWORD_HASH = 'LIL2iouPZBGRDaWPlED7qQe4uZtLkjGwacJQ4zPiVxs=';
const PBKDF2_ITERATIONS = 120000;

export interface LocalAccount {
  id: string;
  username: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: number;
}

export type LocalAuthResult =
  | { ok: true; username: string }
  | { ok: false; error: string };

interface LocalSession {
  accountId: string;
}

function readAccounts(): LocalAccount[] | null {
  try {
    const raw = localStorage.getItem(AUTH_ACCOUNTS_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const accounts = parsed.filter((item): item is LocalAccount => {
      if (typeof item !== 'object' || item === null) return false;
      const record = item as Record<string, unknown>;
      return (
        typeof record.id === 'string' &&
        typeof record.username === 'string' &&
        typeof record.passwordSalt === 'string' &&
        typeof record.passwordHash === 'string'
      );
    });
    return accounts.map((account) => ({
      ...account,
      createdAt: typeof account.createdAt === 'number' ? account.createdAt : 0,
    }));
  } catch {
    return null;
  }
}

function writeAccounts(accounts: LocalAccount[]): boolean {
  try {
    localStorage.setItem(AUTH_ACCOUNTS_KEY, JSON.stringify(accounts));
    return true;
  } catch {
    return false;
  }
}

function readSessionAccountId(): string | null {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const id = (parsed as Partial<LocalSession>).accountId;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}

function writeSession(accountId: string): boolean {
  try {
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify({ accountId }));
    return true;
  } catch {
    return false;
  }
}

function clearSession(): void {
  try {
    localStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // 忽略存储异常
  }
}

function findActiveAccount(): LocalAccount | null {
  const accountId = readSessionAccountId();
  if (!accountId) return null;
  return (readAccounts() ?? []).find((account) => account.id === accountId) ?? null;
}

function ensureSeedAccount(): void {
  const accounts = readAccounts();
  if (accounts && accounts.length > 0) return;

  const seed: LocalAccount = {
    id: SEED_ACCOUNT_ID,
    username: SEED_USERNAME,
    passwordSalt: SEED_PASSWORD_SALT,
    passwordHash: SEED_PASSWORD_HASH,
    createdAt: Date.now(),
  };
  if (writeAccounts([seed])) {
    writeSession(seed.id);
  }
}

ensureSeedAccount();

let activeAccountId: string | null = (() => {
  const accountId = readSessionAccountId();
  if (!accountId) return null;
  const exists = (readAccounts() ?? []).some((account) => account.id === accountId);
  if (!exists) {
    clearSession();
    return null;
  }
  return accountId;
})();

/** 当前账号使用的 localStorage 数据前缀 */
export function getActiveDataPrefix(): string {
  if (!activeAccountId) return GUEST_DATA_PREFIX;
  if (activeAccountId === SEED_ACCOUNT_ID) return DATA_ROOT;
  return `${ACCOUNT_DATA_PREFIX}${activeAccountId}:`;
}

/** 某个 key 是否属于当前账号的数据？用于占用统计与清空数据 */
export function isActiveDataKey(key: string): boolean {
  if (!activeAccountId) return key.startsWith(GUEST_DATA_PREFIX);
  if (activeAccountId === SEED_ACCOUNT_ID) {
    return (
      key.startsWith(DATA_ROOT) &&
      !key.startsWith(ACCOUNT_DATA_PREFIX) &&
      !key.startsWith(GUEST_DATA_PREFIX)
    );
  }
  return key.startsWith(`${ACCOUNT_DATA_PREFIX}${activeAccountId}:`);
}

export function isSeedAccountActive(): boolean {
  return activeAccountId === SEED_ACCOUNT_ID;
}

export function getLocalAuthSnapshot(): { isAuthenticated: boolean; username: string | null } {
  const account = findActiveAccount();
  return { isAuthenticated: !!account, username: account?.username ?? null };
}

const encoder = new TextEncoder();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('当前环境不支持本地密码加密，请通过 localhost 或 HTTPS 访问');
  }
  const key = await subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: base64ToBytes(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    key,
    256,
  );
  return bytesToBase64(new Uint8Array(bits));
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export async function loginLocal(
  rawUsername: string,
  password: string,
): Promise<LocalAuthResult> {
  const username = rawUsername.trim();
  if (!username || !password) {
    return { ok: false, error: '请输入用户名和密码' };
  }

  const normalized = username.toLowerCase();
  const accounts = readAccounts() ?? [];
  const account = accounts.find((item) => item.username.toLowerCase() === normalized);
  if (!account) {
    return { ok: false, error: '用户名或密码不正确' };
  }

  try {
    const hash = await hashPassword(password, account.passwordSalt);
    if (hash !== account.passwordHash) {
      return { ok: false, error: '用户名或密码不正确' };
    }
    if (!writeSession(account.id)) {
      return { ok: false, error: '登录状态保存失败，请检查浏览器存储空间' };
    }
    activeAccountId = account.id;
    return { ok: true, username: account.username };
  } catch (error) {
    return { ok: false, error: errorMessage(error, '登录失败，请稍后重试') };
  }
}

export async function registerLocal(
  rawUsername: string,
  password: string,
  passwordConfirm: string,
): Promise<LocalAuthResult> {
  const username = rawUsername.trim();
  if (!username) {
    return { ok: false, error: '请输入用户名' };
  }
  if (!password) {
    return { ok: false, error: '请输入密码' };
  }
  if (Array.from(password).length <= 8) {
    return { ok: false, error: '密码必须大于 8 位' };
  }
  if (password !== passwordConfirm) {
    return { ok: false, error: '两次输入的密码不一致' };
  }

  const accounts = readAccounts() ?? [];
  if (accounts.some((item) => item.username.toLowerCase() === username.toLowerCase())) {
    return { ok: false, error: '用户名已存在' };
  }

  try {
    const saltBytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const passwordSalt = bytesToBase64(saltBytes);
    const passwordHash = await hashPassword(password, passwordSalt);
    const account: LocalAccount = {
      id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      username,
      passwordSalt,
      passwordHash,
      createdAt: Date.now(),
    };
    if (!writeAccounts([...accounts, account])) {
      return { ok: false, error: '账号保存失败，请检查浏览器存储空间' };
    }
    if (!writeSession(account.id)) {
      writeAccounts(accounts);
      return { ok: false, error: '登录状态保存失败，请检查浏览器存储空间' };
    }
    activeAccountId = account.id;
    return { ok: true, username: account.username };
  } catch (error) {
    return { ok: false, error: errorMessage(error, '注册失败，请稍后重试') };
  }
}

export function logoutLocal(): void {
  clearSession();
  activeAccountId = null;
}
