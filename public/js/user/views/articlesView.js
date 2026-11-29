import { h, icon, clear, refreshIcons, skeleton, emptyState, errorState } from '../../shared/dom.js';
import { api } from '../../shared/api.js';
import { openModal } from '../../shared/modal.js';
import { toastError, toast } from '../../shared/toast.js';
import { state } from '../state.js';

const VERDICT = { READ: ['badge-read', 'Read'], SKIM: ['badge-skim', 'Skim'], SKIP: ['badge-skip', 'Skip'] };
const FILTERS = [['', 'All'], ['READ', 'Read'], ['SKIM', 'Skim'], ['SKIP', 'Skip'], ['BOOKMARKED', 'Bookmarked']];

export async function render(root, { navigate }) {
  document.title = 'Articles | CareerLens';
  let filter = '', page = 1, articles = [], pages = 1;
  const list = h('div', { 'aria-live': 'polite' });
  const more = h('div', { class: 'pager' });

  async function bookmark(a, btn) {
    if (!state.user) { toast('Log in to save articles.', 'info'); navigate('/login?next=/articles'); return; }
    btn.disabled = true;
    try {
      const { data } = await api.post(`/api/articles/${a._id}/bookmark`);
      a.isBookmarked = data.isBookmarked;
      if (filter === 'BOOKMARKED' && !a.isBookmarked) articles = articles.filter((x) => x._id !== a._id);
      draw();
    } catch (e) { toastError(e.message); btn.disabled = false; }
  }
  const bmBtn = (a) => {
    const b = h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-pressed': String(!!a.isBookmarked), 'aria-label': a.isBookmarked ? 'Remove bookmark' : 'Bookmark article' }, icon(a.isBookmarked ? 'bookmark-check' : 'bookmark'), a.isBookmarked ? 'Saved' : 'Save');
    b.addEventListener('click', () => bookmark(a, b));
    return b;
  };

  function details(a) {
    const [cls, label] = VERDICT[a.verdict] || VERDICT.SKIM;
    openModal({ title: a.title, wide: true,
      content: h('div', { class: 'stack' },
        h('div', { class: 'row' }, h('span', { class: `badge ${cls}` }, label), h('span', { class: 'muted small' }, `${a.sourceName} \u00B7 ${a.readTimeMinutes} min read`)),
        h('p', {}, a.summary), a.verdictReason ? h('p', { class: 'why' }, h('strong', {}, 'Why this verdict: '), a.verdictReason) : null,
        a.keyTakeaways?.length ? h('div', {}, h('h3', {}, 'Key takeaways'), h('ul', {}, a.keyTakeaways.map((k) => h('li', {}, k)))) : null,
        h('p', { class: 'hint' }, 'Summaries and verdicts are written by CareerLens editors. Read the original for the full text.')),
      actions: [{ label: 'Close' }, { label: 'Read original', variant: 'primary', closes: false, onClick: () => { window.open(a.sourceUrl, '_blank', 'noopener,noreferrer'); return false; } }] });
  }

  function card(a) {
    const [cls, label] = VERDICT[a.verdict] || VERDICT.SKIM;
    return h('article', { class: 'card article-card' },
      h('div', { class: 'row between' }, h('span', { class: `badge ${cls}` }, label), h('span', { class: 'muted small' }, `${a.readTimeMinutes} min`)),
      h('h3', {}, a.title), h('p', { style: 'margin:0' }, a.summary),
      a.verdictReason ? h('p', { class: 'why' }, a.verdictReason) : null,
      h('p', { class: 'muted small', style: 'margin:0' }, a.sourceName),
      h('div', { class: 'row', style: '--gap:6px' }, h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onClick: () => details(a) }, 'Details'), bmBtn(a),
        h('a', { class: 'btn btn-ghost btn-sm', href: a.sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Original', icon('external-link'))));
  }

  function draw() {
    clear(list); clear(more);
    if (!articles.length) list.append(emptyState('No articles here', filter === 'BOOKMARKED' ? 'Save articles with the bookmark button and they will appear here.' : 'No articles match this filter yet.'));
    else list.append(h('div', { class: 'article-grid' }, articles.map(card)));
    if (page < pages) more.append(h('button', { type: 'button', class: 'btn btn-secondary', onClick: () => { page++; load(true); } }, 'Load more'));
    refreshIcons();
  }

  async function load(append = false) {
    if (!append) { clear(list); list.append(skeleton(5, 28)); page = 1; }
    try {
      const params = { page, limit: 9 };
      if (filter === 'BOOKMARKED') params.bookmarked = 'true'; else if (filter) params.verdict = filter;
      const { data } = await api.get('/api/articles', params);
      articles = append ? [...articles, ...data.articles] : data.articles;
      pages = data.pagination.pages;
      draw();
    } catch (e) { clear(list); list.append(errorState(e.message, () => load())); }
  }

  const seg = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Filter articles' }, FILTERS.map(([key, label]) =>
    h('button', { type: 'button', dataset: { key }, 'aria-pressed': String(key === filter), onClick: () => {
      if (key === 'BOOKMARKED' && !state.user) { toast('Log in to see your bookmarks.', 'info'); navigate('/login?next=/articles'); return; }
      filter = key; seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.key === key))); load();
    } }, label)));

  root.append(h('div', { class: 'container page' },
    h('div', { class: 'page-head' }, h('span', { class: 'eyebrow' }, 'Reading'), h('h1', {}, 'Worth your time?'), h('p', {}, 'Curated technology reading with an honest verdict: Read it, Skim it or Skip it.')),
    h('div', { style: 'margin-bottom:20px' }, seg), list, more));
  await load();
}
