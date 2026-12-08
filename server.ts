import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  closeDb,
  getDb,
  getPublicState,
  hashPassword,
  makeAnonIdentity,
  pushNotification,
  saveDb,
  serializePostForViewer,
  toPublicUser,
  verifyPassword,
  type Attachment,
  type Database,
  type Kind,
  type User,
  type UserRole,
} from './src/server/db.ts';

const base = new URL('./', import.meta.url);
const HOST = process.env.HOST || '0.0.0.0';
const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(process.env.UPLOADS_DIR || 'data/uploads');
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 МБ на файл
const MAX_ATTACHMENTS = 5;

const ALLOWED_KINDS: Kind[] = ['Борды', 'Вопросы', 'Статьи', 'Материалы', 'Проекты'];
const ALLOWED_ROLES: UserRole[] = ['student', 'moderator', 'admin'];
const SESSION_COOKIE = 'iit_sid';
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 дней

const ALLOWED_UPLOAD_EXTS: Record<string, { mime: string; isImage: boolean }> = {
  '.png': { mime: 'image/png', isImage: true },
  '.jpg': { mime: 'image/jpeg', isImage: true },
  '.jpeg': { mime: 'image/jpeg', isImage: true },
  '.webp': { mime: 'image/webp', isImage: true },
  '.gif': { mime: 'image/gif', isImage: true },
  '.pdf': { mime: 'application/pdf', isImage: false },
  '.zip': { mime: 'application/zip', isImage: false },
  '.txt': { mime: 'text/plain; charset=utf-8', isImage: false },
  '.md': { mime: 'text/markdown; charset=utf-8', isImage: false },
};

