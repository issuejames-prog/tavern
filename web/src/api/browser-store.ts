import {
  DEFAULT_AUTHOR_NOTE,
  DEFAULT_CONTEXT_TOKENS,
  DEFAULT_GEN_PARAMS,
  DEFAULT_WORLD_SETTINGS,
  EMPTY_SUMMARY,
  type CharacterDetail,
  type ChatSummary,
  type MessageRecord,
  type ModelProfile,
  type WorldBook,
  type WorldBookSummary,
} from '@tavern/shared';
import { t } from '../i18n/zh-TW';
import { avatarKey, getBlob, loadState, saveState, STATE_VERSION, type BrowserState, type StoredCharacter, type StoredChat } from './browser-db';
import { DEFAULT_PROVIDER } from './browser-llm';
import { sampleCharacters, sampleWorlds } from './sample-data';
import { ApiRequestError } from './types';

// In-memory working copy of the database plus small helpers shared by the API modules.

export const now = () => new Date().toISOString();
export const today = () => new Date().toISOString().slice(0, 10);

export function initialState(): BrowserState {
  const worlds = sampleWorlds(now());
  return {
    version: STATE_VERSION,
    seq: 100,
    characters: sampleCharacters(worlds).map((s, i) => ({
      id: i + 1,
      card: s.card,
      avatar_color: s.color,
      has_avatar: false,
      world_book_id: s.world_book_id,
      updated_at: now(),
    })),
    chats: [],
    messages: [],
    worlds,
    settings: {
      user_name: t.data.defaultUserName,
      user_persona: '',
      system_prompt: t.data.defaultSystemPrompt,
      summary_prompt: t.data.defaultSummaryPrompt,
      world: { ...DEFAULT_WORLD_SETTINGS },
    },
    profile: { id: 1, ...DEFAULT_PROVIDER, params: { ...DEFAULT_GEN_PARAMS }, context_tokens: DEFAULT_CONTEXT_TOKENS },
    usage: { day: today(), requests: 0 },
  };
}

/** Values that upgrade() fills in for data saved by older versions. */
export const STATE_DEFAULTS = { summaryPrompt: t.data.defaultSummaryPrompt };

export let state: BrowserState = initialState();
const avatarUrls = new Map<number, string>();

let ready: Promise<void> | null = null;
/** Every API call awaits this first: loads IndexedDB (and migrates old data) once. */
export function ensureReady(): Promise<void> {
  ready ??= (async () => {
    state = (await loadState(STATE_DEFAULTS)) ?? initialState();
    await Promise.all(state.characters.filter((c) => c.has_avatar).map((c) => refreshAvatarUrl(c.id)));
  })();
  return ready;
}

export function replaceState(next: BrowserState) {
  state = next;
}

export function persist(): Promise<void> {
  return saveState(state);
}

export const nextId = () => ++state.seq;

// ---------- API key (kept apart from app data so backups never contain it) ----------

const API_KEY_KEY = 'tavern-openrouter-key';
let memoryKey: string | null = null;

export function getApiKey(): string | null {
  try {
    return localStorage.getItem(API_KEY_KEY) ?? memoryKey;
  } catch {
    return memoryKey;
  }
}

export function setApiKey(key: string) {
  const trimmed = key.trim();
  memoryKey = trimmed || null;
  try {
    if (trimmed) localStorage.setItem(API_KEY_KEY, trimmed);
    else localStorage.removeItem(API_KEY_KEY);
  } catch {
    // storage blocked: the key lives in memory for this tab only
  }
}

export const currentProfile = (): ModelProfile => ({ ...state.profile, key_present: Boolean(getApiKey()) });

// ---------- avatars ----------

export async function refreshAvatarUrl(characterId: number): Promise<void> {
  forgetAvatarUrl(characterId);
  const blob = await getBlob(avatarKey(characterId));
  if (blob) avatarUrls.set(characterId, URL.createObjectURL(blob));
}

export function forgetAvatarUrl(characterId: number) {
  const old = avatarUrls.get(characterId);
  if (old) URL.revokeObjectURL(old);
  avatarUrls.delete(characterId);
}

// ---------- lookups and mapping to API types ----------

export function findCharacter(id: number): StoredCharacter {
  const c = state.characters.find((x) => x.id === id);
  if (!c) throw new ApiRequestError('NOT_FOUND', t.data.notFound.character, 404);
  return c;
}

export function findWorld(id: number): WorldBook {
  const w = state.worlds.find((x) => x.id === id);
  if (!w) throw new ApiRequestError('NOT_FOUND', t.data.notFound.world, 404);
  return w;
}

