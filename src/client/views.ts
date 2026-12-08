import type {
  Attachment,
  Kind,
  Post,
  SortMode,
  UserRole,
  WikiBlock,
  WikiLesson,
  WikiSection,
} from './types.js';
import { renderMarkdown, stripMarkdown } from './markdown.js';
import {
  KINDS,
  esc,
  getCurrentUser,
  getDisplayName,
  getUnreadCount,
  getVisiblePosts,
  sortAndFilterPosts,
  state,
} from './state.js';

export interface ActiveWikiLesson {
  blockId: string;
  sectionId: string;
  lessonId: string;
}

const SORT_OPTIONS: [SortMode, string][] = [
  ['new', 'Свежие'],
  ['top', 'Популярные'],
  ['unanswered', 'Без ответа'],
];

function btn(label: string, action: string, extra = '', cls = ''): string {
  return `<button type="button" class="${cls}" data-act="${action}" ${extra}>${label}</button>`;
}

function navBtn(page: string, label = page): string {
  return `<button type="button" data-nav="${esc(page)}">${esc(label)}</button>`;
}

function pageHeader(title: string, subtitle: string, rightHtml = ''): string {
  return `
    <div class="topline">
      <div>
        <div class="eyebrow">IIT BOARD</div>
        <h1>${esc(title)}</h1>
        <span class="muted">${esc(subtitle)}</span>
      </div>
      ${rightHtml}
    </div>
  `;
}

function card(title: string, body: string, tail = ''): string {
  return `
    <section class="card">
      <div class="cardhead">
        <h2>${esc(title)}</h2>
        ${tail}
      </div>
      ${body}
    </section>
  `;
}

function tag(label: string): string {
  return `<span class="tag">${esc(label)}</span>`;
}

function renderSortSelect(sortMode: SortMode): string {
  const options = SORT_OPTIONS.map(
    ([val, label]) =>
      `<option value="${val}" ${sortMode === val ? 'selected' : ''}>${label}</option>`
  ).join('');
  return `<select data-sort-select aria-label="Сортировка ленты" style="padding:6px 10px;font-size:12px">${options}</select>`;
}

