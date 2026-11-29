import axios from 'axios';

export const DISCLAIMER = 'Recommendations are generated from your roadmap data. They are not verified labor-market statistics.';

export function rulesBased({ role, gaps, weeklyStudyHours, remainingHours }) {
  const items = [];
  if (remainingHours > 0) {
    const weeks = Math.ceil(remainingHours / Math.max(1, weeklyStudyHours));
    items.push({ type: 'timeline', text: `About ${remainingHours} study hours remain on the ${role.title} roadmap. At ${weeklyStudyHours} h/week that is roughly ${weeks} week(s) (estimate from the task hour estimates).` });
  } else {
    items.push({ type: 'timeline', text: `Every task on the ${role.title} roadmap is complete. Focus on projects and applications.` });
  }
  gaps.slice(0, 3).forEach((g) => items.push({
    type: 'skill_gap', skillSlug: g.skill.slug,
    text: `${g.skill.name}: current level ${g.level}. ${g.remainingItems} task(s), about ${g.remainingHours} h remaining - start here before later phases.`
  }));
  if (gaps.length === 0 && remainingHours > 0) items.push({ type: 'focus', text: 'No major skill gaps detected. Prioritise BUILD tasks to prove your skills.' });
  return items;
}

const providers = {
  anthropic: async ({ key, model, prompt }) => {
    const { data } = await axios.post('https://api.anthropic.com/v1/messages',
      { model, max_tokens: 400, messages: [{ role: 'user', content: prompt }] },
      { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }, timeout: 15000 });
    return data.content?.[0]?.text || '';
  },
  openai: async ({ key, model, prompt }) => {
    const { data } = await axios.post('https://api.openai.com/v1/chat/completions',
      { model, max_tokens: 400, messages: [{ role: 'user', content: prompt }] },
      { headers: { Authorization: `Bearer ${key}` }, timeout: 15000 });
    return data.choices?.[0]?.message?.content || '';
  }
};

export async function getRecommendations(ctx) {
  const items = rulesBased(ctx);
  const { AI_PROVIDER, AI_API_KEY, AI_MODEL } = process.env;
  const call = providers[(AI_PROVIDER || '').toLowerCase()];
  if (!call || !AI_API_KEY || !AI_MODEL) return { source: 'rules', items, disclaimer: DISCLAIMER };
  try {
    const prompt = `You are a career coach. In under 120 words, give concrete study advice for someone targeting "${ctx.role.title}" who studies ${ctx.weeklyStudyHours} hours per week. Skill gaps: ${ctx.gaps.map((g) => `${g.skill.name} (${g.level})`).join(', ') || 'none'}. Do not state salaries or job-market statistics.`;
    const text = await call({ key: AI_API_KEY, model: AI_MODEL, prompt });
    if (!text.trim()) throw new Error('empty AI response');
    return { source: 'ai', model: AI_MODEL, items: [{ type: 'ai_summary', text: text.trim() }, ...items], disclaimer: DISCLAIMER };
  } catch (err) {
    console.warn('[ai] provider failed, using rules:', err.message);
    return { source: 'rules', items, note: 'AI provider unavailable; showing rules-based guidance.', disclaimer: DISCLAIMER };
  }
}
