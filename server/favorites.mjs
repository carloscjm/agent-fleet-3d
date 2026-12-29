// Chats pinned in the Claude desktop app (the user's favorites), read from the app's own files:
//   <app>/claude_desktop_config.json            preferences.epitaxyPrefs['dframe-local-slice'].pinnedOrder → ["code:local_<id>", …]
//   <app>/claude-code-sessions/*/*/local_<id>.json   { sessionId, cliSessionId, isStarred, lastActivityAt }
// cliSessionId is the id of the transcript, the same id the chat list uses. Read-only: pinning is done in the app.
// These files are internal to the app and may change without notice: anything unexpected means "no favorites".
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

export function desktopDir() {
  if (process.env.AGENT_FLEET_DESKTOP_DIR) return process.env.AGENT_FLEET_DESKTOP_DIR;
  if (process.platform === 'win32') return join(process.env.APPDATA || join(homedir(), 'AppData', 'Roaming'), 'Claude');
  if (process.platform === 'darwin') return join(homedir(), 'Library', 'Application Support', 'Claude');
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'Claude');
}

const list = (dir) => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

export function createFavorites({ dir = desktopDir(), ttl = 10000 } = {}) {
  const sessions = new Map(); // file → { mtimeMs, size, sessionId, cliSessionId, starred, last }
  let cached = new Map();
  let lastRead = 0;

  function sessionFiles() {
    const root = join(dir, 'claude-code-sessions');
    const out = [];
    for (const a of list(root)) for (const b of list(join(root, a))) for (const f of list(join(root, a, b))) if (/^local_.+\.json$/.test(f)) out.push(join(root, a, b, f));
    return out;
  }

  /** Session ids in the order the app lists the pinned ones. */
  function pinnedOrder() {
    try {
      const cfg = JSON.parse(readFileSync(join(dir, 'claude_desktop_config.json'), 'utf8'));
      const order = cfg?.preferences?.epitaxyPrefs?.['dframe-local-slice']?.pinnedOrder;
      return Array.isArray(order) ? order.filter((x) => typeof x === 'string').map((x) => x.replace(/^code:/, '')) : [];
    } catch {
      return [];
    }
  }

  /** Map of chat id → position among the favorites (0 is the first). Re-read at most every `ttl` ms. */
  function map(force = false) {
    if (!force && Date.now() - lastRead < ttl) return cached;
    lastRead = Date.now();
    const seen = new Set();
    for (const file of sessionFiles()) {
      seen.add(file);
      let st;
      try {
        st = statSync(file);
      } catch {
        continue;
      }
      const cur = sessions.get(file);
      if (cur && cur.mtimeMs === st.mtimeMs && cur.size === st.size) continue;
      let s = null;
      try {
        s = JSON.parse(readFileSync(file, 'utf8'));
      } catch {}
      // keep only what is needed: these files also hold prompts and permissions
      sessions.set(file, { mtimeMs: st.mtimeMs, size: st.size, sessionId: s?.sessionId || null, cliSessionId: typeof s?.cliSessionId === 'string' ? s.cliSessionId : null, starred: s?.isStarred === true, last: Number(s?.lastActivityAt) || 0 });
    }
    for (const f of [...sessions.keys()]) if (!seen.has(f)) sessions.delete(f);

    const pos = new Map(pinnedOrder().map((id, i) => [id, i]));
    const at = (s) => (pos.has(s.sessionId) ? pos.get(s.sessionId) : Number.MAX_SAFE_INTEGER);
    const starred = [...sessions.values()].filter((s) => s.starred && s.cliSessionId).sort((x, y) => at(x) - at(y) || y.last - x.last);
    cached = new Map();
    for (const s of starred) if (!cached.has(s.cliSessionId)) cached.set(s.cliSessionId, cached.size);
    return cached;
  }

  return { map, dir: () => dir };
}
