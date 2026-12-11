/** In-Memory-Anwesenheit: worldId -> userId -> Anzahl offener Verbindungen. */
const presence = new Map<string, Map<string, number>>();

export function addPresence(worldId: string, userId: string) {
  let m = presence.get(worldId);
  if (!m) presence.set(worldId, (m = new Map()));
  m.set(userId, (m.get(userId) ?? 0) + 1);
}

export function removePresence(worldId: string, userId: string) {
  const m = presence.get(worldId);
  if (!m) return;
  const n = (m.get(userId) ?? 0) - 1;
  if (n <= 0) m.delete(userId);
  else m.set(userId, n);
  if (m.size === 0) presence.delete(worldId);
}

export function onlineUsers(worldId: string): string[] {
  return [...(presence.get(worldId)?.keys() ?? [])];
}

export function totalOnline(): number {
  const all = new Set<string>();
  for (const m of presence.values()) for (const u of m.keys()) all.add(u);
  return all.size;
}
