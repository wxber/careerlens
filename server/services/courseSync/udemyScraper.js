// Udemy integration. Udemy's terms do not permit scraping its website, so this adapter ONLY uses the
// Udemy Affiliate API (https://www.udemy.com/developers/affiliate/), which requires approved credentials.
// Without UDEMY_CLIENT_ID/UDEMY_CLIENT_SECRET it reports the source as unavailable and the sync manager
// falls back to the cached catalog. NOTE: response field names follow the public API docs but have not
// been exercised against the live API in this project.
import axios from 'axios';
import { SourceUnavailableError } from './errors.js';

const ENDPOINT = 'https://www.udemy.com/api-2.0/courses/';
const LEVELS = { 'beginner level': 'BEGINNER', 'intermediate level': 'INTERMEDIATE', 'expert level': 'ADVANCED', 'all levels': 'ALL_LEVELS' };

export function normalizeUdemy(r) {
  if (!r || !r.title || !r.url) return null;
  const courseUrl = r.url.startsWith('http') ? r.url : `https://www.udemy.com${r.url}`;
  const rating = Number(r.avg_rating ?? r.rating);
  const hours = /([\d.]+)\s*total hours?/i.exec(r.content_info_short || '');
  const isFree = r.is_paid === false;
  return {
    externalId: r.id != null ? String(r.id) : '',
    title: String(r.title).trim(),
    instructorOrPartner: r.visible_instructors?.[0]?.display_name || '',
    courseUrl,
    rating: Number.isFinite(rating) && rating > 0 ? Math.round(rating * 10) / 10 : null,
    reviewCount: Number.isFinite(Number(r.num_reviews)) ? Number(r.num_reviews) : null,
    difficulty: LEVELS[String(r.instructional_level || '').toLowerCase()] || 'ALL_LEVELS',
    isFree,
    priceLabel: isFree ? 'Free' : (r.price || ''),
    durationHours: hours ? Number(hours[1]) : null
  };
}

export async function searchUdemy(query, { http = axios, clientId = process.env.UDEMY_CLIENT_ID, clientSecret = process.env.UDEMY_CLIENT_SECRET, pageSize = 12 } = {}) {
  if (!clientId || !clientSecret) throw new SourceUnavailableError('UDEMY', 'UDEMY_CLIENT_ID / UDEMY_CLIENT_SECRET are not configured');
  try {
    const res = await http.get(ENDPOINT, {
      params: { search: query, page_size: pageSize, ordering: 'relevance',
        'fields[course]': '@default,avg_rating,num_reviews,visible_instructors,instructional_level,content_info_short,price,is_paid' },
      auth: { username: clientId, password: clientSecret }, timeout: 10000, headers: { Accept: 'application/json' }
    });
    return (res.data?.results || []).map(normalizeUdemy).filter(Boolean);
  } catch (err) {
    const s = err.response?.status;
    if (s === 401 || s === 403 || s === 404) throw new SourceUnavailableError('UDEMY', `API rejected the request (HTTP ${s}). Check credentials/approval.`);
    throw err; // timeouts / 5xx / 429 -> retried by the sync manager
  }
}
