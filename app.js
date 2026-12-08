"use strict";
const kinds = ['Борды', 'Вопросы', 'Статьи', 'Материалы', 'Проекты'];
const boards = ['/b/', '/dev/', '/math/', '/study/', '/fresh/', '/linux/', '/ideas/', '/ai/', '/sec/', '/career/', '/memes/'];
const seed = { users: [{ id: 'me', name: 'CodeStudent', group: 'ПрИ-11', verified: true, role: 'student', rep: 80 }, { id: 'alex', name: 'AlexDev', group: 'ПрИ-21', verified: true, role: 'student', rep: 245 }, { id: 'mod', name: 'BoardMod', group: 'ИИТ', verified: true, role: 'moderator', rep: 120 }], current: 'me', posts: [{ id: 1, kind: 'Борды', board: '/study/', title: 'Подготовка к сессии', body: 'Разбираем билеты по матанализу и линейной алгебре. Делитесь вопросами и полезными конспектами.', author: 'alex', anonymous: false, votes: 18, replies: [{ id: 11, author: 'me', body: 'Начнём с пределов и производных.' }] }, { id: 2, kind: 'Проекты', board: '/dev/', title: 'AI Challenge — поиск команды', body: 'Ищем участников для учебного хакатона. Проектная доска включена только для демонстрации.', author: 'alex', anonymous: false, votes: 12, replies: [] }, { id: 3, kind: 'Материалы', board: '/math/', title: 'Конспекты по линейной алгебре', body: 'Демонстрационная карточка материала: матрицы, определители и системы линейных уравнений. Реальные файлы не загружены.', author: 'me', anonymous: false, votes: 9, replies: [] }, { id: 4, kind: 'Вопросы', board: '/dev/', title: 'Как настроить Docker и PostgreSQL для лаб?', body: 'Как организовать локальную базу данных для учебного проекта?', author: 'alex', anonymous: false, votes: 24, replies: [{ id: 41, author: 'me', body: 'Для начала можно использовать Docker Compose с контейнером PostgreSQL и отдельным томом данных.', accepted: true }] }, { id: 5, kind: 'Вопросы', board: '/math/', title: 'Вопросы к коллоквиуму по алгебре', body: 'Как вычислять собственные значения матрицы?', author: 'alex', anonymous: true, votes: 6, replies: [] }, { id: 6, kind: 'Статьи', board: '/dev/', title: 'Git: от первого коммита до pull request', body: 'Учебный план: создаём репозиторий, используем ветки, коммиты и обсуждаем изменения перед объединением.', author: 'me', anonymous: false, votes: 15, replies: [] }], votes: {}, messages: [{ from: 'alex', to: 'me', body: 'Привет! Есть конспект по линейной алгебре?' }], notes: ['Добро пожаловать в тестовую ИИТ БОРДУ.', 'AlexDev отправил демонстрационное сообщение.'], reports: [], theme: 'light' };
const KEY = 'iit-board-throwaway-v1';
let s;
try {
    s = JSON.parse(localStorage.getItem(KEY) || 'null') || structuredClone(seed);
}
catch {
    s = structuredClone(seed);
}
let page = 'Главная', board = 'Все', filter = 'Все', query = '', openPost = 0, peer = 'alex';
const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const mc = document.querySelector('#modal-content');
const me = () => s.users.find(u => u.id === s.current);
const user = (id) => s.users.find(u => u.id === id);
const displayName = (id) => user(id)?.name || 'Гость';
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const save = () => localStorage.setItem(KEY, JSON.stringify(s));
const btn = (label, action, extra = '', cls = '') => `<button class="${cls}" data-act="${action}" ${extra}>${label}</button>`;
const navbtn = (p, label = p) => `<button data-nav="${esc(p)}">${esc(label)}</button>`;
const note = (t) => { s.notes.unshift(t); save(); };
function go(p) { page = p; openPost = 0; query = ''; filter = 'Все'; board = 'Все'; document.querySelector('#search').value = ''; render(); window.scrollTo(0, 0); }
function title(t, d, create = false) { return `<div class="topline"><div><div class="eyebrow">IIT BOARD / DEMO</div><h1>${esc(t)}</h1><span class="muted">${esc(d)}</span></div>${create ? btn('+ Создать публикацию', 'create', '', 'primary') : ''}</div>`; }
function card(t, body, tail = '') { return `<section class="card"><div class="cardhead"><h2>${esc(t)}</h2>${tail}</div>${body}</section>`; }
function visible() { return s.posts.filter(p => !p.hidden); }
function tag(t) { return `<span class="tag">${esc(t)}</span>`; }
function postRow(p) { return `<article class="post"><span class="avatar">${p.kind === 'Вопросы' ? '?' : p.kind === 'Статьи' ? '¶' : p.kind === 'Материалы' ? '▤' : p.kind === 'Проекты' ? '◇' : '#'}</span><div><div class="line"><h3 data-act="open" data-id="${p.id}" tabindex="0" role="button">${esc(p.title)}</h3><small>${p.votes}</small></div><small>${esc(p.body.slice(0, 105))}${p.body.length > 105 ? '…' : ''}</small><div class="tags">${tag(p.kind)}${tag(p.board)}${p.replies.some(r => r.accepted) ? '<span class="tag" style="color:var(--good)">Решено</span>' : ''}<small>${p.replies.length} ответов</small></div></div></article>`; }
function list(ps) { return ps.length ? ps.map(postRow).join('') : '<div class="empty">Пока ничего нет.</div>'; }
function home() { const ps = visible().filter(p => filter === 'Все' || p.kind === filter); return title('Главная', 'Студенческое сообщество Института информационных технологий', true) + `<div class="grid"><div class="stack">${card('Студенческие темы', `<div class="filters">${['Все', ...kinds].map(k => btn(esc(k), 'filter', `data-value="${k}"`, filter === k ? 'active' : '')).join('')}</div>${list(ps)}`)}</div><div class="stack">${card('Ресурсы для учёбы', ['Линейная алгебра', 'Аналитическая геометрия', 'Математический анализ'].map(x => `<button class="tile" data-nav="Материалы">▤ &nbsp;${x}</button>`).join(''), navbtn('Материалы', 'Все'))}${card('Полезные', navbtn('Борды', 'Борды') + ' ' + navbtn('Вопросы', 'Вопросы') + '<p>' + navbtn('Статьи') + ' ' + navbtn('Материалы', 'Библиотека') + ' ' + navbtn('Wiki', 'База знаний') + '</p>')}${card('Топ активных', s.users.slice().sort((a, b) => b.rep - a.rep).map(u => `<div class="line" style="margin:9px 0"><span>${esc(u.name)}</span><b class="score">${u.rep}</b></div>`).join(''))}</div><div class="stack">${card('Инструменты разработчика', '<pre>async function getBoards() {\n  const res = await fetch(\'/api/v1/boards\');\n  return res.json();\n}</pre><small>Демо REST API доступен при запуске через Node.js. Данные API — исходные примеры.</small><p><button class="tile" data-nav="Инструменты">Каталог ПО и инструменты</button></p>')}${card('Сообщество', `<button class="tile" data-nav="Сообщения">✉ &nbsp;Личные сообщения</button><button class="tile" data-nav="Проекты">◇ &nbsp;Студенческие проекты (демо)</button><button class="tile" data-nav="Уведомления">♢ &nbsp;Уведомления</button>`)}${card('О прототипе', '<div class="notice">Все данные хранятся в этом браузере. Данные и роли условные, сервер и ИИ не подключены.</div>')}</div></div>`; }
function feed() { let ps = visible().filter(p => p.kind === page && (board === 'Все' || p.board === board)); return title(page, page === 'Проекты' ? 'Экспериментальный раздел, отложен для основной версии' : 'Публикации сообщества', true) + `<div class="wide">${card(page, `<div class="filters">${['Все', ...boards].map(b => btn(esc(b), 'board', `data-value="${b}"`, board === b ? 'active' : '')).join('')}</div>${list(ps)}`)}</div>`; }
function detail(p) { const v = s.votes[`${s.current}:${p.id}`] || 0; return title(p.title, p.kind + ' · ' + p.board) + `<div class="wide stack">${card('Публикация', `<div class="line"><small>${p.anonymous ? 'Аноним' : esc(displayName(p.author))}</small>${tag(p.kind)}</div><p class="subtext">${esc(p.body)}</p><div class="actions">${btn('▲', 'vote', `data-id="${p.id}" data-value="1"`, v === 1 ? 'primary' : '')}<span class="score">${p.votes}</span>${btn('▼', 'vote', `data-id="${p.id}" data-value="-1"`, v === -1 ? 'primary' : '')}${btn('Пожаловаться', 'report', `data-id="${p.id}"`)}</div>`)}${card(p.kind === 'Вопросы' ? 'Ответы' : 'Комментарии', p.replies.map(r => `<div class="threadreply ${r.accepted ? 'accepted' : ''}"><small>${esc(displayName(r.author))}${r.accepted ? ' · <b class="good">Принятый ответ</b>' : ''}</small><p class="subtext">${esc(r.body)}</p>${p.kind === 'Вопросы' && p.author === s.current && !r.accepted ? btn('Принять ответ', 'accept', `data-id="${r.id}"`) : ''}</div>`).join('') + `<form id="reply-form"><div class="field"><label for="reply">${p.kind === 'Вопросы' ? 'Ваш ответ' : 'Ваш комментарий'}</label><textarea id="reply" name="body" required maxlength="4000"></textarea></div><button class="primary">Отправить</button></form>`)}</div>`; }
function profile() { const u = me(); return title('Профиль', 'Локальная демонстрация учётных записей') + `<div class="wide stack">${card(u ? u.name : 'Гость', u ? `<div class="metrics"><div class="metric"><small>Группа</small><div>${esc(u.group)}</div></div><div class="metric"><small>Репутация</small><div class="big">${u.rep}</div></div><div class="metric"><small>Публикации</small><div class="big">${visible().filter(p => p.author === u.id && !p.anonymous).length}</div></div></div><p>${u.verified ? '<b class="good">Студент подтверждён (демо)</b>' : 'Студент не подтверждён'}</p><p>Роль: ${u.role === 'moderator' ? 'Модератор' : 'Студент'}</p>${u.verified ? '' : btn('Имитировать подтверждение', 'verify', '', 'primary')} ${btn('Выйти', 'logout')}` : '<p>Войдите в демонстрационный аккаунт или создайте новый.</p>')}${card('Вход и регистрация', `<div class="notice">Без паролей и реальной проверки. Переключение аккаунтов предназначено только для тестирования.</div><div class="field"><label>Демо-аккаунты</label>${s.users.map(x => btn(esc(x.name) + (x.role === 'moderator' ? ' · модератор' : ''), 'login', `data-value="${esc(x.id)}"`)).join('')}</div><form id="signup-form"><div class="field"><label for="username">Никнейм</label><input id="username" name="name" required maxlength="30" placeholder="TestStudent"></div><div class="field"><label for="group">Группа</label><input id="group" name="group" required maxlength="30" placeholder="ПрИ-11"></div><button class="primary">Создать тестовый аккаунт</button></form>`)}${card('Модерация', navbtn('Модерация', 'Открыть панель'))}</div>`; }
function messages() { const u = me(); if (!u)
    return title('Сообщения', 'Требуется вход') + navbtn('Профиль', 'Войти'); const others = s.users.filter(x => x.id !== u.id); if (!others.some(x => x.id === peer))
    peer = others[0]?.id || ''; const msgs = s.messages.filter(m => (m.from === u.id && m.to === peer) || (m.from === peer && m.to === u.id)); return title('Личные сообщения', 'Демонстрационный диалог на одном устройстве') + `<div class="split">${card('Контакты', others.map(x => `<button class="tile ${peer === x.id ? 'score' : ''}" data-act="peer" data-value="${esc(x.id)}">◎ ${esc(x.name)}</button>`).join(''))}${card(displayName(peer), msgs.map(m => `<div class="bubble ${m.from === u.id ? 'mine' : ''}"><small style="color:inherit">${esc(displayName(m.from))}</small><br>${esc(m.body)}</div>`).join('') + `<form id="msg-form"><div class="field"><textarea name="body" aria-label="Сообщение" required maxlength="2000" placeholder="Сообщение…"></textarea></div><button class="primary">Отправить</button></form>`)}</div>`; }
