import { esc } from './state.js';

function sanitizeHref(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (/^(https?:\/\/|\/uploads\/)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function formatInline(rawText: string): string {
  const inlineCodes: string[] = [];
  const withCodeTokens = rawText.replace(/`([^`\n]+)`/g, (_match, code: string) => {
    const idx = inlineCodes.length;
    inlineCodes.push(`<code class="inline-code">${esc(code)}</code>`);
    return `\u0000IC${idx}\u0000`;
  });

  const links: string[] = [];
  const withLinkTokens = withCodeTokens.replace(
    /\[([^\]\n]+)\]\(([^)\n]+)\)/g,
    (full, label: string, url: string) => {
      const safeUrl = sanitizeHref(url);
      if (!safeUrl) return full;
      const idx = links.length;
      links.push(
        `<a href="${esc(safeUrl)}" target="_blank" rel="noopener">${esc(label)}</a>`
      );
      return `\u0000LK${idx}\u0000`;
    }
  );

  let html = esc(withLinkTokens);
  html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  html = html.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');

  html = html.replace(/\u0000LK(\d+)\u0000/g, (_m, idx) => links[Number(idx)] || '');
  html = html.replace(/\u0000IC(\d+)\u0000/g, (_m, idx) => inlineCodes[Number(idx)] || '');
  return html;
}

export function renderMarkdown(source: string): string {
  const normalized = String(source ?? '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';

  const codeBlocks: string[] = [];
  const withoutFences = normalized.replace(
    /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g,
    (_match, lang: string, code: string) => {
      const idx = codeBlocks.length;
      const langBadge = lang ? `<div class="code-lang">${esc(lang)}</div>` : '';
      codeBlocks.push(
        `<div class="code-wrap">${langBadge}<pre><code>${esc(code.replace(/\n$/, ''))}</code></pre></div>`
      );
      return `\n\n\u0000CB${idx}\u0000\n\n`;
    }
  );

  const chunks = withoutFences.split(/\n{2,}/);
  const renderedBlocks = chunks
    .map((chunk) => {
      const trimmed = chunk.trim();
      if (!trimmed) return '';

      const cbMatch = trimmed.match(/^\u0000CB(\d+)\u0000$/);
      if (cbMatch) {
        return codeBlocks[Number(cbMatch[1])] || '';
      }

      const lines = trimmed.split('\n');

      if (lines.length === 1) {
        const h3 = trimmed.match(/^###\s+(.+)$/);
        if (h3) return `<h5 class="md-h">${formatInline(h3[1])}</h5>`;
        const h2 = trimmed.match(/^##\s+(.+)$/);
        if (h2) return `<h4 class="md-h">${formatInline(h2[1])}</h4>`;
        const h1 = trimmed.match(/^#\s+(.+)$/);
        if (h1) return `<h3 class="md-h">${formatInline(h1[1])}</h3>`;
      }

      if (lines.every((l) => /^>\s?/.test(l))) {
        const quoteBody = lines
          .map((l) => formatInline(l.replace(/^>\s?/, '')))
          .join('<br>');
        return `<blockquote class="md-quote">${quoteBody}</blockquote>`;
      }

      if (lines.every((l) => /^[-*]\s+/.test(l))) {
        const items = lines
          .map((l) => `<li>${formatInline(l.replace(/^[-*]\s+/, ''))}</li>`)
          .join('');
        return `<ul class="md-list">${items}</ul>`;
      }

      if (lines.every((l) => /^\d+\.\s+/.test(l))) {
        const items = lines
          .map((l) => `<li>${formatInline(l.replace(/^\d+\.\s+/, ''))}</li>`)
          .join('');
        return `<ol class="md-list">${items}</ol>`;
      }

      const paragraphHtml = lines
        .map((line) => {
          const inlineCb = line.trim().match(/^\u0000CB(\d+)\u0000$/);
          if (inlineCb) return codeBlocks[Number(inlineCb[1])] || '';
          return formatInline(line);
        })
        .join('<br>');

      return `<p class="md-p">${paragraphHtml}</p>`;
    })
    .filter(Boolean)
    .join('');

  return `<div class="md-body">${renderedBlocks}</div>`;
}

export function stripMarkdown(source: string): string {
  return String(source ?? '')
    .replace(/```[\s\S]*?```/g, '[код]')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_~-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}