function renderPaginationFooter(shownCount: number, totalCount: number): string {
  if (!totalCount) return '';
  const hasMore = shownCount < totalCount;
  return `
    <div class="line" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line)">
      <small>Показано ${shownCount} из ${totalCount}</small>
      ${hasMore ? btn('Показать ещё', 'load-more') : ''}
    </div>
  `;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function renderAttachments(attachments?: Attachment[]): string {
  if (!attachments?.length) return '';

  const images = attachments.filter((a) => a.isImage);
  const files = attachments.filter((a) => !a.isImage);

  const imagesHtml = images.length
    ? `<div class="att-gallery">${images
        .map(
          (img) => `
            <a class="att-img-link" href="${esc(img.url)}" target="_blank" rel="noopener" title="${esc(img.name)}">
              <img src="${esc(img.url)}" alt="${esc(img.name)}" loading="lazy">
            </a>
          `
        )
        .join('')}</div>`
    : '';

  const filesHtml = files.length
    ? `<div class="att-files">${files
        .map(
          (file) => `
            <a class="att-file" href="${esc(file.url)}" target="_blank" rel="noopener" download="${esc(file.name)}">
              <span>▤ <b>${esc(file.name)}</b></span>
              <small>${formatFileSize(file.size)}</small>
            </a>
          `
        )
        .join('')}</div>`
    : '';

  return `<div class="attachments">${imagesHtml}${filesHtml}</div>`;
}

function renderAuthorBadge(
  authorId: string,
  anonymous?: boolean,
  anonTag?: string,
  anonHue?: number,
  isThreadAuthor?: boolean
): string {
  if (anonymous) {
    const hue = typeof anonHue === 'number' ? anonHue : 220;
    const label = esc(anonTag || 'Аноним');
    const opMark = isThreadAuthor ? ' · Автор треда' : '';
    return `<span class="tag" style="background:hsla(${hue},72%,50%,0.15);color:hsl(${hue},75%,42%)">${label}${opMark}</span>`;
  }
  return `<small>${esc(getDisplayName(authorId))}</small>`;
}

function roleLabel(role: UserRole): string {
  if (role === 'admin') return 'Администратор';
  if (role === 'moderator') return 'Модератор';
  return 'Студент';
}

function getKindIcon(kind: Kind): string {
  switch (kind) {
    case 'Вопросы':
      return '?';
    case 'Статьи':
      return '¶';
    case 'Материалы':
      return '▤';
    case 'Проекты':
      return '◇';
    default:
      return '#';
  }
}

export function canCurrentUserManageWiki(): boolean {
  const role = getCurrentUser()?.role;
  return role === 'moderator' || role === 'admin';
}

export function renderPostRow(post: Post): string {
  const cleanPreview = stripMarkdown(post.body);
  const preview = esc(cleanPreview.slice(0, 105)) + (cleanPreview.length > 105 ? '…' : '');
  const solvedBadge = post.replies.some((r) => r.accepted)
    ? '<span class="tag" style="color:var(--good)">Решено</span>'
    : '';
  const filesCount = post.attachments?.length || 0;
  const filesBadge = filesCount ? tag(`📎 ${filesCount}`) : '';

  return `
    <article class="post">
      <span class="avatar">${getKindIcon(post.kind)}</span>
      <div>
        <div class="line">
          <h3 data-act="open" data-id="${post.id}" tabindex="0" role="button">${esc(post.title)}</h3>
          <small>${post.votes}</small>
        </div>
        <small>${preview}</small>
        <div class="tags">
          ${tag(post.kind)}
          ${tag(post.board)}
          ${solvedBadge}
          ${filesBadge}
          <small>${post.replies.length} ответов</small>
        </div>
      </div>
    </article>
  `;
}

export function renderPostList(posts: Post[]): string {
  if (!state.loaded) {
    return '<div class="empty">Загрузка публикаций с сервера…</div>';
  }
  return posts.length
    ? posts.map(renderPostRow).join('')
    : '<div class="empty">Пока ничего нет.</div>';
}

export function renderHomeView(
  selectedFilter: string,
  sortMode: SortMode,
  visibleLimit: number
): string {
  const filtered = getVisiblePosts().filter(
    (p) => selectedFilter === 'Все' || p.kind === selectedFilter
  );
  const sorted = sortAndFilterPosts(filtered, sortMode);
  const paged = sorted.slice(0, visibleLimit);

  const filterBar = ['Все', ...KINDS]
    .map((k) => btn(esc(k), 'filter', `data-value="${k}"`, selectedFilter === k ? 'active' : ''))
    .join('');

  const wikiSubjects = state.wiki
    .flatMap((b) => b.sections)
    .slice(0, 4)
    .map((sec) => `<button type="button" class="tile" data-nav="Wiki">▤  ${esc(sec.title)}</button>`)
    .join('');

  const studySubjects =
    wikiSubjects ||
    ['Линейная алгебра', 'Английский язык', 'Программирование']
      .map((subj) => `<button type="button" class="tile" data-nav="Wiki">▤  ${subj}</button>`)
      .join('');

  const topUsers = state.users
    .slice()
    .sort((a, b) => b.rep - a.rep)
    .map(
      (u) =>
        `<div class="line" style="margin:9px 0"><span>${esc(u.name)}</span><b class="score">${u.rep}</b></div>`
    )
    .join('');

  return (
    pageHeader(
      'Главная',
      'Студенческое сообщество Института информационных технологий',
      btn('+ Создать публикацию', 'create', '', 'primary')
    ) +
    `<div class="grid">
      <div class="stack">
        ${card(
          'Студенческие темы',
          `<div class="filters">${filterBar}</div>${renderPostList(paged)}${renderPaginationFooter(paged.length, sorted.length)}`,
          renderSortSelect(sortMode)
        )}
      </div>

      <div class="stack">
        ${card('Ресурсы для учёбы', studySubjects, navBtn('Wiki', 'Все предметы'))}
        ${card(
          'Полезные разделы',
          `${navBtn('Борды', 'Борды')} ${navBtn('Вопросы', 'Вопросы')}
           <p>${navBtn('Статьи')} ${navBtn('Материалы', 'Библиотека')} ${navBtn('Wiki', 'База знаний')}</p>`
        )}
        ${card('Топ активных', topUsers || '<div class="empty">Загрузка…</div>')}
      </div>

      <div class="stack">
        ${card(
          'Инструменты разработчика',
          `<pre>async function getBoards() {\n  const res = await fetch('/api/v1/boards');\n  return res.json();\n}</pre>
           <small>Единый REST API v1 для веб-портала и мобильного клиента.</small>
           <p><button type="button" class="tile" data-nav="Инструменты">Каталог ПО и инструменты</button></p>`
        )}
        ${card(
          'Сообщество',
          `<button type="button" class="tile" data-nav="Проекты">◇  Студенческие проекты и хакатоны</button>
           <button type="button" class="tile" data-nav="Wiki">▤  База знаний по курсам</button>
           <button type="button" class="tile" data-nav="Уведомления">♢  Уведомления</button>`
        )}
        ${card(
          'О портале',
          '<div class="notice">Площадка факультета ИИТ: анонимные и открытые обсуждения, структурированная база знаний с уроками, загрузка конспектов (PDF/ZIP) и каталог ПО.</div>'
        )}
      </div>
    </div>`
  );
}

export function renderFeedView(
  page: Kind,
  selectedBoard: string,
  sortMode: SortMode,
  visibleLimit: number
): string {
  const filtered = getVisiblePosts().filter(
    (p) => p.kind === page && (selectedBoard === 'Все' || p.board === selectedBoard)
  );
  const sorted = sortAndFilterPosts(filtered, sortMode);
  const paged = sorted.slice(0, visibleLimit);

  const boardBar = ['Все', ...state.boards]
    .map((b) => btn(esc(b), 'board', `data-value="${b}"`, selectedBoard === b ? 'active' : ''))
    .join('');

  const subtitle =
    page === 'Проекты'
      ? 'Студенческие проекты, идеи и поиск команды'
      : 'Публикации и обсуждения сообщества';

  return (
    pageHeader(page, subtitle, btn('+ Создать публикацию', 'create', '', 'primary')) +
    `<div class="wide">${card(
      page,
      `<div class="filters">${boardBar}</div>${renderPostList(paged)}${renderPaginationFooter(paged.length, sorted.length)}`,
      renderSortSelect(sortMode)
    )}</div>`
  );
}

export function renderDetailView(post: Post): string {
  const currentUser = getCurrentUser();
  const userVote = state.userVotes[post.id] || 0;
  const authorBadge = renderAuthorBadge(
    post.author,
    post.anonymous,
    post.anonTag,
    post.anonHue
  );
  const canAccept = Boolean(
    post.kind === 'Вопросы' && (post.isAuthor || currentUser?.role === 'admin')
  );

  const repliesHtml = post.replies
    .map((r) => {
      const replyAuthorBadge = renderAuthorBadge(
        r.author,
        r.anonymous,
        r.anonTag,
        r.anonHue,
        r.isThreadAuthor
      );
      const acceptedMark = r.accepted ? ' · <b class="good">Принятый ответ</b>' : '';
      const acceptBtn =
        canAccept && !r.accepted ? btn('Принять ответ', 'accept', `data-id="${r.id}"`) : '';
      const deleteReplyBtn = r.canDelete
        ? btn('Удалить', 'delete-reply', `data-id="${r.id}"`, 'danger')
        : '';

      return `
        <div class="threadreply ${r.accepted ? 'accepted' : ''}">
          <div class="line">
            <div>${replyAuthorBadge}<small>${acceptedMark}</small></div>
            <div>${acceptBtn} ${deleteReplyBtn}</div>
          </div>
          ${renderMarkdown(r.body)}
          ${renderAttachments(r.attachments)}
        </div>
      `;
    })
    .join('');

  const ownerActions = post.canEdit
    ? `${btn('Редактировать', 'edit', `data-id="${post.id}"`)}
       ${btn('Удалить', 'delete-post', `data-id="${post.id}"`, 'danger')}`
    : '';

  const replyForm = currentUser
    ? `
      <form id="reply-form">
        <div class="field">
          <label for="reply">${post.kind === 'Вопросы' ? 'Ваш ответ' : 'Ваш комментарий'}</label>
          <textarea id="reply" name="body" required maxlength="4000"></textarea>
        </div>
        <div class="field">
          <label for="reply-files">Прикрепить скриншот или конспект (до 5 файлов, макс. 10 МБ)</label>
          <input id="reply-files" name="files" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.zip,.txt,.md">
        </div>
        <div class="line">
          <label><input name="anon" type="checkbox"> Ответить анонимно</label>
          <button class="primary">Отправить</button>
        </div>
      </form>
    `
    : `<div class="notice">Чтобы оставить ответ или проголосовать, выполните вход в профиле. ${navBtn('Профиль', 'Войти')}</div>`;

  return (
    pageHeader(post.title, `${post.kind} · ${post.board}`) +
    `<div class="wide stack">
      ${card(
        'Публикация',
        `<div class="line">${authorBadge}${tag(post.kind)}</div>
         ${renderMarkdown(post.body)}
         ${renderAttachments(post.attachments)}
         <div class="actions">
           ${btn('▲', 'vote', `data-id="${post.id}" data-value="1"`, userVote === 1 ? 'primary' : '')}
           <span class="score">${post.votes}</span>
           ${btn('▼', 'vote', `data-id="${post.id}" data-value="-1"`, userVote === -1 ? 'primary' : '')}
           ${ownerActions}
           ${btn('Пожаловаться', 'report', `data-id="${post.id}"`)}
         </div>`
      )}
      ${card(post.kind === 'Вопросы' ? 'Ответы' : 'Комментарии', repliesHtml + replyForm)}
    </div>`
  );
}

export function renderWikiView(openLesson: ActiveWikiLesson | null): string {
  const canManage = canCurrentUserManageWiki();

  if (openLesson) {
    const block = state.wiki.find((b) => b.id === openLesson.blockId);
    const section = block?.sections.find((s) => s.id === openLesson.sectionId);
    const lessonIdx = section?.lessons.findIndex((l) => l.id === openLesson.lessonId) ?? -1;
    const lesson = lessonIdx >= 0 ? section?.lessons[lessonIdx] : undefined;

    if (block && section && lesson) {
      const prevLesson = lessonIdx > 0 ? section?.lessons[lessonIdx - 1] : undefined;
      const nextLesson =
        section && lessonIdx < section.lessons.length - 1
          ? section.lessons[lessonIdx + 1]
          : undefined;

      const manageLessonBtns = canManage
        ? `${btn(
            'Редактировать урок',
            'wiki-edit-lesson',
            `data-block="${esc(block.id)}" data-section="${esc(section.id)}" data-lesson="${esc(lesson.id)}"`
          )}
          ${btn(
            'Удалить урок',
            'wiki-delete-lesson',
            `data-block="${esc(block.id)}" data-section="${esc(section.id)}" data-lesson="${esc(lesson.id)}"`,
            'danger'
          )}`
        : '';

      const pagerHtml =
        prevLesson || nextLesson
          ? `<div class="line" style="margin-top:16px">
               <div>${
                 prevLesson
                   ? btn(
                       `← ${esc(prevLesson.title)}`,
                       'wiki-open-lesson',
                       `data-block="${esc(block.id)}" data-section="${esc(section.id)}" data-lesson="${esc(prevLesson.id)}"`
                     )
                   : ''
               }</div>
               <div>${
                 nextLesson
                   ? btn(
                       `${esc(nextLesson.title)} →`,
                       'wiki-open-lesson',
                       `data-block="${esc(block.id)}" data-section="${esc(section.id)}" data-lesson="${esc(nextLesson.id)}"`
                     )
                   : ''
               }</div>
             </div>`
          : '';

      return (
        pageHeader(
          lesson.title,
          `${block.title} · ${section.title}`,
          btn('← Все курсы и уроки', 'wiki-back')
        ) +
        `<div class="wide stack">
          ${card(
            section.title,
            `<div class="line">
               <small>Автор: <b>${esc(getDisplayName(lesson.authorId))}</b> · Обновлено: ${esc(lesson.updatedAt)}</small>
               <div class="actions">${manageLessonBtns}</div>
             </div>
             ${lesson.summary ? `<div class="notice" style="margin:10px 0">${esc(lesson.summary)}</div>` : ''}
             ${renderMarkdown(lesson.body)}
             ${renderAttachments(lesson.attachments)}
             ${pagerHtml}`
          )}
        </div>`
      );
    }
  }

  const topAction = canManage
    ? btn('+ Добавить блок (курс)', 'wiki-add-block', '', 'primary')
    : '';

  if (!state.loaded) {
    return (
      pageHeader('База знаний / Wiki', 'Курсы, дисциплины и уроки факультета ИИТ', topAction) +
      `<div class="wide"><div class="card"><div class="empty">Загрузка базы знаний…</div></div></div>`
    );
  }

  const blocksHtml = !state.wiki.length
    ? `<div class="card"><div class="empty">В базе знаний пока нет учебных блоков.</div></div>`
    : state.wiki
        .map((block) => {
          const blockControls = canManage
            ? `<div class="actions">
                 ${btn('+ Раздел (предмет)', 'wiki-add-section', `data-block="${esc(block.id)}"`, 'primary')}
                 ${btn('✎', 'wiki-edit-block', `data-block="${esc(block.id)}" title="Редактировать блок"`)}
                 ${btn('✕', 'wiki-delete-block', `data-block="${esc(block.id)}" title="Удалить блок"`, 'danger')}
               </div>`
            : '';

          const sectionsHtml = !block.sections.length
            ? '<div class="empty">В этом блоке пока нет предметов.</div>'
            : block.sections
                .map((sec) => {
                  const sectionControls = canManage
                    ? `<div class="actions" style="margin:10px 0">
                         ${btn(
                           '+ Добавить урок',
                           'wiki-add-lesson',
                           `data-block="${esc(block.id)}" data-section="${esc(sec.id)}"`,
                           'primary'
                         )}
                         ${btn(
                           'Изменить предмет',
                           'wiki-edit-section',
                           `data-block="${esc(block.id)}" data-section="${esc(sec.id)}"`
                         )}
                         ${btn(
                           'Удалить предмет',
                           'wiki-delete-section',
                           `data-block="${esc(block.id)}" data-section="${esc(sec.id)}"`,
                           'danger'
                         )}
                       </div>`
                    : '';

                  const lessonsHtml = !sec.lessons.length
                    ? '<div class="empty" style="padding:14px">Уроки по этому предмету пока не добавлены.</div>'
                    : sec.lessons
                        .map((les, idx) => {
                          const attCount = les.attachments?.length || 0;
                          const lessonEditBtns = canManage
                            ? `<div class="actions">
                                 ${btn(
                                   '✎',
                                   'wiki-edit-lesson',
                                   `data-block="${esc(block.id)}" data-section="${esc(sec.id)}" data-lesson="${esc(les.id)}" title="Редактировать урок"`
                                 )}
                                 ${btn(
                                   '✕',
                                   'wiki-delete-lesson',
                                   `data-block="${esc(block.id)}" data-section="${esc(sec.id)}" data-lesson="${esc(les.id)}" title="Удалить урок"`,
                                   'danger'
                                 )}
                               </div>`
                            : '';

                          return `
                            <div class="wiki-lesson-row">
                              <div class="wiki-lesson-main" role="button" tabindex="0" data-act="wiki-open-lesson" data-block="${esc(block.id)}" data-section="${esc(sec.id)}" data-lesson="${esc(les.id)}">
                                <div class="line">
                                  <b>${idx + 1}. ${esc(les.title)}</b>
                                  <div class="tags" style="margin:0">
                                    ${attCount ? tag(`📎 ${attCount}`) : ''}
                                    <small>${esc(les.updatedAt)}</small>
                                  </div>
                                </div>
                                ${les.summary ? `<small>${esc(les.summary)}</small>` : ''}
                              </div>
                              ${lessonEditBtns}
                            </div>
                          `;
                        })
                        .join('');

                  return `
                    <details class="threadreply wiki-section" open>
                      <summary class="wiki-section-head">
                        <span><b>${esc(sec.title)}</b> <small>(${sec.lessons.length} ур.)</small></span>
                      </summary>
                      ${sec.description ? `<p class="muted">${esc(sec.description)}</p>` : ''}
                      ${sectionControls}
                      <div class="wiki-lessons-list">${lessonsHtml}</div>
                    </details>
                  `;
                })
                .join('');

          return card(
            block.title,
            `${block.description ? `<p class="muted" style="margin-bottom:10px">${esc(block.description)}</p>` : ''}${sectionsHtml}`,
            blockControls
          );
        })
        .join('');

  return (
    pageHeader(
      'База знаний / Wiki',
      'Учебные блоки по курсам, дисциплины и структурированные уроки',
      topAction
    ) + `<div class="wide stack">${blocksHtml}</div>`
  );
}

export function renderSoftwareView(): string {
  const tools: [string, string][] = [
    ['Visual Studio Code', 'Основной редактор кода с поддержкой TypeScript, ESLint и Docker'],
    ['Git', 'Система контроля версий для командной разработки'],
    ['Docker', 'Контейнеризация баз данных и сервисов для лабораторных работ'],
    ['PostgreSQL', 'Реляционная база данных для учебных и проектных задач'],
    ['Node.js', 'Среда выполнения JavaScript и TypeScript'],
  ];

  const toolsHtml = tools
    .map(([name, desc]) => `<div class="threadreply"><b>${name}</b><p class="muted">${desc}</p></div>`)
    .join('');

  return (
    pageHeader('Инструменты разработчика', 'Каталог программ и утилит для учебного процесса') +
    `<div class="wide stack">
      ${card('Каталог ПО', toolsHtml)}
      ${card(
        'API v1',
        `<pre>GET  /api/v1/posts?sort=top&page=1&limit=10\nPOST /api/v1/auth/login\nPOST /api/v1/upload\nPOST /api/v1/wiki/blocks</pre>
         <p class="muted">Базовые эндпоинты REST API с авторизацией, пагинацией, уведомлениями и базой знаний.</p>`
      )}
    </div>`
  );
}

export function renderProfileView(): string {
  const u = getCurrentUser();

  if (u) {
    const userPostsCount = getVisiblePosts().filter((p) => p.isAuthor).length;
    const canModerate = u.role === 'moderator' || u.role === 'admin';

    return (
      pageHeader('Профиль', 'Учётная запись студента и права доступа') +
      `<div class="wide stack">
        ${card(
          u.name,
          `<div class="metrics">
             <div class="metric"><small>Группа</small><div>${esc(u.group)}</div></div>
             <div class="metric"><small>Репутация</small><div class="big">${u.rep}</div></div>
             <div class="metric"><small>Публикации</small><div class="big">${userPostsCount}</div></div>
           </div>
           <p>${u.verified ? '<b class="good">Статус студента подтверждён</b>' : 'Статус студента не подтверждён'}</p>
           <p>Роль: <b>${roleLabel(u.role)}</b></p>
           <div class="actions">
             ${u.verified ? '' : btn('Подтвердить статус студента', 'verify', '', 'primary')}
             ${btn('Выйти из аккаунта', 'logout')}
           </div>`
        )}
        ${
          canModerate
            ? card(
                u.role === 'admin' ? 'Администрирование и модерация' : 'Модерация и Wiki',
                `<div class="actions">
                   ${navBtn('Модерация', u.role === 'admin' ? 'Открыть панель администратора' : 'Открыть панель модерации')}
                   ${navBtn('Wiki', 'Управление базой знаний Wiki')}
                 </div>`
              )
            : ''
        }
      </div>`
    );
  }

  return (
    pageHeader('Вход и регистрация', 'Авторизация на портале факультета ИИТ') +
    `<div class="wide stack">
      ${card(
        'Вход в аккаунт',
        `<form id="login-form">
           <div class="field">
             <label for="login-name">Никнейм</label>
             <input id="login-name" name="name" required maxlength="30" placeholder="CodeStudent">
           </div>
           <div class="field">
             <label for="login-pass">Пароль</label>
             <input id="login-pass" name="password" type="password" required maxlength="100" placeholder="••••••">
           </div>
           <button class="primary">Войти</button>
         </form>
         <div class="notice" style="margin-top:12px">
           Тестовые аккаунты: <b>CodeStudent</b> (пароль <code>123456</code>), модератор <b>BoardMod</b> (<code>mod12345</code>), администратор <b>AdminIIT</b> (<code>admin123</code>).
         </div>`
      )}
      ${card(
        'Регистрация нового студента',
        `<form id="signup-form">
           <div class="field">
             <label for="signup-name">Никнейм</label>
             <input id="signup-name" name="name" required minlength="2" maxlength="30" placeholder="StudentIIT">
           </div>
           <div class="field">
             <label for="signup-group">Учебная группа</label>
             <input id="signup-group" name="group" required minlength="2" maxlength="30" placeholder="ПрИ-11">
           </div>
           <div class="field">
             <label for="signup-pass">Пароль (от 6 символов)</label>
             <input id="signup-pass" name="password" type="password" required minlength="6" maxlength="100" placeholder="Минимум 6 символов">
           </div>
           <button class="primary">Зарегистрироваться</button>
         </form>`
      )}
    </div>`
  );
}

export function renderModerationView(): string {
  const u = getCurrentUser();
  const canModerate = u?.role === 'moderator' || u?.role === 'admin';

  if (!canModerate) {
    return (
      pageHeader('Модерация', 'Доступ ограничен') +
      `<div class="wide">${card('Нет доступа', `<p>Этот раздел доступен только модераторам и администраторам.</p>${navBtn('Профиль', 'Перейти в профиль')}`)}</div>`
    );
  }

  const reportsHtml = !state.reports.length
    ? '<div class="empty">Активных жалоб нет.</div>'
    : state.reports
        .map((r) => {
          const postTitle = esc(
            state.posts.find((p) => p.id === r.post)?.title || 'Скрытая или удалённая публикация'
          );
          const actions = r.done
            ? '<small>Обработано</small>'
            : `${btn('Скрыть публикацию', 'hide', `data-id="${r.id}"`, 'danger')} ${btn('Отклонить жалобу', 'dismiss', `data-id="${r.id}"`)}`;
          return `<div class="threadreply"><b>${postTitle}</b><p>${esc(r.reason)}</p>${actions}</div>`;
        })
        .join('');

  const adminUsersCard =
    u?.role === 'admin'
      ? card(
          'Управление пользователями и ролями',
          state.users
            .map((usr) => {
              const roleSelect = `
                <select data-role-user="${esc(usr.id)}" aria-label="Роль ${esc(usr.name)}">
                  <option value="student" ${usr.role === 'student' ? 'selected' : ''}>Студент</option>
                  <option value="moderator" ${usr.role === 'moderator' ? 'selected' : ''}>Модератор</option>
                  <option value="admin" ${usr.role === 'admin' ? 'selected' : ''}>Администратор</option>
                </select>
              `;
              const verifyBtn = btn(
                usr.verified ? 'Снять статус' : 'Подтвердить',
                'admin-verify',
                `data-user="${esc(usr.id)}"`
              );
              return `
                <div class="threadreply">
                  <div class="line">
                    <div>
                      <b>${esc(usr.name)}</b> <small>(${esc(usr.group)})</small>
                      <div><small>${usr.verified ? '<span class="good">Подтверждён</span>' : 'Не подтверждён'} · Репутация: ${usr.rep}</small></div>
                    </div>
                    <div class="actions">${roleSelect} ${verifyBtn}</div>
                  </div>
                </div>
              `;
            })
            .join('')
        )
      : '';

  return (
    pageHeader(
      u?.role === 'admin' ? 'Панель администратора' : 'Модерация',
      'Обработка жалоб и управление правами пользователей'
    ) +
    `<div class="wide stack">
      ${card('Жалобы', reportsHtml)}
      ${adminUsersCard}
    </div>`
  );
}

export function renderNotificationsView(): string {
  const u = getCurrentUser();
  if (!u) {
    return (
      pageHeader('Уведомления', 'События и ответы на ваши публикации') +
      `<div class="wide">${card('Требуется вход', `<p>Войдите в аккаунт, чтобы получать и просматривать уведомления.</p>${navBtn('Профиль', 'Войти')}`)}</div>`
    );
  }

  const unread = getUnreadCount();
  const headerActions = state.notifications.length
    ? `<div class="actions">
         ${unread ? btn('Прочитать все', 'read-notifications') : ''}
         ${btn('Очистить', 'clear-notifications')}
       </div>`
    : '';

  const itemsHtml = state.notifications.length
    ? state.notifications
        .map(
          (n) => `
            <div class="threadreply ${n.read ? '' : 'notif-unread'}">
              <div class="line">
                <div>
                  <div>${n.read ? esc(n.text) : `<b>${esc(n.text)}</b>`}</div>
                  <small>${esc(n.createdAt)}</small>
                </div>
                <div class="actions">
                  ${n.postId ? btn('Открыть тему', 'open-notif', `data-id="${n.id}" data-post="${n.postId}"`) : ''}
                </div>
              </div>
            </div>
          `
        )
        .join('')
    : '<div class="empty">Новых уведомлений пока нет.</div>';

  return (
    pageHeader('Уведомления', 'Серверные оповещения об ответах, решениях и правах доступа') +
    `<div class="wide">${card('Уведомления', itemsHtml, headerActions)}</div>`
  );
}

export function renderSearchView(query: string): string {
  const q = query.toLowerCase();
  const matchedPosts = sortAndFilterPosts(
    getVisiblePosts().filter((p) =>
      [p.title, p.body, p.board, p.kind].join(' ').toLowerCase().includes(q)
    ),
    'new'
  );

  const matchedLessons: { block: WikiBlock; section: WikiSection; lesson: WikiLesson }[] = [];
  for (const block of state.wiki) {
    for (const section of block.sections) {
      for (const lesson of section.lessons) {
        if (
          [block.title, section.title, lesson.title, lesson.summary, lesson.body]
            .join(' ')
            .toLowerCase()
            .includes(q)
        ) {
          matchedLessons.push({ block, section, lesson });
        }
      }
    }
  }

  const wikiResultsHtml = matchedLessons.length
    ? card(
        'Найденные уроки в Wiki',
        matchedLessons
          .map(
            ({ block, section, lesson }) => `
              <div class="wiki-lesson-row">
                <div class="wiki-lesson-main" role="button" tabindex="0" data-act="wiki-open-lesson" data-block="${esc(block.id)}" data-section="${esc(section.id)}" data-lesson="${esc(lesson.id)}">
                  <div class="line">
                    <b>${esc(lesson.title)}</b>
                    ${tag(`${block.title} · ${section.title}`)}
                  </div>
                  ${lesson.summary ? `<small>${esc(lesson.summary)}</small>` : ''}
                </div>
              </div>
            `
          )
          .join('')
      )
    : '';

  return (
    pageHeader('Поиск', `Результаты по запросу: «${query}»`) +
    `<div class="wide stack">
      ${wikiResultsHtml}
      ${card('Найденные публикации', renderPostList(matchedPosts))}
    </div>`
  );
}

// --- Модальные окна для публикаций ---

export function getCreateModalHtml(activePage: string): string {
  const kindOptions = KINDS.map(
    (k) => `<option ${k === activePage ? 'selected' : ''}>${k}</option>`
  ).join('');
  const boardOptions = state.boards.map((b) => `<option>${b}</option>`).join('');

  return `
    <div class="line">
      <h2>Новая публикация</h2>
      ${btn('×', 'close')}
    </div>
    <form id="create-form">
      <div class="field">
        <label>Тип публикации</label>
        <select name="kind">${kindOptions}</select>
      </div>
      <div class="field">
        <label>Раздел (борда)</label>
        <select name="board">${boardOptions}</select>
      </div>
      <div class="field">
        <label>Заголовок</label>
        <input name="title" required maxlength="120">
      </div>
      <div class="field">
        <label>Текст или описание материала (поддерживается Markdown и \`\`\`код\`\`\`)</label>
        <textarea name="body" required maxlength="8000"></textarea>
      </div>
      <div class="field">
        <label>Вложения (PNG, JPG, WEBP, GIF, PDF, ZIP, TXT, MD — до 5 файлов)</label>
        <input name="files" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.zip,.txt,.md">
      </div>
      <label><input name="anon" type="checkbox"> Опубликовать анонимно (с уникальным ID в треде)</label>
      <p><button class="primary">Опубликовать</button></p>
    </form>
  `;
}

export function getEditModalHtml(post: Post): string {
  const kindOptions = KINDS.map(
    (k) => `<option ${k === post.kind ? 'selected' : ''}>${k}</option>`
  ).join('');
  const boardOptions = state.boards
    .map((b) => `<option ${b === post.board ? 'selected' : ''}>${b}</option>`)
    .join('');

  const existingFilesHtml = post.attachments?.length
    ? `<div class="field">
         <label>Текущие вложения (снимите галочку, чтобы удалить файл)</label>
         ${post.attachments
           .map(
             (att) => `
               <label class="line" style="justify-content:flex-start">
                 <input type="checkbox" name="keepAtt" value="${esc(att.id)}" checked>
                 <span>${esc(att.name)} <small>(${formatFileSize(att.size)})</small></span>
               </label>
             `
           )
           .join('')}
       </div>`
    : '';

  return `
    <div class="line">
      <h2>Редактировать публикацию</h2>
      ${btn('×', 'close')}
    </div>
    <form id="edit-form" data-id="${post.id}">
      <div class="field">
        <label>Тип публикации</label>
        <select name="kind">${kindOptions}</select>
      </div>
      <div class="field">
        <label>Раздел (борда)</label>
        <select name="board">${boardOptions}</select>
      </div>
      <div class="field">
        <label>Заголовок</label>
        <input name="title" value="${esc(post.title)}" required maxlength="120">
      </div>
      <div class="field">
        <label>Текст или описание материала</label>
        <textarea name="body" required maxlength="8000">${esc(post.body)}</textarea>
      </div>
      ${existingFilesHtml}
      <div class="field">
        <label>Добавить новые файлы</label>
        <input name="files" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.zip,.txt,.md">
      </div>
      <p><button class="primary">Сохранить изменения</button></p>
    </form>
  `;
}

export function getReportModalHtml(postId: number): string {
  return `
    <div class="line">
      <h2>Отправить жалобу</h2>
      ${btn('×', 'close')}
    </div>
    <form id="report-form" data-post="${postId}">
      <div class="field">
        <label>Причина обращения</label>
        <textarea name="reason" required maxlength="500"></textarea>
      </div>
      <button class="primary">Отправить</button>
    </form>
  `;
}

// --- Модальные окна для управления Wiki (модераторы и админы) ---

export function getWikiBlockModalHtml(block?: WikiBlock): string {
  return `
    <div class="line">
      <h2>${block ? 'Редактировать блок Wiki' : 'Новый блок Wiki'}</h2>
      ${btn('×', 'close')}
    </div>
    <form id="wiki-block-form" data-block="${esc(block?.id || '')}">
      <div class="field">
        <label>Название блока (например, «1 курс» или «2 курс»)</label>
        <input name="title" value="${esc(block?.title || '')}" required maxlength="80" placeholder="3 курс">
      </div>
      <div class="field">
        <label>Краткое описание блока</label>
        <input name="description" value="${esc(block?.description || '')}" maxlength="300" placeholder="Дисциплины третьего года обучения">
      </div>
      <button class="primary">${block ? 'Сохранить' : 'Создать блок'}</button>
    </form>
  `;
}

export function getWikiSectionModalHtml(blockId: string, section?: WikiSection): string {
  return `
    <div class="line">
      <h2>${section ? 'Редактировать раздел (предмет)' : 'Новый раздел (предмет)'}</h2>
      ${btn('×', 'close')}
    </div>
    <form id="wiki-section-form" data-block="${esc(blockId)}" data-section="${esc(section?.id || '')}">
      <div class="field">
        <label>Название предмета (например, «Английский язык» или «Линейная алгебра»)</label>
        <input name="title" value="${esc(section?.title || '')}" required maxlength="100" placeholder="Английский язык">
      </div>
      <div class="field">
        <label>Описание предмета</label>
        <input name="description" value="${esc(section?.description || '')}" maxlength="300" placeholder="Грамматика, лексика и практика перевода">
      </div>
      <button class="primary">${section ? 'Сохранить' : 'Создать раздел'}</button>
    </form>
  `;
}

export function getWikiLessonModalHtml(
  blockId: string,
  sectionId: string,
  lesson?: WikiLesson
): string {
  const existingFilesHtml = lesson?.attachments?.length
    ? `<div class="field">
         <label>Текущие файлы урока (снимите галочку, чтобы удалить)</label>
         ${lesson.attachments
           .map(
             (att) => `
               <label class="line" style="justify-content:flex-start">
                 <input type="checkbox" name="keepAtt" value="${esc(att.id)}" checked>
                 <span>${esc(att.name)} <small>(${formatFileSize(att.size)})</small></span>
               </label>
             `
           )
           .join('')}
       </div>`
    : '';

  return `
    <div class="line">
      <h2>${lesson ? 'Редактировать урок' : 'Новый урок'}</h2>
      ${btn('×', 'close')}
    </div>
    <form id="wiki-lesson-form" data-block="${esc(blockId)}" data-section="${esc(sectionId)}" data-lesson="${esc(lesson?.id || '')}">
      <div class="field">
        <label>Заголовок урока</label>
        <input name="title" value="${esc(lesson?.title || '')}" required maxlength="140" placeholder="Урок 1. Введение в предмет">
      </div>
      <div class="field">
        <label>Краткое описание (отображается в списке уроков)</label>
        <input name="summary" value="${esc(lesson?.summary || '')}" maxlength="260" placeholder="Основные определения и разбор примеров">
      </div>
      <div class="field">
        <label>Содержание урока (Markdown: # Заголовок, **жирный**, *курсив*, списки, \`\`\`код\`\`\`)</label>
        <textarea name="body" required maxlength="25000" style="min-height:170px">${esc(lesson?.body || '')}</textarea>
      </div>
      ${existingFilesHtml}
      <div class="field">
        <label>Прикрепить конспект или презентацию (PDF, PNG, JPG, ZIP, MD — до 5 файлов)</label>
        <input name="files" type="file" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.zip,.txt,.md">
      </div>
      <button class="primary">${lesson ? 'Сохранить урок' : 'Опубликовать урок'}</button>
    </form>
  `;
}