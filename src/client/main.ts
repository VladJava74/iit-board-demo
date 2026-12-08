import type { Attachment, Kind, SortMode, UserRole } from './types.js';
import { api } from './api.js';
import {
  KINDS,
  applyServerPayload,
  esc,
  getCurrentUser,
  getUnreadCount,
  savePrefs,
  state,
} from './state.js';
import {
  canCurrentUserManageWiki,
  getCreateModalHtml,
  getEditModalHtml,
  getReportModalHtml,
  getWikiBlockModalHtml,
  getWikiLessonModalHtml,
  getWikiSectionModalHtml,
  renderDetailView,
  renderFeedView,
  renderHomeView,
  renderModerationView,
  renderNotificationsView,
  renderProfileView,
  renderSearchView,
  renderSoftwareView,
  renderWikiView,
  type ActiveWikiLesson,
} from './views.js';

const PAGE_STEP = 10;

let currentPage = 'Главная';
let selectedBoard = 'Все';
let selectedFilter = 'Все';
let sortMode: SortMode = 'new';
let visibleLimit = PAGE_STEP;
let searchQuery = '';
let openPostId = 0;
let openWikiLesson: ActiveWikiLesson | null = null;

const MAX_FILES_PER_ITEM = 5;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const appEl = document.querySelector<HTMLElement>('#app')!;
const modalEl = document.querySelector<HTMLDialogElement>('#modal')!;
const modalContentEl = document.querySelector<HTMLElement>('#modal-content')!;
const searchInputEl = document.querySelector<HTMLInputElement>('#search')!;

const NAV_ITEMS = ['Главная', 'Борды', 'Вопросы', 'Статьи', 'Материалы', 'Wiki', 'Инструменты'];

function navigateTo(page: string): void {
  currentPage = page;
  openPostId = 0;
  openWikiLesson = null;
  searchQuery = '';
  selectedFilter = 'Все';
  selectedBoard = 'Все';
  visibleLimit = PAGE_STEP;
  searchInputEl.value = '';
  render();
  window.scrollTo(0, 0);
}

function showModal(html: string): void {
  modalContentEl.innerHTML = html;
  modalEl.showModal();
}

function requireVerifiedUser(): boolean {
  const user = getCurrentUser();
  if (!user) {
    navigateTo('Профиль');
    return false;
  }
  if (!user.verified) {
    alert('Для публикации и голосования подтвердите статус студента в профиле.');
    navigateTo('Профиль');
    return false;
  }
  return true;
}

function requireWikiManager(): boolean {
  if (!canCurrentUserManageWiki()) {
    alert('Управлять разделами и уроками Wiki могут только модераторы и администраторы.');
    return false;
  }
  return true;
}

async function uploadSelectedFiles(
  form: HTMLFormElement,
  existingCount = 0
): Promise<Attachment[]> {
  const input = form.querySelector<HTMLInputElement>('input[type="file"][name="files"]');
  const files = Array.from(input?.files || []);
  if (!files.length) return [];

  if (existingCount + files.length > MAX_FILES_PER_ITEM) {
    throw new Error(`Максимум ${MAX_FILES_PER_ITEM} вложений на одну запись.`);
  }

  for (const file of files) {
    if (file.size > MAX_FILE_SIZE) {
      throw new Error(`Файл «${file.name}» превышает лимит 10 МБ.`);
    }
  }

  const uploaded: Attachment[] = [];
  for (const file of files) {
    const res = await api.uploadFile(file);
    uploaded.push(res.attachment);
  }
  return uploaded;
}

async function syncWithServer(): Promise<void> {
  try {
    const payload = await api.getState();
    applyServerPayload(payload);
    render();
  } catch (err) {
    console.error('Ошибка синхронизации с сервером:', err);
  }
}

