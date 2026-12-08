import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;

export type Kind = 'Борды' | 'Вопросы' | 'Статьи' | 'Материалы' | 'Проекты';
export type UserRole = 'student' | 'moderator' | 'admin';

export interface User {
  id: string;
  name: string;
  group: string;
  passwordHash: string;
  verified: boolean;
  role: UserRole;
  rep: number;
}

export type PublicUser = Omit<User, 'passwordHash'>;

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
}

export interface PublicReply extends Reply {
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
}

export interface PublicPost extends Omit<Post, 'replies'> {
  replies: PublicReply[];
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

export interface SessionRecord {
  userId: string;
  createdAt: number;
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

export interface Database {
  anonSecret: string;
  boards: string[];
  users: User[];
  sessions: Record<string, SessionRecord>;
  posts: Post[];
  votes: Record<string, number>;
  reports: ReportItem[];
  notifications: NotificationItem[];
  wiki: WikiBlock[];
}

interface CountRow {
  cnt: number;
}
interface MetaRow {
  value: string;
}
interface BoardRow {
  slug: string;
}
interface UserRow {
  id: string;
  name: string;
  group_name: string;
  password_hash: string;
  verified: boolean;
  role: UserRole;
  rep: number;
}
interface SessionRow {
  sid: string;
  user_id: string;
  created_at: string;
}
interface PostRow {
  id: string;
  kind: Kind;
  board: string;
  title: string;
  body: string;
  author: string;
  anonymous: boolean;
  anon_tag: string | null;
  anon_hue: number | null;
  votes: number;
  attachments: Attachment[];
  hidden: boolean;
}
interface ReplyRow {
  id: string;
  post_id: string;
  author: string;
  body: string;
  anonymous: boolean;
  anon_tag: string | null;
  anon_hue: number | null;
  accepted: boolean;
  attachments: Attachment[];
}
interface VoteRow {
  vote_key: string;
  value: number;
}
interface ReportRow {
  id: string;
  post_id: string;
  reason: string;
  done: boolean;
}
interface NotificationRow {
  id: string;
  user_id: string;
  text: string;
  post_id: string | null;
  read: boolean;
  created_at: string;
}
interface WikiBlockRow {
  id: string;
  title: string;
  description: string;
}
interface WikiSectionRow {
  id: string;
  block_id: string;
  title: string;
  description: string;
}
interface WikiLessonRow {
  id: string;
  section_id: string;
  title: string;
  summary: string;
  body: string;
  attachments: Attachment[];
  author_id: string;
  updated_at: string;
}

const DB_PATH = path.resolve('data/db.json');
const DATABASE_URL = process.env.DATABASE_URL || '';

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

export function makeAnonIdentity(
  secret: string,
  postId: number,
  userId: string
): { anonTag: string; anonHue: number } {
  const digest = createHmac('sha256', secret)
    .update(`${postId}:${userId}`)
    .digest('hex');
  const anonTag = `Аноним #${digest.slice(0, 6).toUpperCase()}`;
  const anonHue = parseInt(digest.slice(6, 10), 16) % 360;
  return { anonTag, anonHue };
}

export function toPublicUser(user: User): PublicUser {
  const { passwordHash: _ignored, ...safe } = user;
  return safe;
}

export function pushNotification(
  db: Database,
  userId: string,
  text: string,
  postId?: number
): void {
  if (!userId || !db.users.some((u) => u.id === userId)) return;
  db.notifications.unshift({
    id: Date.now() + Math.floor(Math.random() * 1000),
    userId,
    text,
    postId,
    read: false,
    createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
  });
  let countForUser = 0;
  db.notifications = db.notifications.filter((n) => {
    if (n.userId !== userId) return true;
    countForUser += 1;
    return countForUser <= 50;
  });
}

const DEFAULT_SECRET = randomBytes(24).toString('hex');
const SEED_ANON = makeAnonIdentity(DEFAULT_SECRET, 5, 'alex');

const INITIAL_WIKI: WikiBlock[] = [
  {
    id: 'course-1',
    title: '1 курс',
    description: 'Базовые дисциплины первого года обучения на факультете ИИТ',
    sections: [
      {
        id: 'sec-linalg',
        title: 'Линейная алгебра',
        description: 'Матрицы, определители, системы линейных уравнений и собственные векторы',
        lessons: [
          {
            id: 'les-matrices',
            title: 'Урок 1. Матрицы и основные операции над ними',
            summary: 'Сложение матриц, умножение на число, произведение матриц и транспонирование',
            body: `# Основные понятия

**Матрицей** размера $m \\times n$ называется прямоугольная таблица чисел из $m$ строк и $n$ столбцов.

## Свойства умножения матриц
- В общем случае произведение матриц **не коммутативно**: $A \\cdot B \\neq B \\cdot A$.
- Ассоциативность: $(A \\cdot B) \\cdot C = A \\cdot (B \\cdot C)$.
- Транспонирование произведения: $(A \\cdot B)^T = B^T \\cdot A^T$.

> Совет к коллоквиуму: перед умножением всегда проверяйте, что число столбцов первой матрицы совпадает с числом строк второй.`,
            attachments: [],
            authorId: 'admin',
            updatedAt: '2026-12-08',
          },
          {
            id: 'les-eigen',
            title: 'Урок 2. Собственные значения и собственные векторы',
            summary: 'Характеристический многочлен det(A - λE) = 0 и поиск собственного базиса',
            body: `# Алгоритм нахождения собственных значений

1. Составьте матрицу $A - \\lambda E$, вычитая $\\lambda$ из элементов главной диагонали.
2. Вычислите определитель $\\det(A - \\lambda E) = 0$ и найдите корни $\\lambda_1, \\lambda_2, \\dots, \\lambda_n$.
3. Для каждого $\\lambda_i$ решите однородную СЛАУ $(A - \\lambda_i E)x = 0$, чтобы найти собственные векторы.`,
            attachments: [],
            authorId: 'mod',
            updatedAt: '2026-12-08',
          },
        ],
      },
      {
        id: 'sec-english',
        title: 'Английский язык',
        description: 'Технический английский для IT, грамматика и подготовка к зачёту',
        lessons: [
          {
            id: 'les-eng-tenses',
            title: 'Урок 1. Времена группы Simple и Continuous в технической документации',
            summary: 'Как описывать архитектуру системы и текущие процессы разработки',
            body: `# Present Simple vs Present Continuous

- **Present Simple** используется для описания постоянной архитектуры и работы алгоритма:
  - *The server validates the session cookie on every request.*
- **Present Continuous** описывает процессы, происходящие прямо сейчас или в рамках текущего спринта:
  - *Our team is migrating the database to PostgreSQL.*`,
            attachments: [],
            authorId: 'mod',
            updatedAt: '2026-12-08',
          },
        ],
      },
      {
        id: 'sec-prog',
        title: 'Программирование',
        description: 'Алгоритмы, структуры данных, Git и основы веб-разработки',
        lessons: [
          {
            id: 'les-git-basics',
            title: 'Урок 1. Работа с ветками и Pull Request в Git',
            summary: 'Базовый рабочий процесс команды при разработке лабораторных и проектов',
            body: `# Командный цикл разработки

\`\`\`bash
git checkout -b feature/wiki-lessons
git add .
git commit -m "feat: add wiki lessons"
git push -u origin feature/wiki-lessons
\`\`\`

После отправки ветки откройте **Pull Request** и дождитесь ревью от тимлида.`,
            attachments: [],
            authorId: 'admin',
            updatedAt: '2026-12-08',
          },
        ],
      },
    ],
  },
  {
    id: 'course-2',
    title: '2 курс',
    description: 'Дисциплины второго курса: алгоритмы, базы данных, ООП и сети',
    sections: [],
  },
];

const INITIAL_DB: Database = {
  anonSecret: DEFAULT_SECRET,
  boards: [
    '/b/',
    '/dev/',
    '/math/',
    '/study/',
    '/fresh/',
    '/linux/',
    '/ideas/',
    '/ai/',
    '/sec/',
    '/career/',
    '/memes/',
  ],
  users: [
    {
      id: 'me',
      name: 'CodeStudent',
      group: 'ПрИ-11',
      passwordHash: hashPassword('123456'),
      verified: true,
      role: 'student',
      rep: 80,
    },
    {
      id: 'alex',
      name: 'AlexDev',
      group: 'ПрИ-21',
      passwordHash: hashPassword('123456'),
      verified: true,
      role: 'student',
      rep: 245,
    },
    {
      id: 'mod',
      name: 'BoardMod',
      group: 'ИИТ',
      passwordHash: hashPassword('mod12345'),
      verified: true,
      role: 'moderator',
      rep: 120,
    },
    {
      id: 'admin',
      name: 'AdminIIT',
      group: 'ИИТ',
      passwordHash: hashPassword('admin123'),
      verified: true,
      role: 'admin',
      rep: 500,
    },
  ],
  sessions: {},
  posts: [
    {
      id: 1,
      kind: 'Борды',
      board: '/study/',
      title: 'Подготовка к сессии',
      body: 'Разбираем билеты по матанализу и линейной алгебре. Делитесь вопросами и полезными конспектами.',
      author: 'alex',
      anonymous: false,
      votes: 18,
      replies: [{ id: 11, author: 'me', body: 'Начнём с пределов и производных.' }],
    },
    {
      id: 2,
      kind: 'Проекты',
      board: '/dev/',
      title: 'AI Challenge — поиск команды',
      body: 'Ищем участников в команду факультета для участия в хакатоне и решения треков.',
      author: 'alex',
      anonymous: false,
      votes: 12,
      replies: [],
    },
    {
      id: 3,
      kind: 'Материалы',
      board: '/math/',
      title: 'Конспекты по линейной алгебре',
      body: 'Подборка материалов: матрицы, определители, собственные значения и системы линейных уравнений.',
      author: 'me',
      anonymous: false,
      votes: 9,
      replies: [],
    },
    {
      id: 4,
      kind: 'Вопросы',
      board: '/dev/',
      title: 'Как настроить Docker и PostgreSQL для лаб?',
      body: 'Как удобнее организовать локальную базу данных для лабораторных и командного проекта?',
      author: 'alex',
      anonymous: false,
      votes: 24,
      replies: [
        {
          id: 41,
          author: 'me',
          body: 'Для начала можно использовать Docker Compose с контейнером PostgreSQL и отдельным томом данных.',
          accepted: true,
        },
      ],
    },
    {
      id: 5,
      kind: 'Вопросы',
      board: '/math/',
      title: 'Вопросы к коллоквиуму по алгебре',
      body: 'Как вычислять собственные значения и собственные векторы матрицы?',
      author: 'alex',
      anonymous: true,
      anonTag: SEED_ANON.anonTag,
      anonHue: SEED_ANON.anonHue,
      votes: 6,
      replies: [],
    },
    {
      id: 6,
      kind: 'Статьи',
      board: '/dev/',
      title: 'Git: от первого коммита до pull request',
      body: 'Краткий гайд: создаём репозиторий, работаем в ветках, оформляем коммиты и делаем ревью перед слиянием.',
      author: 'me',
      anonymous: false,
      votes: 15,
      replies: [],
    },
  ],
  votes: {},
  reports: [],
  notifications: [
    {
      id: 101,
      userId: 'me',
      text: 'Ваш ответ отмечен как решение в вопросе «Как настроить Docker и PostgreSQL для лаб?»',
      postId: 4,
      read: false,
      createdAt: '2026-12-08 14:20',
    },
    {
      id: 102,
      userId: 'alex',
      text: 'CodeStudent ответил в теме «Подготовка к сессии»',
      postId: 1,
      read: false,
      createdAt: '2026-12-08 13:45',
    },
  ],
  wiki: INITIAL_WIKI,
};

function normalizeDatabase(raw: Partial<Database>): { db: Database; migrated: boolean } {
  let migrated = false;
  const anonSecret = raw.anonSecret || randomBytes(24).toString('hex');
  if (!raw.anonSecret) migrated = true;

  const users: User[] = Array.isArray(raw.users) ? raw.users : structuredClone(INITIAL_DB.users);
  for (const u of users) {
    if (!u.passwordHash) {
      u.passwordHash = hashPassword(u.role === 'moderator' ? 'mod12345' : '123456');
      migrated = true;
    }
  }
  if (!users.some((u) => u.role === 'admin')) {
    users.push({
      id: 'admin',
      name: 'AdminIIT',
      group: 'ИИТ',
      passwordHash: hashPassword('admin123'),
      verified: true,
      role: 'admin',
      rep: 500,
    });
    migrated = true;
  }

  const posts: Post[] = Array.isArray(raw.posts) ? raw.posts : structuredClone(INITIAL_DB.posts);
  for (const p of posts) {
    if (p.anonymous && (!p.anonTag || p.anonHue === undefined)) {
      const ident = makeAnonIdentity(anonSecret, p.id, p.author);
      p.anonTag = ident.anonTag;
      p.anonHue = ident.anonHue;
      migrated = true;
    }
  }

  const db: Database = {
    anonSecret,
    boards: Array.isArray(raw.boards) ? raw.boards : structuredClone(INITIAL_DB.boards),
    users,
    sessions: raw.sessions || {},
    posts,
    votes: raw.votes || {},
    reports: Array.isArray(raw.reports) ? raw.reports : [],
    notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
    wiki: Array.isArray(raw.wiki) ? raw.wiki : structuredClone(INITIAL_WIKI),
  };

  return { db, migrated };
}

// --- PostgreSQL хранилище ---

const pool = DATABASE_URL ? new Pool({ connectionString: DATABASE_URL }) : null;

const PG_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS boards (
    slug TEXT PRIMARY KEY,
    position INT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    group_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    verified BOOLEAN NOT NULL DEFAULT FALSE,
    role TEXT NOT NULL DEFAULT 'student',
    rep INT NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at BIGINT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS posts (
    id BIGINT PRIMARY KEY,
    kind TEXT NOT NULL,
    board TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    author TEXT NOT NULL,
    anonymous BOOLEAN NOT NULL DEFAULT FALSE,
    anon_tag TEXT,
    anon_hue INT,
    votes INT NOT NULL DEFAULT 0,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    hidden BOOLEAN NOT NULL DEFAULT FALSE
  );

  CREATE TABLE IF NOT EXISTS replies (
    id BIGINT PRIMARY KEY,
    post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    author TEXT NOT NULL,
    body TEXT NOT NULL,
    anonymous BOOLEAN NOT NULL DEFAULT FALSE,
    anon_tag TEXT,
    anon_hue INT,
    accepted BOOLEAN NOT NULL DEFAULT FALSE,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb
  );

  CREATE INDEX IF NOT EXISTS idx_replies_post_id ON replies(post_id);

  CREATE TABLE IF NOT EXISTS votes (
    vote_key TEXT PRIMARY KEY,
    value INT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reports (
    id BIGINT PRIMARY KEY,
    post_id BIGINT NOT NULL,
    reason TEXT NOT NULL,
    done BOOLEAN NOT NULL DEFAULT FALSE
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id BIGINT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    post_id BIGINT,
    read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);

  CREATE TABLE IF NOT EXISTS wiki_blocks (
    id TEXT PRIMARY KEY,
    position INT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS wiki_sections (
    id TEXT PRIMARY KEY,
    block_id TEXT NOT NULL REFERENCES wiki_blocks(id) ON DELETE CASCADE,
    position INT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS wiki_lessons (
    id TEXT PRIMARY KEY,
    section_id TEXT NOT NULL REFERENCES wiki_sections(id) ON DELETE CASCADE,
    position INT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    author_id TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`;

async function writeDatabaseToPostgres(db: Database): Promise<void> {
  if (!pool) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `INSERT INTO app_meta (key, value) VALUES ('anon_secret', $1)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [db.anonSecret]
    );

    // Boards
    await client.query('DELETE FROM boards');
    for (let i = 0; i < db.boards.length; i += 1) {
      await client.query('INSERT INTO boards (slug, position) VALUES ($1, $2)', [
        db.boards[i],
        i,
      ]);
    }

    // Users
    const userIds = db.users.map((u) => u.id);
    if (userIds.length) {
      await client.query('DELETE FROM users WHERE NOT (id = ANY($1::text[]))', [userIds]);
    } else {
      await client.query('DELETE FROM users');
    }
    for (const u of db.users) {
      await client.query(
        `INSERT INTO users (id, name, group_name, password_hash, verified, role, rep)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           group_name = EXCLUDED.group_name,
           password_hash = EXCLUDED.password_hash,
           verified = EXCLUDED.verified,
           role = EXCLUDED.role,
           rep = EXCLUDED.rep`,
        [u.id, u.name, u.group, u.passwordHash, u.verified, u.role, u.rep]
      );
    }

    // Sessions
    await client.query('DELETE FROM sessions');
    for (const [sid, session] of Object.entries(db.sessions)) {
      if (db.users.some((u) => u.id === session.userId)) {
        await client.query(
          'INSERT INTO sessions (sid, user_id, created_at) VALUES ($1, $2, $3)',
          [sid, session.userId, session.createdAt]
        );
      }
    }

    // Posts & Replies
    const postIds = db.posts.map((p) => p.id);
    if (postIds.length) {
      await client.query('DELETE FROM posts WHERE NOT (id = ANY($1::bigint[]))', [postIds]);
    } else {
      await client.query('DELETE FROM posts');
    }

    for (const p of db.posts) {
      await client.query(
        `INSERT INTO posts (id, kind, board, title, body, author, anonymous, anon_tag, anon_hue, votes, attachments, hidden)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)
         ON CONFLICT (id) DO UPDATE SET
           kind = EXCLUDED.kind,
           board = EXCLUDED.board,
           title = EXCLUDED.title,
           body = EXCLUDED.body,
           author = EXCLUDED.author,
           anonymous = EXCLUDED.anonymous,
           anon_tag = EXCLUDED.anon_tag,
           anon_hue = EXCLUDED.anon_hue,
           votes = EXCLUDED.votes,
           attachments = EXCLUDED.attachments,
           hidden = EXCLUDED.hidden`,
        [
          p.id,
          p.kind,
          p.board,
          p.title,
          p.body,
          p.author,
          p.anonymous,
          p.anonTag ?? null,
          p.anonHue ?? null,
          p.votes,
          JSON.stringify(p.attachments || []),
          Boolean(p.hidden),
        ]
      );

      await client.query('DELETE FROM replies WHERE post_id = $1', [p.id]);
      for (const r of p.replies) {
        await client.query(
          `INSERT INTO replies (id, post_id, author, body, anonymous, anon_tag, anon_hue, accepted, attachments)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
          [
            r.id,
            p.id,
            r.author,
            r.body,
            Boolean(r.anonymous),
            r.anonTag ?? null,
            r.anonHue ?? null,
            Boolean(r.accepted),
            JSON.stringify(r.attachments || []),
          ]
        );
      }
    }

    // Votes
    await client.query('DELETE FROM votes');
    for (const [key, val] of Object.entries(db.votes)) {
      await client.query('INSERT INTO votes (vote_key, value) VALUES ($1, $2)', [key, val]);
    }

    // Reports
    await client.query('DELETE FROM reports');
    for (const rep of db.reports) {
      await client.query(
        'INSERT INTO reports (id, post_id, reason, done) VALUES ($1, $2, $3, $4)',
        [rep.id, rep.post, rep.reason, rep.done]
      );
    }

    // Notifications
    await client.query('DELETE FROM notifications');
    for (const n of db.notifications) {
      if (db.users.some((u) => u.id === n.userId)) {
        await client.query(
          `INSERT INTO notifications (id, user_id, text, post_id, read, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [n.id, n.userId, n.text, n.postId ?? null, n.read, n.createdAt]
        );
      }
    }

    // Wiki (Blocks -> Sections -> Lessons)
    await client.query('DELETE FROM wiki_blocks');
    for (let bIdx = 0; bIdx < db.wiki.length; bIdx += 1) {
      const block = db.wiki[bIdx];
      await client.query(
        'INSERT INTO wiki_blocks (id, position, title, description) VALUES ($1, $2, $3, $4)',
        [block.id, bIdx, block.title, block.description]
      );

      for (let sIdx = 0; sIdx < block.sections.length; sIdx += 1) {
        const sec = block.sections[sIdx];
        await client.query(
          `INSERT INTO wiki_sections (id, block_id, position, title, description)
           VALUES ($1, $2, $3, $4, $5)`,
          [sec.id, block.id, sIdx, sec.title, sec.description]
        );

        for (let lIdx = 0; lIdx < sec.lessons.length; lIdx += 1) {
          const les = sec.lessons[lIdx];
          await client.query(
            `INSERT INTO wiki_lessons (id, section_id, position, title, summary, body, attachments, author_id, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)`,
            [
              les.id,
              sec.id,
              lIdx,
              les.title,
              les.summary,
              les.body,
              JSON.stringify(les.attachments || []),
              les.authorId,
              les.updatedAt,
            ]
          );
        }
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function readDatabaseFromPostgres(): Promise<Database> {
  if (!pool) throw new Error('PostgreSQL pool is not configured');

  await pool.query(PG_SCHEMA_SQL);

  const countRes = await pool.query<CountRow>('SELECT COUNT(*)::int AS cnt FROM users');
  if (countRes.rows[0]?.cnt === 0) {
    let seedData: Database = structuredClone(INITIAL_DB);
    try {
      const rawJson = await readFile(DB_PATH, 'utf8');
      const parsed = JSON.parse(rawJson) as Partial<Database>;
      seedData = normalizeDatabase(parsed).db;
      console.log('Migrated existing data/db.json into PostgreSQL.');
    } catch {
      console.log('Initialized PostgreSQL database with default seed data.');
    }
    await writeDatabaseToPostgres(seedData);
    return seedData;
  }

  const metaRes = await pool.query<MetaRow>(
    "SELECT value FROM app_meta WHERE key = 'anon_secret'"
  );
  const anonSecret = metaRes.rows[0]?.value || randomBytes(24).toString('hex');

  const boardsRes = await pool.query<BoardRow>(
    'SELECT slug FROM boards ORDER BY position ASC'
  );
  const boards = boardsRes.rows.map((r: BoardRow) => r.slug);

  const usersRes = await pool.query<UserRow>(
    'SELECT id, name, group_name, password_hash, verified, role, rep FROM users'
  );
  const users: User[] = usersRes.rows.map((u: UserRow) => ({
    id: u.id,
    name: u.name,
    group: u.group_name,
    passwordHash: u.password_hash,
    verified: u.verified,
    role: u.role,
    rep: Number(u.rep) || 0,
  }));

  const sessionsRes = await pool.query<SessionRow>(
    'SELECT sid, user_id, created_at FROM sessions'
  );
  const sessions: Record<string, SessionRecord> = {};
  for (const s of sessionsRes.rows as SessionRow[]) {
    sessions[s.sid] = { userId: s.user_id, createdAt: Number(s.created_at) };
  }

  const postsRes = await pool.query<PostRow>('SELECT * FROM posts ORDER BY id DESC');
  const repliesRes = await pool.query<ReplyRow>('SELECT * FROM replies ORDER BY id ASC');

  const repliesByPost = new Map<number, Reply[]>();
  for (const r of repliesRes.rows as ReplyRow[]) {
    const postId = Number(r.post_id);
    const list = repliesByPost.get(postId) || [];
    list.push({
      id: Number(r.id),
      author: r.author,
      body: r.body,
      anonymous: r.anonymous,
      anonTag: r.anon_tag ?? undefined,
      anonHue: r.anon_hue ?? undefined,
      accepted: r.accepted,
      attachments: r.attachments || [],
    });
    repliesByPost.set(postId, list);
  }

  const posts: Post[] = postsRes.rows.map((p: PostRow) => {
    const postId = Number(p.id);
    return {
      id: postId,
      kind: p.kind,
      board: p.board,
      title: p.title,
      body: p.body,
      author: p.author,
      anonymous: p.anonymous,
      anonTag: p.anon_tag ?? undefined,
      anonHue: p.anon_hue ?? undefined,
      votes: Number(p.votes) || 0,
      replies: repliesByPost.get(postId) || [],
      attachments: p.attachments || [],
      hidden: p.hidden,
    };
  });

  const votesRes = await pool.query<VoteRow>('SELECT vote_key, value FROM votes');
  const votes: Record<string, number> = {};
  for (const v of votesRes.rows as VoteRow[]) {
    votes[v.vote_key] = Number(v.value);
  }

  const reportsRes = await pool.query<ReportRow>(
    'SELECT id, post_id, reason, done FROM reports ORDER BY id ASC'
  );
  const reports: ReportItem[] = reportsRes.rows.map((r: ReportRow) => ({
    id: Number(r.id),
    post: Number(r.post_id),
    reason: r.reason,
    done: r.done,
  }));

  const notifRes = await pool.query<NotificationRow>(
    'SELECT id, user_id, text, post_id, read, created_at FROM notifications ORDER BY id DESC'
  );
  const notifications: NotificationItem[] = notifRes.rows.map((n: NotificationRow) => ({
    id: Number(n.id),
    userId: n.user_id,
    text: n.text,
    postId: n.post_id !== null ? Number(n.post_id) : undefined,
    read: n.read,
    createdAt: n.created_at,
  }));

  const blocksRes = await pool.query<WikiBlockRow>(
    'SELECT id, title, description FROM wiki_blocks ORDER BY position ASC'
  );
  const sectionsRes = await pool.query<WikiSectionRow>(
    'SELECT id, block_id, title, description FROM wiki_sections ORDER BY position ASC'
  );
  const lessonsRes = await pool.query<WikiLessonRow>(
    'SELECT id, section_id, title, summary, body, attachments, author_id, updated_at FROM wiki_lessons ORDER BY position ASC'
  );

  const lessonsBySection = new Map<string, WikiLesson[]>();
  for (const l of lessonsRes.rows as WikiLessonRow[]) {
    const list = lessonsBySection.get(l.section_id) || [];
    list.push({
      id: l.id,
      title: l.title,
      summary: l.summary,
      body: l.body,
      attachments: l.attachments || [],
      authorId: l.author_id,
      updatedAt: l.updated_at,
    });
    lessonsBySection.set(l.section_id, list);
  }

  const sectionsByBlock = new Map<string, WikiSection[]>();
  for (const s of sectionsRes.rows as WikiSectionRow[]) {
    const list = sectionsByBlock.get(s.block_id) || [];
    list.push({
      id: s.id,
      title: s.title,
      description: s.description,
      lessons: lessonsBySection.get(s.id) || [],
    });
    sectionsByBlock.set(s.block_id, list);
  }

  const wiki: WikiBlock[] = blocksRes.rows.map((b: WikiBlockRow) => ({
    id: b.id,
    title: b.title,
    description: b.description,
    sections: sectionsByBlock.get(b.id) || [],
  }));

  return {
    anonSecret,
    boards,
    users,
    sessions,
    posts,
    votes,
    reports,
    notifications,
    wiki,
  };
}

// --- Единый интерфейс getDb / saveDb ---

let dbCache: Database | null = null;
let writeQueue: Promise<void> = Promise.resolve();

export async function getDb(): Promise<Database> {
  if (dbCache) return dbCache;

  if (pool) {
    dbCache = await readDatabaseFromPostgres();
    return dbCache;
  }

  await mkdir(path.dirname(DB_PATH), { recursive: true });
  try {
    const raw = await readFile(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<Database>;
    const normalized = normalizeDatabase(parsed);
    dbCache = normalized.db;
    if (normalized.migrated) {
      await saveDb(dbCache);
    }
  } catch {
    dbCache = structuredClone(INITIAL_DB);
    await writeFile(DB_PATH, JSON.stringify(dbCache, null, 2), 'utf8');
  }
  return dbCache;
}

export async function saveDb(db: Database): Promise<void> {
  dbCache = db;
  if (pool) {
    writeQueue = writeQueue.then(() => writeDatabaseToPostgres(db));
    await writeQueue;
    return;
  }

  const serialized = JSON.stringify(db, null, 2);
  writeQueue = writeQueue.then(() => writeFile(DB_PATH, serialized, 'utf8'));
  await writeQueue;
}

export async function closeDb(): Promise<void> {
  await writeQueue;
  if (pool) {
    await pool.end();
  }
}

export function serializePostForViewer(p: Post, viewer?: User): PublicPost {
  const viewerId = viewer?.id || '';
  const canModerate = viewer?.role === 'moderator' || viewer?.role === 'admin';

  const publicReplies: PublicReply[] = p.replies.map((r) => ({
    ...r,
    author: r.anonymous ? 'anonymous' : r.author,
    isThreadAuthor: Boolean(r.anonymous && r.author === p.author),
    canDelete: Boolean(viewerId && (r.author === viewerId || canModerate)),
  }));

  return {
    ...p,
    author: p.anonymous ? 'anonymous' : p.author,
    replies: publicReplies,
    isAuthor: Boolean(viewerId && p.author === viewerId),
    canEdit: Boolean(viewerId && (p.author === viewerId || viewer?.role === 'admin')),
  };
}

export function getPublicState(db: Database, viewer?: User) {
  const viewerId = viewer?.id || '';
  const canModerate = viewer?.role === 'moderator' || viewer?.role === 'admin';

  const visiblePosts: PublicPost[] = db.posts
    .filter((p) => !p.hidden)
    .map((p) => serializePostForViewer(p, viewer));

  const userVotes: Record<number, number> = {};
  if (viewerId) {
    const prefix = `${viewerId}:`;
    for (const [key, val] of Object.entries(db.votes)) {
      if (key.startsWith(prefix)) {
        userVotes[Number(key.slice(prefix.length))] = val;
      }
    }
  }

  const notifications = viewerId
    ? db.notifications.filter((n) => n.userId === viewerId)
    : [];

  return {
    currentUser: viewer ? toPublicUser(viewer) : null,
    boards: db.boards,
    users: db.users.map(toPublicUser),
    posts: visiblePosts,
    userVotes,
    reports: canModerate ? db.reports : [],
    notifications,
    wiki: db.wiki,
  };
}