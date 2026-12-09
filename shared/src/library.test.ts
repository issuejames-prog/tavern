import { describe, expect, it } from 'vitest';
import type { CharacterSummary, ChatSummary } from './api';
import { filterCharacters, filterChats, tagCounts } from './library';

const ch = (id: number, name: string, extra: Partial<CharacterSummary> = {}): CharacterSummary => ({
  id,
  name,
  description: '',
  tags: [],
  avatar_color: 'sage',
  avatar_url: null,
  world_book_id: null,
  updated_at: '2026-12-01T00:00:00Z',
  creator: '',
  chat_count: 0,
  last_chat_id: null,
  last_chat_at: null,
  ...extra,
});

const list = [
  ch(1, '莉瑟爾', { tags: ['西方奇幻', '冒險'], last_chat_at: '2026-12-05T00:00:00Z' }),
  ch(2, '阿暖', { tags: ['日常'], updated_at: '2026-12-08T00:00:00Z' }),
  ch(3, 'Aster', { tags: ['冒險'], creator: 'Mira', last_chat_at: '2026-12-07T00:00:00Z' }),
];

describe('character library', () => {
  it('sorts by last chat, then by edit time for characters never chatted with', () => {
    expect(filterCharacters(list, { sort: 'recent' }).map((c) => c.id)).toEqual([3, 1, 2]);
    expect(filterCharacters(list, { sort: 'updated' }).map((c) => c.id)[0]).toBe(2);
  });

  it('searches names, tags and creator (case-insensitive, every word must match)', () => {
    expect(filterCharacters(list, { query: 'aster' }).map((c) => c.id)).toEqual([3]);
    expect(filterCharacters(list, { query: '奇幻' }).map((c) => c.id)).toEqual([1]);
    expect(filterCharacters(list, { query: 'mira 冒險' }).map((c) => c.id)).toEqual([3]);
    expect(filterCharacters(list, { query: '冒險 日常' })).toHaveLength(0);
  });

  it('filters by tag and counts tags', () => {
    expect(filterCharacters(list, { tag: '冒險' }).map((c) => c.id).sort()).toEqual([1, 3]);
    expect(tagCounts(list)[0]).toEqual({ tag: '冒險', count: 2 });
  });

  it('searches chats by character, title and last message', () => {
    const chats = [
      { id: 1, title: '王冠失竊案', character_name: '莉瑟爾', last_message: '灰燼森林' },
      { id: 2, title: '午後', character_name: '阿暖', last_message: '麥芽在睡覺' },
    ] as ChatSummary[];
    expect(filterChats(chats, '森林').map((c) => c.id)).toEqual([1]);
    expect(filterChats(chats, '阿暖').map((c) => c.id)).toEqual([2]);
    expect(filterChats(chats, '')).toHaveLength(2);
  });
});
