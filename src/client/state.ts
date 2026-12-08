import type { AppState, Kind, Post, ServerPayload, SortMode, User } from './types.js';

export const KINDS: Kind[] = ['Борды', 'Вопросы', 'Статьи', 'Материалы', 'Проекты'];

const PREFS_KEY = 'iit-board-prefs-v3';

interface LocalPrefs {
  theme: 'light' | 'dark';
}

function loadPrefs(): LocalPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      return JSON.parse(raw) as LocalPrefs;
    }
  } catch {
    // Игнорируем некорректный JSON в localStorage
  }
  return { theme: 'light' };
}

const prefs = loadPrefs();

export const state: AppState = {
  currentUser: null,
  boards: [],
  users: [],
  posts: [],
  userVotes: {},
  notifications: [],
  reports: [],
  wiki: [],
  theme: prefs.theme,
  loaded: false,
};

export function savePrefs(): void {
  const toSave: LocalPrefs = {
    theme: state.theme,
  };
  localStorage.setItem(PREFS_KEY, JSON.stringify(toSave));
}

export function applyServerPayload(payload: ServerPayload): void {
  state.currentUser = payload.currentUser;
  state.boards = payload.boards;
  state.users = payload.users;
  state.posts = payload.posts;
  state.userVotes = payload.userVotes;
  state.reports = payload.reports;
  state.notifications = payload.notifications || [];
  state.wiki = payload.wiki || [];
  state.loaded = true;
}

export function getCurrentUser(): User | undefined {
  return state.currentUser || undefined;
}

export function getUnreadCount(): number {
  return state.notifications.filter((n) => !n.read).length;
}

export function getUserById(id: string): User | undefined {
  return state.users.find((u) => u.id === id);
}

export function getDisplayName(id: string): string {
  if (id === 'anonymous') return 'Аноним';
  return getUserById(id)?.name || 'Гость';
}

export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => {
    const map: Record<string, string> = {
      '&': '&',
      '<': '<',
      '>': '>',
      '"': '"',
      "'": '&#39;',
    };
    return map[ch] || ch;
  });
}

export function getVisiblePosts(): Post[] {
  return state.posts.filter((p) => !p.hidden);
}

export function sortAndFilterPosts(posts: Post[], sortMode: SortMode): Post[] {
  const list =
    sortMode === 'unanswered' ? posts.filter((p) => p.replies.length === 0) : posts.slice();

  return list.sort((a, b) => {
    if (sortMode === 'top') return b.votes - a.votes || b.id - a.id;
    return b.id - a.id;
  });
}