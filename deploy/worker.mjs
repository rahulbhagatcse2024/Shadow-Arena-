const SCORE_LIMIT = 20;
const MAX_BODY = 1024;
const SCORE_ORDER = 'score DESC, cleared DESC, submitted_at ASC, id ASC';
const NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _-]{1,17}$/u;
const ID_PATTERN = /^[a-f0-9]{32}$/;

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

async function readSubmission(request) {
  const type = request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase();
  if (type !== 'application/json') {
    return json({ error: 'Send the score as JSON.' }, 415);
  }

  const reader = request.body?.getReader();
  if (!reader) return json({ error: 'Send a score object.' }, 400);
  const body = new Uint8Array(MAX_BODY);
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > MAX_BODY) {
      await reader.cancel();
      return json({ error: 'The score submission is too large.' }, 413);
    }
    body.set(value, size);
    size += value.length;
  }

  let input;
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body.subarray(0, size)));
  } catch {
    return json({ error: 'The score submission contains invalid JSON.' }, 400);
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return json({ error: 'Send a score object.' }, 400);
  }

  const { id, score, cleared } = input;
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (typeof id !== 'string' || id.length !== 32 || !ID_PATTERN.test(id) ||
      !NAME_PATTERN.test(name) || !Number.isInteger(score) || score < 1 || score > 50000 ||
      !Number.isInteger(cleared) || cleared < 0 || cleared > 5) {
    return json({ error: 'Enter a valid fighter name, score, and wave count.' }, 422);
  }

  return { id, name, score, cleared };
}

async function saveScore(db, entry) {
  const insert = db.prepare(
    'INSERT INTO scores (id, name, score, cleared, submitted_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING',
  ).bind(entry.id, entry.name, entry.score, entry.cleared, Date.now());
  const placement = db.prepare(`
    SELECT name, score, cleared, rank FROM (
      SELECT id, name, score, cleared, ROW_NUMBER() OVER (ORDER BY ${SCORE_ORDER}) AS rank FROM scores
    ) WHERE id = ?
  `).bind(entry.id);
  const trim = db.prepare(`DELETE FROM scores WHERE id IN (
    SELECT id FROM scores ORDER BY ${SCORE_ORDER} LIMIT -1 OFFSET ?
  )`).bind(SCORE_LIMIT);

  // Keep each submission, ranking and trim inside one transaction.
  const [inserted, ranked] = await db.batch([insert, placement, trim]);
  const saved = ranked.results[0];
  if (saved.name !== entry.name || saved.score !== entry.score || saved.cleared !== entry.cleared) {
    return json({ error: 'This run already has a saved score.' }, 409);
  }
  if (saved.rank > SCORE_LIMIT) return json({ rank: null });
  return json({ rank: saved.rank }, inserted.meta.changes > 0 ? 201 : 200);
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/leaderboard.php') {
      return env.ASSETS.fetch(request);
    }

    try {
      if (request.method === 'GET') {
        const { results } = await env.SCORES.prepare(
          `SELECT name, score, cleared FROM scores ORDER BY ${SCORE_ORDER} LIMIT ?`,
        ).bind(SCORE_LIMIT).all();
        return json({ scores: results });
      }
      if (request.method === 'POST') {
        const entry = await readSubmission(request);
        return entry instanceof Response ? entry : await saveScore(env.SCORES, entry);
      }
      return json({ error: 'Use GET to read scores or POST to submit one.' }, 405, { Allow: 'GET, POST' });
    } catch (error) {
      console.error('Shadow Arena leaderboard:', error);
      return json({ error: 'Score storage is unavailable. Try again later.' }, 503);
    }
  },
};