function moderation() { return title('Модерация', 'Демонстрация обработки жалоб') + `<div class="wide">${card('Жалобы', me()?.role !== 'moderator' ? '<p>Откройте профиль и выберите аккаунт BoardMod.</p>' + navbtn('Профиль') : s.reports.length ? s.reports.map(r => `<div class="threadreply"><b>${esc(s.posts.find(p => p.id === r.post)?.title)}</b><p>${esc(r.reason)}</p>${r.done ? '<small>Обработано</small>' : btn('Скрыть публикацию', 'hide', `data-id="${r.id}"`, 'danger') + ' ' + btn('Отклонить жалобу', 'dismiss', `data-id="${r.id}"`)}</div>`).join('') : '<div class="empty">Нет жалоб.</div>')}</div>`; }
function wiki() { return title('База знаний / Wiki', 'Демонстрационное дерево дисциплин и связанных материалов') + `<div class="wide stack">${card('1 курс', ['Линейная алгебра', 'Аналитическая геометрия', 'Математический анализ', 'Программирование'].map((subject, i) => `<details class="threadreply"><summary><b>${subject}</b></summary><p>${['Матрицы · Определители · Системы уравнений', 'Векторы · Прямые · Плоскости', 'Пределы · Производные · Интегралы', 'Типы данных · Алгоритмы · Git'][i]}</p><button data-nav="Материалы">Учебные материалы</button> <button data-nav="Вопросы">Вопросы сообщества</button></details>`).join(''))}${card('2–4 курс', '<div class="empty">Дерево дисциплин заполнится после получения учебного плана.</div>')}</div>`; }
function software() { return title('Инструменты разработчика', 'Каталог программ для учебного процесса') + `<div class="wide stack">${card('Каталог ПО', [['Visual Studio Code', 'Редактор кода'], ['Git', 'Контроль версий'], ['Docker', 'Контейнеризация'], ['PostgreSQL', 'База данных'], ['Node.js', 'Среда выполнения JavaScript']].map(([n, d]) => `<div class="threadreply"><b>${n}</b><p class="muted">${d}</p></div>`).join(''))}${card('API v1', '<pre>GET /api/v1/boards\nGET /api/v1/threads/:id</pre><p class="muted">При запуске через локальный сервер возвращают JSON с начальными демонстрационными данными. SSE и общая база не подключены.</p>')}</div>`; }
function render() { document.body.classList.toggle('dark', s.theme === 'dark'); document.querySelector('#theme').textContent = s.theme === 'dark' ? '☀' : '☾'; document.querySelector('#count').textContent = String(s.notes.length || ''); document.querySelector('#nav').innerHTML = ['Главная', 'Борды', 'Вопросы', 'Статьи', 'Материалы', 'Wiki', 'Сообщения'].map(p => `<button data-nav="${p}" class="${page === p && !openPost && !query ? 'active' : ''}">${p}</button>`).join(''); if (query) {
    app.innerHTML = title('Поиск', `Запрос: ${query}`) + `<div class="wide">${card('Результаты', list(visible().filter(p => [p.title, p.body, p.board, p.kind].join(' ').toLowerCase().includes(query.toLowerCase()))))}</div>`;
    return;
} const p = s.posts.find(p => p.id === openPost && !p.hidden); app.innerHTML = p ? detail(p) : page === 'Главная' ? home() : kinds.includes(page) ? feed() : page === 'Wiki' ? wiki() : page === 'Инструменты' ? software() : page === 'Профиль' ? profile() : page === 'Сообщения' ? messages() : page === 'Модерация' ? moderation() : title('Уведомления', 'Локальные события') + `<div class="wide">${card('Уведомления', s.notes.map(x => `<div class="threadreply">${esc(x)}</div>`).join('') || '<div class="empty">Нет уведомлений.</div>', btn('Очистить', 'clear'))}</div>`; }
function requireUser() { if (!me()) {
    go('Профиль');
    return false;
} if (!me().verified) {
    alert('Для этого действия подтвердите тестовый статус в профиле.');
    go('Профиль');
    return false;
} return true; }
function showModal(html) { mc.innerHTML = html; modal.showModal(); }
function create() { if (!requireUser())
    return; showModal(`<div class="line"><h2>Новая публикация</h2>${btn('×', 'close')}</div><form id="create-form"><div class="field"><label>Тип</label><select name="kind">${kinds.map(k => `<option ${k === page ? 'selected' : ''}>${k}</option>`).join('')}</select></div><div class="field"><label>Борда</label><select name="board">${boards.map(b => `<option>${b}</option>`).join('')}</select></div><div class="field"><label>Заголовок</label><input name="title" required maxlength="120"></div><div class="field"><label>Текст / описание материала</label><textarea name="body" required maxlength="8000"></textarea></div><label><input name="anon" type="checkbox"> Анонимно (демо)</label><p><button class="primary">Опубликовать</button></p></form>`); }
