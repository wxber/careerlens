// Coursera integration. Coursera's terms restrict scraping, so no HTML is fetched. This adapter calls the
// public catalog endpoint (https://api.coursera.org/api/courses.v1). That endpoint is legacy and may change
// or be restricted; any rejection is reported as "source unavailable" and the cached catalog is used.
// COURSERA_API_KEY is reserved for an authorized partner feed and is not used by this endpoint.
import axios from 'axios';
import { SourceUnavailableError } from './errors.js';

const ENDPOINT = 'https://api.coursera.org/api/courses.v1';

export function normalizeCoursera(el, partners = new Map()) {
  if (!el || !el.name || !el.slug) return null;
  const partnerId = Array.isArray(el.partnerIds) ? el.partnerIds[0] : undefined;
  return {
    externalId: el.id ? String(el.id) : String(el.slug),
    title: String(el.name).trim(),
    instructorOrPartner: partners.get(String(partnerId)) || '',
    courseUrl: `https://www.coursera.org/learn/${el.slug}`,
    rating: null, reviewCount: null, difficulty: 'ALL_LEVELS',
    isFree: false, priceLabel: '', durationHours: null // not provided by this endpoint -> never guessed
  };
}

export async function searchCoursera(query, { http = axios, limit = 12 } = {}) {
  try {
    const res = await http.get(ENDPOINT, {
      params: { q: 'search', query, limit, fields: 'name,slug,partnerIds', includes: 'partnerIds' },
      timeout: 10000, headers: { Accept: 'application/json' }
    });
    const linked = res.data?.linked?.['partners.v1'] || [];
    const partners = new Map(linked.map((p) => [String(p.id), p.name]));
    return (res.data?.elements || []).map((e) => normalizeCoursera(e, partners)).filter(Boolean);
  } catch (err) {
    const s = err.response?.status;
    if (s === 401 || s === 403 || s === 404 || s === 410) throw new SourceUnavailableError('COURSERA', `catalog endpoint rejected the request (HTTP ${s})`);
    throw err;
  }
}