function render(): void {
  document.body.classList.toggle('dark', state.theme === 'dark');

  const themeBtn = document.querySelector('#theme');
  if (themeBtn) themeBtn.textContent = state.theme === 'dark' ? '☀' : '☾';

  const countEl = document.querySelector('#count');
  if (countEl) {
    const unread = getUnreadCount();
    countEl.textContent = unread ? String(unread) : '';
  }

  const profileBtn = document.querySelector<HTMLElement>('[data-nav="Профиль"]');
  if (profileBtn) {
    const u = getCurrentUser();
    profileBtn.innerHTML = u
      ? `◎ <small style="font-size:12px;font-weight:700">${esc(u.name)}</small>`
      : '◎ <small style="font-size:12px">Войти</small>';
  }

  const navEl = document.querySelector('#nav');
  if (navEl) {
    navEl.innerHTML = NAV_ITEMS.map((item) => {
      const isActive = currentPage === item && !openPostId && !searchQuery;
      return `<button data-nav="${item}" class="${isActive ? 'active' : ''}">${item}</button>`;
    }).join('');
  }

  if (searchQuery) {
    appEl.innerHTML = renderSearchView(searchQuery);
    return;
  }

  const activePost = state.posts.find((p) => p.id === openPostId && !p.hidden);
  if (activePost) {
    appEl.innerHTML = renderDetailView(activePost);
    return;
  }

  if (currentPage === 'Главная') {
    appEl.innerHTML = renderHomeView(selectedFilter, sortMode, visibleLimit);
  } else if (KINDS.includes(currentPage as Kind)) {
    appEl.innerHTML = renderFeedView(currentPage as Kind, selectedBoard, sortMode, visibleLimit);
  } else if (currentPage === 'Wiki') {
    appEl.innerHTML = renderWikiView(openWikiLesson);
  } else if (currentPage === 'Инструменты') {
    appEl.innerHTML = renderSoftwareView();
  } else if (currentPage === 'Профиль') {
    appEl.innerHTML = renderProfileView();
  } else if (currentPage === 'Модерация') {
    appEl.innerHTML = renderModerationView();
  } else {
    appEl.innerHTML = renderNotificationsView();
  }
}