const staticFiles: Record<string, { file: string; mime: string }> = {
  '/': { file: 'index.html', mime: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', mime: 'text/html; charset=utf-8' },
  '/style.css': { file: 'style.css', mime: 'text/css; charset=utf-8' },
};

function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie || '';
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function makeSessionCookie(sid: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(sid)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}`;
}

function getSessionUser(req: IncomingMessage, db: Database): User | undefined {
  const cookies = parseCookies(req);
  const sid = cookies[SESSION_COOKIE];
  if (!sid) return undefined;
  const session = db.sessions[sid];
  if (!session) return undefined;
  return db.users.find((u) => u.id === session.userId);
}

async function readBodyBuffer(req: IncomingMessage, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw new Error(`Размер запроса превышает лимит (${Math.round(maxBytes / 1024 / 1024)} МБ)`);
    }
    chunks.push(buf);
  }

  return Buffer.concat(chunks);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const buf = await readBodyBuffer(req, 1_000_000);
  if (!buf.length) return {};
  return JSON.parse(buf.toString('utf8')) as Record<string, unknown>;
}

function sanitizeAttachments(raw: unknown): Attachment[] {
  if (!Array.isArray(raw)) return [];
  const valid: Attachment[] = [];

  for (const item of raw.slice(0, MAX_ATTACHMENTS)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const url = String(obj.url || '');
    const name = String(obj.name || '').trim().slice(0, 120);
    const mime = String(obj.mime || 'application/octet-stream').slice(0, 80);
    const size = Number(obj.size) || 0;
    const id = String(obj.id || '').slice(0, 60);

    if (!/^\/uploads\/[a-zA-Z0-9._-]+$/.test(url) || !name || !id) continue;
    const ext = path.extname(url).toLowerCase();
    const extMeta = ALLOWED_UPLOAD_EXTS[ext];
    if (!extMeta) continue;

    valid.push({
      id,
      name,
      url,
      mime,
      size,
      isImage: extMeta.isImage,
    });
  }

  return valid;
}

async function removeAttachmentFiles(attachments?: Attachment[]): Promise<void> {
  if (!attachments?.length) return;
  for (const att of attachments) {
    const filename = path.basename(att.url);
    if (!/^[a-zA-Z0-9._-]+$/.test(filename)) continue;
    await unlink(path.join(UPLOADS_DIR, filename)).catch(() => {});
  }
}

await mkdir(UPLOADS_DIR, { recursive: true });
await getDb();

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname;
  const method = req.method || 'GET';

  const json = (data: unknown, status = 200, extraHeaders: Record<string, string> = {}) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    });
    res.end(JSON.stringify(data));
  };

  try {
    // --- API v1 ---
    if (pathname.startsWith('/api/v1/')) {
      const db = await getDb();

      // GET /api/v1/health — проверка готовности сервиса и БД
      if (method === 'GET' && pathname === '/api/v1/health') {
        return json({
          status: 'ok',
          storage: process.env.DATABASE_URL ? 'postgres' : 'json',
        });
      }

      const user = getSessionUser(req, db);
      const canManageWiki = user?.role === 'moderator' || user?.role === 'admin';

      // GET /api/v1/state
      if (method === 'GET' && pathname === '/api/v1/state') {
        return json(getPublicState(db, user));
      }

      // GET /api/v1/boards
      if (method === 'GET' && pathname === '/api/v1/boards') {
        return json(db.boards.map((slug) => ({ slug })));
      }

      // GET /api/v1/posts — фильтрация, сортировка и пагинация ленты
      if (method === 'GET' && pathname === '/api/v1/posts') {
        const kindFilter = url.searchParams.get('kind') || '';
        const boardFilter = url.searchParams.get('board') || '';
        const sort = url.searchParams.get('sort') || 'new';
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
        const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit')) || 10));

        let filtered = db.posts.filter((p) => !p.hidden);
        if (kindFilter && kindFilter !== 'Все') {
          filtered = filtered.filter((p) => p.kind === kindFilter);
        }
        if (boardFilter && boardFilter !== 'Все') {
          filtered = filtered.filter((p) => p.board === boardFilter);
        }
        if (q) {
          filtered = filtered.filter((p) =>
            [p.title, p.body, p.board, p.kind].join(' ').toLowerCase().includes(q)
          );
        }
        if (sort === 'unanswered') {
          filtered = filtered.filter((p) => p.replies.length === 0);
        }

        const sorted = filtered.slice().sort((a, b) => {
          if (sort === 'top') return b.votes - a.votes || b.id - a.id;
          return b.id - a.id;
        });

        const total = sorted.length;
        const offset = (page - 1) * limit;
        const items = sorted
          .slice(offset, offset + limit)
          .map((p) => serializePostForViewer(p, user));

        return json({
          items,
          total,
          page,
          limit,
          hasMore: offset + items.length < total,
        });
      }

      // GET /api/v1/threads/:id
      const threadGetMatch = pathname.match(/^\/api\/v1\/threads\/(\d+)$/);
      if (method === 'GET' && threadGetMatch) {
        const thread = db.posts.find((p) => p.id === Number(threadGetMatch[1]) && !p.hidden);
        if (!thread) return json({ error: 'Тред не найден' }, 404);
        const serialized = serializePostForViewer(thread, user);
        return json({
          thread: serialized,
          posts: serialized.replies,
        });
      }

      // POST /api/v1/notifications/read — отметить уведомления прочитанными
      if (method === 'POST' && pathname === '/api/v1/notifications/read') {
        if (!user) return json({ error: 'Требуется авторизация' }, 401);
        const body = await readJsonBody(req);
        const targetId = Number(body.id) || 0;

        for (const n of db.notifications) {
          if (n.userId === user.id && (!targetId || n.id === targetId)) {
            n.read = true;
          }
        }
        await saveDb(db);
        return json({ state: getPublicState(db, user) });
      }

      // DELETE /api/v1/notifications — очистить уведомления текущего пользователя
      if (method === 'DELETE' && pathname === '/api/v1/notifications') {
        if (!user) return json({ error: 'Требуется авторизация' }, 401);
        db.notifications = db.notifications.filter((n) => n.userId !== user.id);
        await saveDb(db);
        return json({ state: getPublicState(db, user) });
      }

      // POST /api/v1/upload — загрузка изображения или файла
      if (method === 'POST' && pathname === '/api/v1/upload') {
        if (!user || !user.verified) {
          return json({ error: 'Загрузка файлов доступна только подтверждённым студентам' }, 403);
        }

        const rawHeaderName = String(req.headers['x-file-name'] || '');
        let originalName = 'file';
        try {
          originalName = path.basename(decodeURIComponent(rawHeaderName)).slice(0, 120);
        } catch {
          originalName = 'file';
        }

        const ext = path.extname(originalName).toLowerCase();
        const extMeta = ALLOWED_UPLOAD_EXTS[ext];
        if (!extMeta) {
          return json(
            { error: 'Неподдерживаемый формат. Разрешены: PNG, JPG, WEBP, GIF, PDF, ZIP, TXT, MD' },
            400
          );
        }

        const fileBuffer = await readBodyBuffer(req, MAX_UPLOAD_BYTES);
        if (!fileBuffer.length) {
          return json({ error: 'Пустой файл' }, 400);
        }

        const fileId = `${Date.now()}-${randomBytes(6).toString('hex')}`;
        const storedFilename = `${fileId}${ext}`;
        await writeFile(path.join(UPLOADS_DIR, storedFilename), fileBuffer);

        const attachment: Attachment = {
          id: fileId,
          name: originalName || storedFilename,
          url: `/uploads/${storedFilename}`,
          mime: extMeta.mime,
          size: fileBuffer.length,
          isImage: extMeta.isImage,
        };

        return json({ attachment }, 201);
      }

      // --- WIKI MANAGEMENT (только модераторы и администраторы) ---
      if (pathname.startsWith('/api/v1/wiki/')) {
        if (!canManageWiki || !user) {
          return json({ error: 'Управлять Wiki могут только модераторы и администраторы' }, 403);
        }

        // POST /api/v1/wiki/blocks
        if (method === 'POST' && pathname === '/api/v1/wiki/blocks') {
          const body = await readJsonBody(req);
          const title = String(body.title || '').trim().slice(0, 80);
          const description = String(body.description || '').trim().slice(0, 300);
          if (!title) {
            return json({ error: 'Укажите название блока (например, «1 курс»)' }, 400);
          }

          db.wiki.push({
            id: `wb-${Date.now()}`,
            title,
            description,
            sections: [],
          });
          await saveDb(db);
          return json({ state: getPublicState(db, user) }, 201);
        }

        // PATCH & DELETE /api/v1/wiki/blocks/:blockId
        const blockMatch = pathname.match(/^\/api\/v1\/wiki\/blocks\/([a-zA-Z0-9_-]+)$/);
        if (blockMatch) {
          const block = db.wiki.find((b) => b.id === blockMatch[1]);
          if (!block) return json({ error: 'Блок Wiki не найден' }, 404);

          if (method === 'PATCH') {
            const body = await readJsonBody(req);
            const title = String(body.title || '').trim().slice(0, 80);
            const description = String(body.description || '').trim().slice(0, 300);
            if (!title) return json({ error: 'Укажите название блока' }, 400);

            block.title = title;
            block.description = description;
            await saveDb(db);
            return json({ state: getPublicState(db, user) });
          }

          if (method === 'DELETE') {
            for (const sec of block.sections) {
              for (const les of sec.lessons) {
                await removeAttachmentFiles(les.attachments);
              }
            }
            db.wiki = db.wiki.filter((b) => b.id !== block.id);
            await saveDb(db);
            return json({ state: getPublicState(db, user) });
          }
        }

        // POST /api/v1/wiki/blocks/:blockId/sections
        const secCreateMatch = pathname.match(/^\/api\/v1\/wiki\/blocks\/([a-zA-Z0-9_-]+)\/sections$/);
        if (method === 'POST' && secCreateMatch) {
          const block = db.wiki.find((b) => b.id === secCreateMatch[1]);
          if (!block) return json({ error: 'Блок Wiki не найден' }, 404);

          const body = await readJsonBody(req);
          const title = String(body.title || '').trim().slice(0, 100);
          const description = String(body.description || '').trim().slice(0, 300);
          if (!title) {
            return json({ error: 'Укажите название предмета или раздела' }, 400);
          }

          block.sections.push({
            id: `ws-${Date.now()}`,
            title,
            description,
            lessons: [],
          });
          await saveDb(db);
          return json({ state: getPublicState(db, user) }, 201);
        }

        // PATCH & DELETE /api/v1/wiki/blocks/:blockId/sections/:sectionId
        const secMatch = pathname.match(
          /^\/api\/v1\/wiki\/blocks\/([a-zA-Z0-9_-]+)\/sections\/([a-zA-Z0-9_-]+)$/
        );
        if (secMatch) {
          const block = db.wiki.find((b) => b.id === secMatch[1]);
          const section = block?.sections.find((s) => s.id === secMatch[2]);
          if (!block || !section) return json({ error: 'Раздел Wiki не найден' }, 404);

          if (method === 'PATCH') {
            const body = await readJsonBody(req);
            const title = String(body.title || '').trim().slice(0, 100);
            const description = String(body.description || '').trim().slice(0, 300);
            if (!title) return json({ error: 'Укажите название раздела' }, 400);

            section.title = title;
            section.description = description;
            await saveDb(db);
            return json({ state: getPublicState(db, user) });
          }

          if (method === 'DELETE') {
            for (const les of section.lessons) {
              await removeAttachmentFiles(les.attachments);
            }
            block.sections = block.sections.filter((s) => s.id !== section.id);
            await saveDb(db);
            return json({ state: getPublicState(db, user) });
          }
        }

        // POST /api/v1/wiki/blocks/:blockId/sections/:sectionId/lessons
        const lesCreateMatch = pathname.match(
          /^\/api\/v1\/wiki\/blocks\/([a-zA-Z0-9_-]+)\/sections\/([a-zA-Z0-9_-]+)\/lessons$/
        );
        if (method === 'POST' && lesCreateMatch) {
          const block = db.wiki.find((b) => b.id === lesCreateMatch[1]);
          const section = block?.sections.find((s) => s.id === lesCreateMatch[2]);
          if (!block || !section) return json({ error: 'Раздел Wiki не найден' }, 404);

          const body = await readJsonBody(req);
          const title = String(body.title || '').trim().slice(0, 140);
          const summary = String(body.summary || '').trim().slice(0, 260);
          const text = String(body.body || '').trim().slice(0, 25000);
          const attachments = sanitizeAttachments(body.attachments);

          if (!title || !text) {
            return json({ error: 'Заполните заголовок и содержание урока' }, 400);
          }

          const lessonId = `wl-${Date.now()}`;
          section.lessons.push({
            id: lessonId,
            title,
            summary,
            body: text,
            attachments,
            authorId: user.id,
            updatedAt: new Date().toISOString().slice(0, 10),
          });
          await saveDb(db);
          return json({ lessonId, state: getPublicState(db, user) }, 201);
        }

        // PATCH & DELETE /api/v1/wiki/blocks/:blockId/sections/:sectionId/lessons/:lessonId
        const lesMatch = pathname.match(
          /^\/api\/v1\/wiki\/blocks\/([a-zA-Z0-9_-]+)\/sections\/([a-zA-Z0-9_-]+)\/lessons\/([a-zA-Z0-9_-]+)$/
        );
        if (lesMatch) {
          const block = db.wiki.find((b) => b.id === lesMatch[1]);
          const section = block?.sections.find((s) => s.id === lesMatch[2]);
          const lesson = section?.lessons.find((l) => l.id === lesMatch[3]);
          if (!block || !section || !lesson) {
            return json({ error: 'Урок Wiki не найден' }, 404);
          }

          if (method === 'PATCH') {
            const body = await readJsonBody(req);
            const title = String(body.title || '').trim().slice(0, 140);
            const summary = String(body.summary || '').trim().slice(0, 260);
            const text = String(body.body || '').trim().slice(0, 25000);

            if (!title || !text) {
              return json({ error: 'Заполните заголовок и содержание урока' }, 400);
            }

            if (Array.isArray(body.attachments)) {
              const nextAttachments = sanitizeAttachments(body.attachments);
              const nextIds = new Set(nextAttachments.map((a) => a.id));
              const removed = (lesson.attachments || []).filter((a) => !nextIds.has(a.id));
              await removeAttachmentFiles(removed);
              lesson.attachments = nextAttachments;
            }

            lesson.title = title;
            lesson.summary = summary;
            lesson.body = text;
            lesson.updatedAt = new Date().toISOString().slice(0, 10);

            await saveDb(db);
            return json({ state: getPublicState(db, user) });
          }

          if (method === 'DELETE') {
            await removeAttachmentFiles(lesson.attachments);
            section.lessons = section.lessons.filter((l) => l.id !== lesson.id);
            await saveDb(db);
            return json({ state: getPublicState(db, user) });
          }
        }
      }

      // POST /api/v1/auth/signup
      if (method === 'POST' && pathname === '/api/v1/auth/signup') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim().slice(0, 30);
        const group = String(body.group || '').trim().slice(0, 30);
        const password = String(body.password || '');

        if (name.length < 2 || group.length < 2) {
          return json({ error: 'Укажите никнейм и учебную группу (минимум 2 символа)' }, 400);
        }
        if (password.length < 6) {
          return json({ error: 'Пароль должен содержать минимум 6 символов' }, 400);
        }
        if (db.users.some((u) => u.name.toLowerCase() === name.toLowerCase())) {
          return json({ error: 'Этот никнейм уже занят' }, 409);
        }

        const newUser: User = {
          id: 'u' + Date.now(),
          name,
          group,
          passwordHash: hashPassword(password),
          verified: false,
          role: 'student',
          rep: 0,
        };

        const sid = randomBytes(32).toString('hex');
        db.users.push(newUser);
        db.sessions[sid] = { userId: newUser.id, createdAt: Date.now() };
        pushNotification(
          db,
          newUser.id,
          'Добро пожаловать на портал ИИТ БОРДА! Подтвердите статус студента в профиле, чтобы создавать публикации.'
        );
        await saveDb(db);

        return json(
          { user: toPublicUser(newUser), state: getPublicState(db, newUser) },
          201,
          { 'Set-Cookie': makeSessionCookie(sid, SESSION_MAX_AGE) }
        );
      }

      // POST /api/v1/auth/login
      if (method === 'POST' && pathname === '/api/v1/auth/login') {
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim();
        const password = String(body.password || '');

        const targetUser = db.users.find((u) => u.name.toLowerCase() === name.toLowerCase());
        if (!targetUser || !verifyPassword(password, targetUser.passwordHash)) {
          return json({ error: 'Неверный никнейм или пароль' }, 401);
        }

        const sid = randomBytes(32).toString('hex');
        db.sessions[sid] = { userId: targetUser.id, createdAt: Date.now() };
        await saveDb(db);

        return json(
          { user: toPublicUser(targetUser), state: getPublicState(db, targetUser) },
          200,
          { 'Set-Cookie': makeSessionCookie(sid, SESSION_MAX_AGE) }
        );
      }

      // POST /api/v1/auth/logout
      if (method === 'POST' && pathname === '/api/v1/auth/logout') {
        const cookies = parseCookies(req);
        const sid = cookies[SESSION_COOKIE];
        if (sid && db.sessions[sid]) {
          delete db.sessions[sid];
          await saveDb(db);
        }
        return json(
          { state: getPublicState(db, undefined) },
          200,
          { 'Set-Cookie': makeSessionCookie('', 0) }
        );
      }

      // POST /api/v1/posts
      if (method === 'POST' && pathname === '/api/v1/posts') {
        if (!user || !user.verified) {
          return json({ error: 'Войдите в подтверждённый аккаунт студента' }, 403);
        }

        const body = await readJsonBody(req);
        const kind = String(body.kind || '') as Kind;
        const board = String(body.board || '');
        const title = String(body.title || '').trim().slice(0, 120);
        const text = String(body.body || '').trim().slice(0, 8000);
        const anonymous = Boolean(body.anonymous);
        const attachments = sanitizeAttachments(body.attachments);

        if (!ALLOWED_KINDS.includes(kind) || !db.boards.includes(board) || !title || !text) {
          return json({ error: 'Некорректные данные публикации' }, 400);
        }

        const postId = Date.now();
        const anonMeta: { anonTag?: string; anonHue?: number } = anonymous
          ? makeAnonIdentity(db.anonSecret, postId, user.id)
          : {};

        const newPost = {
          id: postId,
          kind,
          board,
          title,
          body: text,
          author: user.id,
          anonymous,
          ...anonMeta,
          votes: 0,
          replies: [],
          attachments,
        };

        db.posts.unshift(newPost);
        await saveDb(db);
        return json({ post: serializePostForViewer(newPost, user), state: getPublicState(db, user) }, 201);
      }

      // PATCH и DELETE /api/v1/posts/:id
      const postMatch = pathname.match(/^\/api\/v1\/posts\/(\d+)$/);
      if (method === 'PATCH' && postMatch) {
        if (!user) return json({ error: 'Требуется авторизация' }, 401);
        const post = db.posts.find((p) => p.id === Number(postMatch[1]) && !p.hidden);
        if (!post) return json({ error: 'Публикация не найдена' }, 404);

        if (post.author !== user.id && user.role !== 'admin') {
          return json({ error: 'Нет прав на редактирование этой публикации' }, 403);
        }

        const body = await readJsonBody(req);
        const kind = String(body.kind || post.kind) as Kind;
        const board = String(body.board || post.board);
        const title = String(body.title || '').trim().slice(0, 120);
        const text = String(body.body || '').trim().slice(0, 8000);

        if (!ALLOWED_KINDS.includes(kind) || !db.boards.includes(board) || !title || !text) {
          return json({ error: 'Некорректные данные публикации' }, 400);
        }

        if (Array.isArray(body.attachments)) {
          const nextAttachments = sanitizeAttachments(body.attachments);
          const nextIds = new Set(nextAttachments.map((a) => a.id));
          const removed = (post.attachments || []).filter((a) => !nextIds.has(a.id));
          await removeAttachmentFiles(removed);
          post.attachments = nextAttachments;
        }

        post.kind = kind;
        post.board = board;
        post.title = title;
        post.body = text;

        await saveDb(db);
        return json({ state: getPublicState(db, user) });
      }

      if (method === 'DELETE' && postMatch) {
        if (!user) return json({ error: 'Требуется авторизация' }, 401);
        const postId = Number(postMatch[1]);
        const post = db.posts.find((p) => p.id === postId && !p.hidden);
        if (!post) return json({ error: 'Публикация не найдена' }, 404);

        if (post.author !== user.id && user.role !== 'admin') {
          return json({ error: 'Нет прав на удаление этой публикации' }, 403);
        }

        await removeAttachmentFiles(post.attachments);
        for (const r of post.replies) {
          await removeAttachmentFiles(r.attachments);
        }

        db.posts = db.posts.filter((p) => p.id !== postId);
        db.reports = db.reports.filter((r) => r.post !== postId);
        for (const key of Object.keys(db.votes)) {
          if (key.endsWith(`:${postId}`)) {
            delete db.votes[key];
          }
        }

        await saveDb(db);
        return json({ state: getPublicState(db, user) });
      }

      // POST /api/v1/posts/:id/replies
      const replyMatch = pathname.match(/^\/api\/v1\/posts\/(\d+)\/replies$/);
      if (method === 'POST' && replyMatch) {
        if (!user || !user.verified) {
          return json({ error: 'Войдите в подтверждённый аккаунт студента' }, 403);
        }

        const body = await readJsonBody(req);
        const post = db.posts.find((p) => p.id === Number(replyMatch[1]) && !p.hidden);
        const text = String(body.body || '').trim().slice(0, 4000);
        const anonymous = Boolean(body.anonymous);
        const attachments = sanitizeAttachments(body.attachments);

        if (!post || (!text && !attachments.length)) {
          return json({ error: 'Публикация не найдена или пустой ответ' }, 400);
        }

        const anonMeta: { anonTag?: string; anonHue?: number } = anonymous
          ? makeAnonIdentity(db.anonSecret, post.id, user.id)
          : {};

        post.replies.push({
          id: Date.now(),
          author: user.id,
          body: text,
          anonymous,
          ...anonMeta,
          attachments,
        });

        if (post.author !== user.id) {
          const senderLabel = anonymous ? anonMeta.anonTag || 'Аноним' : user.name;
          pushNotification(
            db,
            post.author,
            `${senderLabel} ответил(а) в теме «${post.title}»`,
            post.id
          );
        }

        await saveDb(db);
        return json({ state: getPublicState(db, user) }, 201);
      }

      // DELETE /api/v1/posts/:postId/replies/:replyId
      const replyDeleteMatch = pathname.match(/^\/api\/v1\/posts\/(\d+)\/replies\/(\d+)$/);
      if (method === 'DELETE' && replyDeleteMatch) {
        if (!user) return json({ error: 'Требуется авторизация' }, 401);
        const post = db.posts.find((p) => p.id === Number(replyDeleteMatch[1]) && !p.hidden);
        if (!post) return json({ error: 'Публикация не найдена' }, 404);

        const replyId = Number(replyDeleteMatch[2]);
        const reply = post.replies.find((r) => r.id === replyId);
        if (!reply) return json({ error: 'Ответ не найден' }, 404);

        const canDelete =
          reply.author === user.id || user.role === 'moderator' || user.role === 'admin';
        if (!canDelete) {
          return json({ error: 'Нет прав на удаление этого ответа' }, 403);
        }

        await removeAttachmentFiles(reply.attachments);
        post.replies = post.replies.filter((r) => r.id !== replyId);
        await saveDb(db);
        return json({ state: getPublicState(db, user) });
      }

      // POST /api/v1/posts/:id/vote
      const voteMatch = pathname.match(/^\/api\/v1\/posts\/(\d+)\/vote$/);
      if (method === 'POST' && voteMatch) {
        if (!user || !user.verified) {
          return json({ error: 'Войдите в подтверждённый аккаунт студента' }, 403);
        }

        const body = await readJsonBody(req);
        const postId = Number(voteMatch[1]);
        const post = db.posts.find((p) => p.id === postId && !p.hidden);
        const rawVal = Number(body.value);
        if (!post || (rawVal !== 1 && rawVal !== -1)) {
          return json({ error: 'Некорректный голос' }, 400);
        }

        const voteKey = `${user.id}:${postId}`;
        const oldVote = db.votes[voteKey] || 0;
        const nextVote = oldVote === rawVal ? 0 : rawVal;

        post.votes += nextVote - oldVote;
        if (nextVote === 0) {
          delete db.votes[voteKey];
        } else {
          db.votes[voteKey] = nextVote;
        }

        const authorUser = db.users.find((u) => u.id === post.author);
        if (!post.anonymous && post.author !== user.id && authorUser) {
          authorUser.rep += (nextVote - oldVote) * 5;
        }

        await saveDb(db);
        return json({ state: getPublicState(db, user) });
      }

      // POST /api/v1/posts/:id/accept
      const acceptMatch = pathname.match(/^\/api\/v1\/posts\/(\d+)\/accept$/);
      if (method === 'POST' && acceptMatch) {
        if (!user) return json({ error: 'Требуется авторизация' }, 401);
        const body = await readJsonBody(req);
        const replyId = Number(body.replyId);
        const post = db.posts.find((p) => p.id === Number(acceptMatch[1]) && !p.hidden);

        if (
          !post ||
          post.kind !== 'Вопросы' ||
          (post.author !== user.id && user.role !== 'admin')
        ) {
          return json({ error: 'Отметить решение может только автор вопроса' }, 403);
        }

        const acceptedReply = post.replies.find((r) => r.id === replyId);
        post.replies.forEach((r) => {
          r.accepted = r.id === replyId;
        });

        if (acceptedReply && acceptedReply.author !== user.id) {
          pushNotification(
            db,
            acceptedReply.author,
            `Ваш ответ отмечен как решение в вопросе «${post.title}»`,
            post.id
          );
        }

        await saveDb(db);
        return json({ state: getPublicState(db, user) });
      }

      // POST /api/v1/reports
      if (method === 'POST' && pathname === '/api/v1/reports') {
        if (!user || !user.verified) {
          return json({ error: 'Войдите в подтверждённый аккаунт' }, 403);
        }

        const body = await readJsonBody(req);
        const postId = Number(body.postId);
        const reason = String(body.reason || '').trim().slice(0, 500);
        if (!db.posts.some((p) => p.id === postId) || !reason) {
          return json({ error: 'Укажите причину жалобы' }, 400);
        }

        db.reports.push({
          id: Date.now(),
          post: postId,
          reason,
          done: false,
        });

        await saveDb(db);
        return json({ state: getPublicState(db, user) }, 201);
      }

      // POST /api/v1/reports/:id/resolve
      const resolveMatch = pathname.match(/^\/api\/v1\/reports\/(\d+)\/resolve$/);
      if (method === 'POST' && resolveMatch) {
        if (user?.role !== 'moderator' && user?.role !== 'admin') {
          return json({ error: 'Недостаточно прав' }, 403);
        }

        const body = await readJsonBody(req);
        const report = db.reports.find((r) => r.id === Number(resolveMatch[1]));
        const action = String(body.action || '');
        if (!report || (action !== 'hide' && action !== 'dismiss')) {
          return json({ error: 'Жалоба не найдена' }, 400);
        }

        report.done = true;
        if (action === 'hide') {
          const targetPost = db.posts.find((p) => p.id === report.post);
          if (targetPost) targetPost.hidden = true;
        }

        await saveDb(db);
        return json({ state: getPublicState(db, user) });
      }

      // POST /api/v1/users/verify
      if (method === 'POST' && pathname === '/api/v1/users/verify') {
        if (!user) return json({ error: 'Требуется авторизация' }, 401);
        user.verified = true;
        pushNotification(
          db,
          user.id,
          'Статус студента подтверждён. Теперь вы можете создавать темы и голосовать.'
        );
        await saveDb(db);
        return json({ state: getPublicState(db, user) });
      }

      // POST /api/v1/admin/users/:id/role
      const adminRoleMatch = pathname.match(/^\/api\/v1\/admin\/users\/([^/]+)\/role$/);
      if (method === 'POST' && adminRoleMatch) {
        if (user?.role !== 'admin') {
          return json({ error: 'Доступно только администраторам' }, 403);
        }
        const targetId = decodeURIComponent(adminRoleMatch[1]);
        const targetUser = db.users.find((u) => u.id === targetId);
        const body = await readJsonBody(req);
        const nextRole = String(body.role || '') as UserRole;

        if (!targetUser || !ALLOWED_ROLES.includes(nextRole)) {
          return json({ error: 'Некорректный пользователь или роль' }, 400);
        }
        if (targetUser.id === user.id && nextRole !== 'admin') {
          return json({ error: 'Нельзя снять права администратора с самого себя' }, 400);
        }

        targetUser.role = nextRole;
        if (targetUser.id !== user.id) {
          const roleText =
            nextRole === 'admin'
              ? 'Администратор'
              : nextRole === 'moderator'
                ? 'Модератор'
                : 'Студент';
          pushNotification(db, targetUser.id, `Администратор назначил вам роль: ${roleText}.`);
        }
        await saveDb(db);
        return json({ state: getPublicState(db, user) });
      }

      // POST /api/v1/admin/users/:id/verify
      const adminVerifyMatch = pathname.match(/^\/api\/v1\/admin\/users\/([^/]+)\/verify$/);
      if (method === 'POST' && adminVerifyMatch) {
        if (user?.role !== 'admin') {
          return json({ error: 'Доступно только администраторам' }, 403);
        }
        const targetId = decodeURIComponent(adminVerifyMatch[1]);
        const targetUser = db.users.find((u) => u.id === targetId);
        if (!targetUser) {
          return json({ error: 'Пользователь не найден' }, 404);
        }

        targetUser.verified = !targetUser.verified;
        if (targetUser.id !== user.id && targetUser.verified) {
          pushNotification(db, targetUser.id, 'Администратор подтвердил ваш статус студента.');
        }
        await saveDb(db);
        return json({ state: getPublicState(db, user) });
      }

      return json({ error: 'API endpoint not found' }, 404);
    }

    // --- Загруженные файлы пользователей ---
    if (method === 'GET' && /^\/uploads\/[a-zA-Z0-9._-]+$/.test(pathname)) {
      const safeName = path.basename(pathname);
      const ext = path.extname(safeName).toLowerCase();
      const extMeta = ALLOWED_UPLOAD_EXTS[ext];
      if (!extMeta) {
        return json({ error: 'Forbidden file type' }, 403);
      }
      try {
        const content = await readFile(path.join(UPLOADS_DIR, safeName));
        res.writeHead(200, {
          'Content-Type': extMeta.mime,
          'Content-Disposition': 'inline',
          'Cache-Control': 'public, max-age=31536000, immutable',
        });
        res.end(content);
        return;
      } catch {
        return json({ error: 'File not found' }, 404);
      }
    }

    // --- Статика ---
    if (method !== 'GET') {
      return json({ error: 'Method not allowed' }, 405);
    }

    if (staticFiles[pathname]) {
      const target = staticFiles[pathname];
      res.writeHead(200, { 'Content-Type': target.mime });
      res.end(await readFile(new URL(target.file, base)));
      return;
    }

    if (/^\/js\/[a-z0-9-]+\.js$/.test(pathname)) {
      try {
        const safeName = path.basename(pathname);
        const content = await readFile(new URL(`public/js/${safeName}`, base));
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
        res.end(content);
        return;
      } catch {
        return json({ error: 'Module not found' }, 404);
      }
    }

    json({ error: 'Not found' }, 404);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Internal server error';
    json({ error: message }, 500);
  }
});

server.listen(PORT, HOST, () => {
  const mode = process.env.DATABASE_URL ? 'PostgreSQL' : 'JSON (data/db.json)';
  console.log(`IIT Board running at http://${HOST}:${PORT} [Storage: ${mode}]`);
});

const shutdown = async () => {
  server.close();
  await closeDb();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);