export function findChat(id: number): StoredChat {
  const chat = state.chats.find((c) => c.id === id);
  if (!chat) throw new ApiRequestError('NOT_FOUND', t.data.notFound.chat, 404);
  return chat;
}

export function toCharacterDetail(c: StoredCharacter): CharacterDetail {
  const chats = state.chats.filter((x) => x.character_id === c.id);
  const latest = chats.reduce<StoredChat | null>((a, b) => (!a || b.updated_at > a.updated_at ? b : a), null);
  return {
    id: c.id,
    name: c.card.data.name,
    description: c.card.data.description,
    tags: c.card.data.tags,
    avatar_color: c.avatar_color,
    avatar_url: avatarUrls.get(c.id) ?? null,
    world_book_id: c.world_book_id,
    updated_at: c.updated_at,
    creator: c.card.data.creator,
    chat_count: chats.length,
    last_chat_id: latest?.id ?? null,
    last_chat_at: latest?.updated_at ?? null,
    card: c.card,
  };
}

export function toChatSummary(chat: StoredChat): ChatSummary {
  const ch = findCharacter(chat.character_id);
  const messages = chatMessages(chat.id);
  const last = messages.at(-1);
  return {
    id: chat.id,
    title: chat.title,
    character_id: chat.character_id,
    character_name: ch.card.data.name,
    avatar_color: ch.avatar_color,
    avatar_url: avatarUrls.get(ch.id) ?? null,
    updated_at: chat.updated_at,
    last_message: last?.content ?? null,
    message_count: messages.length,
  };
}

export function toWorldSummary(w: WorldBook): WorldBookSummary {
  return {
    id: w.id,
    name: w.name,
    description: w.description,
    global: w.global,
    entry_count: w.entries.length,
    enabled_count: w.entries.filter((e) => e.enabled !== false).length,
    linked_characters: state.characters.filter((c) => c.world_book_id === w.id).map((c) => c.card.data.name),
    updated_at: w.updated_at,
  };
}

export function newChat(characterId: number, title: string): StoredChat {
  return {
    id: nextId(),
    title,
    character_id: characterId,
    author_note: { ...DEFAULT_AUTHOR_NOTE },
    summary: { ...EMPTY_SUMMARY },
    updated_at: now(),
  };
}

export const chatMessages = (chatId: number) => state.messages.filter((m) => m.chat_id === chatId);

export function findMessage(chatId: number, messageId: number): MessageRecord {
  const m = state.messages.find((x) => x.id === messageId && x.chat_id === chatId);
  if (!m) throw new ApiRequestError('NOT_FOUND', t.data.notFound.message, 404);
  return m;
}

/** Swaps a stored message for an updated copy (swipe helpers return new records). */
export function putMessage(next: MessageRecord): MessageRecord {
  const i = state.messages.findIndex((m) => m.id === next.id);
  if (i >= 0) state.messages[i] = next;
  touchChat(next.chat_id);
  return next;
}

export function touchChat(chatId: number) {
  const chat = state.chats.find((c) => c.id === chatId);
  if (chat) chat.updated_at = now();
}

export function addMessage(
  chatId: number,
  role: MessageRecord['role'],
  content: string,
  extra: Partial<Pick<MessageRecord, 'status' | 'prompt_tokens' | 'completion_tokens' | 'swipes' | 'swipe_id'>> = {},
): MessageRecord {
  const prev = state.messages.filter((m) => m.chat_id === chatId).at(-1);
  const msg: MessageRecord = {
    id: nextId(),
    chat_id: chatId,
    parent_id: prev?.id ?? null,
    role,
    content,
    status: extra.status ?? 'complete',
    prompt_tokens: extra.prompt_tokens ?? null,
    completion_tokens: extra.completion_tokens ?? null,
    created_at: now(),
    ...(extra.swipes && extra.swipes.length > 1 ? { swipes: extra.swipes, swipe_id: extra.swipe_id ?? 0 } : {}),
  };
  state.messages.push(msg);
  touchChat(chatId);
  return msg;
}

export function usageToday() {
  if (state.usage.day !== today()) state.usage = { day: today(), requests: 0 };
  return state.usage;
}

/** Reads a File into bytes (works in every current browser). */
export async function fileBytes(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

/** Turns arbitrary text into a safe download file name. */
export function safeFileName(name: string, ext: string): string {
  const base = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').trim() || 'tavern';
  return `${base}.${ext}`;
}
