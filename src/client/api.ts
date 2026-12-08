import type { Attachment, Kind, Post, ServerPayload, User, UserRole } from './types.js';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {};
  if (options?.body && !(options.body instanceof File)) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: { ...headers, ...options?.headers },
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Ошибка сервера (${res.status})`);
  }
  return data;
}

export const api = {
  getState(): Promise<ServerPayload> {
    return request<ServerPayload>('/api/v1/state');
  },

  uploadFile(file: File): Promise<{ attachment: Attachment }> {
    return request<{ attachment: Attachment }>('/api/v1/upload', {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name),
      },
      body: file,
    });
  },

  signup(payload: {
    name: string;
    group: string;
    password: string;
  }): Promise<{ user: User; state: ServerPayload }> {
    return request('/api/v1/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: {
    name: string;
    password: string;
  }): Promise<{ user: User; state: ServerPayload }> {
    return request('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout(): Promise<{ state: ServerPayload }> {
    return request('/api/v1/auth/logout', {
      method: 'POST',
    });
  },

  verifySelf(): Promise<{ state: ServerPayload }> {
    return request('/api/v1/users/verify', {
      method: 'POST',
    });
  },

  createPost(payload: {
    kind: Kind;
    board: string;
    title: string;
    body: string;
    anonymous: boolean;
    attachments?: Attachment[];
  }): Promise<{ post: Post; state: ServerPayload }> {
    return request('/api/v1/posts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updatePost(
    postId: number,
    payload: {
      kind: Kind;
      board: string;
      title: string;
      body: string;
      attachments?: Attachment[];
    }
  ): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/posts/${postId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deletePost(postId: number): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/posts/${postId}`, {
      method: 'DELETE',
    });
  },

  createReply(
    postId: number,
    payload: { body: string; anonymous: boolean; attachments?: Attachment[] }
  ): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/posts/${postId}/replies`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteReply(postId: number, replyId: number): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/posts/${postId}/replies/${replyId}`, {
      method: 'DELETE',
    });
  },

  votePost(postId: number, value: 1 | -1): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/posts/${postId}/vote`, {
      method: 'POST',
      body: JSON.stringify({ value }),
    });
  },

  acceptReply(postId: number, replyId: number): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/posts/${postId}/accept`, {
      method: 'POST',
      body: JSON.stringify({ replyId }),
    });
  },

  createReport(payload: { postId: number; reason: string }): Promise<{ state: ServerPayload }> {
    return request('/api/v1/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  resolveReport(
    reportId: number,
    action: 'hide' | 'dismiss'
  ): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/reports/${reportId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  },

  markNotificationsRead(id?: number): Promise<{ state: ServerPayload }> {
    return request('/api/v1/notifications/read', {
      method: 'POST',
      body: JSON.stringify(id ? { id } : {}),
    });
  },

  clearNotifications(): Promise<{ state: ServerPayload }> {
    return request('/api/v1/notifications', {
      method: 'DELETE',
    });
  },

  adminSetRole(userId: string, role: UserRole): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/admin/users/${encodeURIComponent(userId)}/role`, {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
  },

  adminToggleVerify(userId: string): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/admin/users/${encodeURIComponent(userId)}/verify`, {
      method: 'POST',
    });
  },

  // --- Wiki API ---
  createWikiBlock(payload: {
    title: string;
    description: string;
  }): Promise<{ state: ServerPayload }> {
    return request('/api/v1/wiki/blocks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateWikiBlock(
    blockId: string,
    payload: { title: string; description: string }
  ): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/wiki/blocks/${encodeURIComponent(blockId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteWikiBlock(blockId: string): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/wiki/blocks/${encodeURIComponent(blockId)}`, {
      method: 'DELETE',
    });
  },

  createWikiSection(
    blockId: string,
    payload: { title: string; description: string }
  ): Promise<{ state: ServerPayload }> {
    return request(`/api/v1/wiki/blocks/${encodeURIComponent(blockId)}/sections`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateWikiSection(
    blockId: string,
    sectionId: string,
    payload: { title: string; description: string }
  ): Promise<{ state: ServerPayload }> {
    return request(
      `/api/v1/wiki/blocks/${encodeURIComponent(blockId)}/sections/${encodeURIComponent(sectionId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  deleteWikiSection(blockId: string, sectionId: string): Promise<{ state: ServerPayload }> {
    return request(
      `/api/v1/wiki/blocks/${encodeURIComponent(blockId)}/sections/${encodeURIComponent(sectionId)}`,
      {
        method: 'DELETE',
      }
    );
  },

  createWikiLesson(
    blockId: string,
    sectionId: string,
    payload: {
      title: string;
      summary: string;
      body: string;
      attachments?: Attachment[];
    }
  ): Promise<{ lessonId: string; state: ServerPayload }> {
    return request(
      `/api/v1/wiki/blocks/${encodeURIComponent(blockId)}/sections/${encodeURIComponent(sectionId)}/lessons`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  updateWikiLesson(
    blockId: string,
    sectionId: string,
    lessonId: string,
    payload: {
      title: string;
      summary: string;
      body: string;
      attachments?: Attachment[];
    }
  ): Promise<{ state: ServerPayload }> {
    return request(
      `/api/v1/wiki/blocks/${encodeURIComponent(blockId)}/sections/${encodeURIComponent(sectionId)}/lessons/${encodeURIComponent(lessonId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  deleteWikiLesson(
    blockId: string,
    sectionId: string,
    lessonId: string
  ): Promise<{ state: ServerPayload }> {
    return request(
      `/api/v1/wiki/blocks/${encodeURIComponent(blockId)}/sections/${encodeURIComponent(sectionId)}/lessons/${encodeURIComponent(lessonId)}`,
      {
        method: 'DELETE',
      }
    );
  },
};