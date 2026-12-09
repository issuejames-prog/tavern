import type { CharacterSummary, ChatSummary } from './api';

/* Search, filter and sort for the hall (大廳) and the character library. */

export type CharacterSort = 'recent' | 'updated' | 'name';

const norm = (s: string) => s.toLowerCase().normalize('NFKC');

/** Every word of the query must appear somewhere (name, tags, creator, description). */
function matches(query: string, fields: (string | null | undefined)[]): boolean {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = norm(fields.filter(Boolean).join('\n'));
  return words.every((w) => hay.includes(w));
}

export function filterCharacters(
  list: CharacterSummary[],
  opts: { query?: string; tag?: string | null; sort?: CharacterSort },
): CharacterSummary[] {
  const out = list.filter(
    (c) => (!opts.tag || c.tags.includes(opts.tag)) && matches(opts.query ?? '', [c.name, c.tags.join(' '), c.creator, c.description]),
  );
  const byName = (a: CharacterSummary, b: CharacterSummary) => a.name.localeCompare(b.name, 'zh-Hant');
  switch (opts.sort ?? 'recent') {
    case 'name':
      return out.sort(byName);
    case 'updated':
      return out.sort((a, b) => b.updated_at.localeCompare(a.updated_at) || byName(a, b));
    case 'recent':
      // Characters never chatted with go after the others, most recently edited first.
      return out.sort(
        (a, b) =>
          (b.last_chat_at ?? '').localeCompare(a.last_chat_at ?? '') || b.updated_at.localeCompare(a.updated_at) || byName(a, b),
      );
  }
}

/** Tags in use, most common first (ties by name). */
export function tagCounts(list: CharacterSummary[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const c of list) for (const tag of new Set(c.tags.map((x) => x.trim()).filter(Boolean))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-Hant'));
}

export function filterChats(list: ChatSummary[], query: string): ChatSummary[] {
  return list.filter((c) => matches(query, [c.character_name, c.title, c.last_message]));
}
