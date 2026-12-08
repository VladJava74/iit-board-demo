export type Kind = 'Борды' | 'Вопросы' | 'Статьи' | 'Материалы' | 'Проекты';

export type UserRole = 'student' | 'moderator' | 'admin';

export type SortMode = 'new' | 'top' | 'unanswered';

export interface User {
  id: string;
  name: string;
  group: string;
  verified: boolean;
  role: UserRole;
  rep: number;
}

export interface Attachment {
  id: string;
  name: string;
  url: string;
  mime: string;
  size: number;
  isImage: boolean;
}

export interface Reply {
  id: number;
  author: string;
  body: string;
  anonymous?: boolean;
  anonTag?: string;
  anonHue?: number;
  accepted?: boolean;
  attachments?: Attachment[];
  isThreadAuthor?: boolean;
  canDelete?: boolean;
}

export interface Post {
  id: number;
  kind: Kind;
  board: string;
  title: string;
  body: string;
  author: string;
  anonymous: boolean;
  anonTag?: string;
  anonHue?: number;
  votes: number;
  replies: Reply[];
  attachments?: Attachment[];
  hidden?: boolean;
  isAuthor?: boolean;
  canEdit?: boolean;
}

export interface ReportItem {
  id: number;
  post: number;
  reason: string;
  done: boolean;
}

export interface NotificationItem {
  id: number;
  userId: string;
  text: string;
  postId?: number;
  read: boolean;
  createdAt: string;
}

export interface WikiLesson {
  id: string;
  title: string;
  summary: string;
  body: string;
  attachments?: Attachment[];
  authorId: string;
  updatedAt: string;
}

export interface WikiSection {
  id: string;
  title: string;
  description: string;
  lessons: WikiLesson[];
}

export interface WikiBlock {
  id: string;
  title: string;
  description: string;
  sections: WikiSection[];
}

export interface ServerPayload {
  currentUser: User | null;
  boards: string[];
  users: User[];
  posts: Post[];
  userVotes: Record<number, number>;
  reports: ReportItem[];
  notifications: NotificationItem[];
  wiki: WikiBlock[];
}

export interface AppState {
  currentUser: User | null;
  boards: string[];
  users: User[];
  posts: Post[];
  userVotes: Record<number, number>;
  notifications: NotificationItem[];
  reports: ReportItem[];
  wiki: WikiBlock[];
  theme: 'light' | 'dark';
  loaded: boolean;
}