document.addEventListener('click', e => { const el = e.target.closest('[data-act],[data-nav],#theme'); if (!el)
    return; if (el.id === 'theme') {
    s.theme = s.theme === 'dark' ? 'light' : 'dark';
    save();
    render();
    return;
} if (el.dataset.nav) {
    go(el.dataset.nav);
    return;
} const a = el.dataset.act, id = Number(el.dataset.id), val = el.dataset.value || ''; const p = s.posts.find(x => x.id === id); switch (a) {
    case 'open':
        openPost = id;
        query = '';
        document.querySelector('#search').value = '';
        render();
        window.scrollTo(0, 0);
        return;
    case 'filter':
        filter = val;
        break;
    case 'board':
        board = val;
        break;
    case 'create':
        create();
        return;
    case 'close':
        modal.close();
        return;
    case 'login':
        s.current = val;
        break;
    case 'logout':
        s.current = '';
        break;
    case 'verify':
        if (me())
            me().verified = true;
        break;
    case 'peer':
        peer = val;
        break;
    case 'clear':
        s.notes = [];
        break;
    case 'vote':
        if (!p || !requireUser())
            return;
        {
            const k = `${s.current}:${id}`, old = s.votes[k] || 0, next = old === Number(val) ? 0 : Number(val);
            p.votes += next - old;
            s.votes[k] = next;
            if (!p.anonymous && p.author !== s.current && user(p.author))
                user(p.author).rep += (next - old) * 5;
        }
        break;
    case 'accept':
        {
            const q = s.posts.find(x => x.id === openPost);
            if (q && q.author === s.current) {
                q.replies.forEach(r => r.accepted = r.id === id);
                note('Ответ принят: ' + q.title);
            }
        }
        break;
    case 'report':
        if (!requireUser() || !p)
            return;
        showModal(`<div class="line"><h2>Жалоба</h2>${btn('×', 'close')}</div><form id="report-form" data-post="${id}"><div class="field"><label>Причина</label><textarea name="reason" required maxlength="500"></textarea></div><button class="primary">Отправить</button></form>`);
        return;
    case 'hide':
    case 'dismiss':
        if (me()?.role !== 'moderator')
            return;
        {
            const r = s.reports.find(x => x.id === id);
            if (r) {
                r.done = true;
                if (a === 'hide') {
                    const q = s.posts.find(x => x.id === r.post);
                    if (q)
                        q.hidden = true;
                }
                note('Жалоба обработана.');
            }
        }
        break;
    default: return;
} save(); render(); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('h3[data-act]'))
    e.target.click(); });