document.addEventListener('click', async (e) => {
  const target = (e.target as HTMLElement).closest<HTMLElement>('[data-act],[data-nav],#theme');
  if (!target) return;

  if (target.id === 'theme') {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    savePrefs();
    render();
    return;
  }

  if (target.dataset.nav) {
    navigateTo(target.dataset.nav);
    return;
  }

  const action = target.dataset.act;
  const id = Number(target.dataset.id);
  const value = target.dataset.value || '';
  const post = state.posts.find((p) => p.id === id);

  try {
    switch (action) {
      case 'open':
        openPostId = id;
        openWikiLesson = null;
        searchQuery = '';
        searchInputEl.value = '';
        render();
        window.scrollTo(0, 0);
        return;

      case 'filter':
        selectedFilter = value;
        visibleLimit = PAGE_STEP;
        render();
        return;

      case 'board':
        selectedBoard = value;
        visibleLimit = PAGE_STEP;
        render();
        return;

      case 'load-more':
        visibleLimit += PAGE_STEP;
        render();
        return;

      case 'create':
        if (requireVerifiedUser()) {
          showModal(getCreateModalHtml(currentPage));
        }
        return;

      case 'edit':
        if (post && post.canEdit) {
          showModal(getEditModalHtml(post));
        }
        return;

      case 'delete-post': {
        if (!post || !post.canEdit) return;
        if (!confirm(`Удалить публикацию «${post.title}»?`)) return;
        const res = await api.deletePost(id);
        applyServerPayload(res.state);
        openPostId = 0;
        render();
        return;
      }

      case 'delete-reply': {
        if (!openPostId || !id) return;
        if (!confirm('Удалить этот ответ?')) return;
        const res = await api.deleteReply(openPostId, id);
        applyServerPayload(res.state);
        render();
        return;
      }

      case 'close':
        modalEl.close();
        return;

      case 'logout': {
        const res = await api.logout();
        applyServerPayload(res.state);
        render();
        return;
      }

      case 'verify': {
        const res = await api.verifySelf();
        applyServerPayload(res.state);
        render();
        return;
      }

      case 'read-notifications': {
        const res = await api.markNotificationsRead();
        applyServerPayload(res.state);
        render();
        return;
      }

      case 'clear-notifications': {
        const res = await api.clearNotifications();
        applyServerPayload(res.state);
        render();
        return;
      }

      case 'open-notif': {
        const targetPostId = Number(target.dataset.post);
        if (id) {
          const res = await api.markNotificationsRead(id);
          applyServerPayload(res.state);
        }
        const targetPost = state.posts.find((p) => p.id === targetPostId && !p.hidden);
        if (targetPost) {
          openPostId = targetPost.id;
          openWikiLesson = null;
          searchQuery = '';
          searchInputEl.value = '';
          window.scrollTo(0, 0);
        } else {
          alert('Эта публикация была удалена или скрыта модератором.');
        }
        render();
        return;
      }

      case 'vote': {
        if (!post || !requireVerifiedUser()) return;
        const voteVal = Number(value) as 1 | -1;
        const res = await api.votePost(id, voteVal);
        applyServerPayload(res.state);
        render();
        return;
      }

      case 'accept': {
        const question = state.posts.find((p) => p.id === openPostId);
        if (question) {
          const res = await api.acceptReply(question.id, id);
          applyServerPayload(res.state);
          render();
        }
        return;
      }

      case 'report':
        if (requireVerifiedUser() && post) {
          showModal(getReportModalHtml(id));
        }
        return;

      case 'hide':
      case 'dismiss': {
        const res = await api.resolveReport(id, action);
        applyServerPayload(res.state);
        render();
        return;
      }

      case 'admin-verify': {
        const targetUserId = target.dataset.user;
        if (!targetUserId) return;
        const res = await api.adminToggleVerify(targetUserId);
        applyServerPayload(res.state);
        render();
        return;
      }

      // --- Wiki действия ---
      case 'wiki-open-lesson': {
        const blockId = target.dataset.block || '';
        const sectionId = target.dataset.section || '';
        const lessonId = target.dataset.lesson || '';
        if (blockId && sectionId && lessonId) {
          currentPage = 'Wiki';
          openPostId = 0;
          searchQuery = '';
          searchInputEl.value = '';
          openWikiLesson = { blockId, sectionId, lessonId };
          render();
          window.scrollTo(0, 0);
        }
        return;
      }

      case 'wiki-back':
        openWikiLesson = null;
        render();
        window.scrollTo(0, 0);
        return;

      case 'wiki-add-block':
        if (requireWikiManager()) {
          showModal(getWikiBlockModalHtml());
        }
        return;

      case 'wiki-edit-block': {
        if (!requireWikiManager()) return;
        const block = state.wiki.find((b) => b.id === target.dataset.block);
        if (block) showModal(getWikiBlockModalHtml(block));
        return;
      }

      case 'wiki-delete-block': {
        if (!requireWikiManager()) return;
        const block = state.wiki.find((b) => b.id === target.dataset.block);
        if (!block) return;
        if (!confirm(`Удалить блок «${block.title}» вместе со всеми предметами и уроками?`)) return;
        const res = await api.deleteWikiBlock(block.id);
        applyServerPayload(res.state);
        if (openWikiLesson?.blockId === block.id) openWikiLesson = null;
        render();
        return;
      }

      case 'wiki-add-section': {
        if (!requireWikiManager()) return;
        const blockId = target.dataset.block || '';
        if (blockId) showModal(getWikiSectionModalHtml(blockId));
        return;
      }

      case 'wiki-edit-section': {
        if (!requireWikiManager()) return;
        const block = state.wiki.find((b) => b.id === target.dataset.block);
        const section = block?.sections.find((s) => s.id === target.dataset.section);
        if (block && section) {
          showModal(getWikiSectionModalHtml(block.id, section));
        }
        return;
      }

      case 'wiki-delete-section': {
        if (!requireWikiManager()) return;
        const block = state.wiki.find((b) => b.id === target.dataset.block);
        const section = block?.sections.find((s) => s.id === target.dataset.section);
        if (!block || !section) return;
        if (!confirm(`Удалить раздел «${section.title}» и все его уроки?`)) return;
        const res = await api.deleteWikiSection(block.id, section.id);
        applyServerPayload(res.state);
        if (openWikiLesson?.sectionId === section.id) openWikiLesson = null;
        render();
        return;
      }

      case 'wiki-add-lesson': {
        if (!requireWikiManager()) return;
        const blockId = target.dataset.block || '';
        const sectionId = target.dataset.section || '';
        if (blockId && sectionId) {
          showModal(getWikiLessonModalHtml(blockId, sectionId));
        }
        return;
      }

      case 'wiki-edit-lesson': {
        if (!requireWikiManager()) return;
        const block = state.wiki.find((b) => b.id === target.dataset.block);
        const section = block?.sections.find((s) => s.id === target.dataset.section);
        const lesson = section?.lessons.find((l) => l.id === target.dataset.lesson);
        if (block && section && lesson) {
          showModal(getWikiLessonModalHtml(block.id, section.id, lesson));
        }
        return;
      }

      case 'wiki-delete-lesson': {
        if (!requireWikiManager()) return;
        const block = state.wiki.find((b) => b.id === target.dataset.block);
        const section = block?.sections.find((s) => s.id === target.dataset.section);
        const lesson = section?.lessons.find((l) => l.id === target.dataset.lesson);
        if (!block || !section || !lesson) return;
        if (!confirm(`Удалить урок «${lesson.title}»?`)) return;
        const res = await api.deleteWikiLesson(block.id, section.id, lesson.id);
        applyServerPayload(res.state);
        if (openWikiLesson?.lessonId === lesson.id) openWikiLesson = null;
        render();
        return;
      }

      default:
        return;
    }
  } catch (err) {
    alert(err instanceof Error ? err.message : 'Ошибка выполнения действия');
  }
});