document.querySelector('#search').addEventListener('input', e => { query = e.target.value.trim(); openPost = 0; render(); });
document.addEventListener('submit', e => { const f = e.target; e.preventDefault(); const d = new FormData(f); const get = (k) => String(d.get(k) || '').trim(); switch (f.id) {
    case 'create-form':
        if (!requireUser())
            return;
        if (!get('title') || !get('body'))
            return;
        {
            const p = { id: Date.now(), kind: get('kind'), board: get('board'), title: get('title'), body: get('body'), anonymous: d.has('anon'), author: s.current, votes: 0, replies: [] };
            s.posts.unshift(p);
            modal.close();
            openPost = p.id;
            note('Публикация создана: ' + p.title);
        }
        break;
    case 'reply-form':
        if (!requireUser())
            return;
        {
            const p = s.posts.find(x => x.id === openPost);
            if (p && get('body')) {
                p.replies.push({ id: Date.now(), author: s.current, body: get('body') });
                note('Добавлен ответ: ' + p.title);
            }
        }
        break;
    case 'signup-form':
        if (!get('name') || !get('group'))
            return;
        if (s.users.some(x => x.name.toLowerCase() === get('name').toLowerCase())) {
            alert('Никнейм занят');
            return;
        }
        {
            const id = 'u' + Date.now();
            s.users.push({ id, name: get('name'), group: get('group'), verified: false, role: 'student', rep: 0 });
            s.current = id;
        }
        break;
    case 'msg-form':
        if (!requireUser() || !peer || !get('body'))
            return;
        s.messages.push({ from: s.current, to: peer, body: get('body') });
        note('Сообщение отправлено (локально).');
        break;
    case 'report-form':
        if (!requireUser() || !get('reason'))
            return;
        s.reports.push({ id: Date.now(), post: Number(f.dataset.post), reason: get('reason'), done: false });
        modal.close();
        note('Жалоба отправлена.');
        break;
    default: return;
} save(); render(); });
render();