document.addEventListener('change', async (e) => {
  const select = e.target as HTMLSelectElement;

  if (select.matches('[data-sort-select]')) {
    sortMode = select.value as SortMode;
    visibleLimit = PAGE_STEP;
    render();
    return;
  }

  const userId = select.dataset.roleUser;
  if (!userId) return;

  try {
    const res = await api.adminSetRole(userId, select.value as UserRole);
    applyServerPayload(res.state);
    render();
  } catch (err) {
    alert(err instanceof Error ? err.message : 'Не удалось изменить роль');
    await syncWithServer();
  }
});

document.addEventListener('keydown', (e) => {
  if (
    e.key === 'Enter' &&
    (e.target as HTMLElement).matches('h3[data-act], [data-act="wiki-open-lesson"]')
  ) {
    (e.target as HTMLElement).click();
  }
});

searchInputEl.addEventListener('input', (e) => {
  searchQuery = (e.target as HTMLInputElement).value.trim();
  openPostId = 0;
  render();
});

document.addEventListener('submit', async (e) => {
  const form = e.target as HTMLFormElement;
  e.preventDefault();
  const data = new FormData(form);
  const get = (key: string) => String(data.get(key) || '').trim();
  const submitBtn = form.querySelector<HTMLButtonElement>('button.primary');
  const prevBtnText = submitBtn?.textContent || '';

  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Отправка…';
  }

  try {
    switch (form.id) {
      case 'login-form': {
        const name = get('name');
        const password = String(data.get('password') || '');
        if (!name || !password) return;

        const res = await api.login({ name, password });
        applyServerPayload(res.state);
        render();
        return;
      }

      case 'signup-form': {
        const name = get('name');
        const group = get('group');
        const password = String(data.get('password') || '');
        if (!name || !group || !password) return;

        const res = await api.signup({ name, group, password });
        applyServerPayload(res.state);
        render();
        return;
      }

      case 'create-form': {
        if (!requireVerifiedUser()) return;
        const title = get('title');
        const body = get('body');
        if (!title || !body) return;

        const attachments = await uploadSelectedFiles(form);
        const res = await api.createPost({
          kind: get('kind') as Kind,
          board: get('board'),
          title,
          body,
          anonymous: data.has('anon'),
          attachments,
        });
        applyServerPayload(res.state);
        modalEl.close();
        openPostId = res.post.id;
        render();
        return;
      }

      case 'edit-form': {
        const postId = Number(form.dataset.id);
        const targetPost = state.posts.find((p) => p.id === postId);
        const title = get('title');
        const body = get('body');
        if (!postId || !targetPost || !title || !body) return;

        const keepIds = new Set(data.getAll('keepAtt').map(String));
        const keptAttachments = (targetPost.attachments || []).filter((a) => keepIds.has(a.id));
        const uploadedAttachments = await uploadSelectedFiles(form, keptAttachments.length);

        const res = await api.updatePost(postId, {
          kind: get('kind') as Kind,
          board: get('board'),
          title,
          body,
          attachments: [...keptAttachments, ...uploadedAttachments],
        });
        applyServerPayload(res.state);
        modalEl.close();
        render();
        return;
      }

      case 'reply-form': {
        if (!requireVerifiedUser()) return;
        const post = state.posts.find((p) => p.id === openPostId);
        const body = get('body');
        const attachments = await uploadSelectedFiles(form);
        if (post && (body || attachments.length)) {
          const res = await api.createReply(post.id, {
            body,
            anonymous: data.has('anon'),
            attachments,
          });
          applyServerPayload(res.state);
          render();
        }
        return;
      }

      case 'report-form': {
        if (!requireVerifiedUser()) return;
        const reason = get('reason');
        if (!reason) return;

        const res = await api.createReport({
          postId: Number(form.dataset.post),
          reason,
        });
        applyServerPayload(res.state);
        modalEl.close();
        render();
        return;
      }

      // --- Формы управления Wiki ---
      case 'wiki-block-form': {
        if (!requireWikiManager()) return;
        const blockId = form.dataset.block || '';
        const title = get('title');
        const description = get('description');
        if (!title) return;

        const res = blockId
          ? await api.updateWikiBlock(blockId, { title, description })
          : await api.createWikiBlock({ title, description });
        applyServerPayload(res.state);
        modalEl.close();
        render();
        return;
      }

      case 'wiki-section-form': {
        if (!requireWikiManager()) return;
        const blockId = form.dataset.block || '';
        const sectionId = form.dataset.section || '';
        const title = get('title');
        const description = get('description');
        if (!blockId || !title) return;

        const res = sectionId
          ? await api.updateWikiSection(blockId, sectionId, { title, description })
          : await api.createWikiSection(blockId, { title, description });
        applyServerPayload(res.state);
        modalEl.close();
        render();
        return;
      }

      case 'wiki-lesson-form': {
        if (!requireWikiManager()) return;
        const blockId = form.dataset.block || '';
        const sectionId = form.dataset.section || '';
        const lessonId = form.dataset.lesson || '';
        const title = get('title');
        const summary = get('summary');
        const body = get('body');
        if (!blockId || !sectionId || !title || !body) return;

        const existingLesson = state.wiki
          .find((b) => b.id === blockId)
          ?.sections.find((s) => s.id === sectionId)
          ?.lessons.find((l) => l.id === lessonId);

        const keepIds = new Set(data.getAll('keepAtt').map(String));
        const keptAttachments = (existingLesson?.attachments || []).filter((a) =>
          keepIds.has(a.id)
        );
        const uploadedAttachments = await uploadSelectedFiles(form, keptAttachments.length);
        const finalAttachments = [...keptAttachments, ...uploadedAttachments];

        if (lessonId) {
          const res = await api.updateWikiLesson(blockId, sectionId, lessonId, {
            title,
            summary,
            body,
            attachments: finalAttachments,
          });
          applyServerPayload(res.state);
        } else {
          const res = await api.createWikiLesson(blockId, sectionId, {
            title,
            summary,
            body,
            attachments: finalAttachments,
          });
          applyServerPayload(res.state);
          openWikiLesson = { blockId, sectionId, lessonId: res.lessonId };
        }

        modalEl.close();
        render();
        return;
      }

      default:
        return;
    }
  } catch (err) {
    alert(err instanceof Error ? err.message : 'Ошибка отправки формы');
  } finally {
    if (submitBtn && document.body.contains(submitBtn)) {
      submitBtn.disabled = false;
      submitBtn.textContent = prevBtnText;
    }
  }
});

render();
void syncWithServer();