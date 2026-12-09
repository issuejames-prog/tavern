import {
  greetingSwipes,
  removeCurrentSwipe,
  replaceCurrent,
  selectSwipe,
  type AuthorNote,
  type ChatDetail,
  type MessageRecord,
} from '@tavern/shared';
import { t } from '../i18n/zh-TW';
import { lastPromptByChat, previewPrompt } from './browser-chat';
import {
  addMessage,
  chatMessages,
  findCharacter,
  findChat,
  findMessage,
  newChat,
  nextId,
  now,
  persist,
  putMessage,
  state,
  toChatSummary,
} from './browser-store';
import { summarizeChat, updateSummary } from './browser-summary';
import { ready } from './browser-util';
import { ApiRequestError, type TavernApi } from './types';

/* Chats and the stage-three message operations: edit, delete, swipe, branch, summary (CLAUDE.md §3.3). */

export function chatDetail(id: number): ChatDetail {
  const chat = findChat(id);
  return {
    ...toChatSummary(chat),
    author_note: chat.author_note,
    summary: chat.summary,
    messages: chatMessages(id),
    last_prompt: lastPromptByChat.get(id)?.info ?? null,
  };
}

const intIn = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;

/** Only the newest reply can get new versions; older ones keep the version that was shown. */
function requireLastReply(chatId: number, messageId: number): MessageRecord {
  const m = findMessage(chatId, messageId);
  if (chatMessages(chatId).at(-1)?.id !== m.id) throw new ApiRequestError('NOT_LAST', t.data.errors.notLast);
  return m;
}

export const chatApi: Pick<
  TavernApi,
  | 'listChats'
  | 'getChat'
  | 'createChat'
  | 'deleteChat'
  | 'renameChat'
  | 'updateAuthorNote'
  | 'editMessage'
  | 'deleteMessage'
  | 'swipeMessage'
  | 'deleteSwipe'
  | 'branchChat'
  | 'previewPrompt'
  | 'getLastPrompt'
  | 'summarizeChat'
  | 'updateSummary'
> = {
  listChats: ready(async () => [...state.chats].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(toChatSummary)),

  getChat: ready(async (id: number) => chatDetail(id)),

  createChat: ready(async (characterId: number) => {
    const ch = findCharacter(characterId);
    const name = ch.card.data.name;
    const date = new Date().toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric' });
    const chat = newChat(characterId, t.data.chatTitle(name, date));
    state.chats.push(chat);
    // The opening message and the alternate greetings become swipes of the first message.
    const greetings = greetingSwipes(ch.card.data, { char: name, user: state.settings.user_name });
    if (greetings.length) addMessage(chat.id, 'assistant', greetings[0]!, { swipes: greetings, swipe_id: 0 });
    await persist();
    return chatDetail(chat.id);
  }),

  deleteChat: ready(async (id: number) => {
    state.chats = state.chats.filter((c) => c.id !== id);
    state.messages = state.messages.filter((m) => m.chat_id !== id);
    lastPromptByChat.delete(id);
    await persist();
  }),

  renameChat: ready(async (id: number, title: string) => {
    if (!title.trim()) throw new ApiRequestError('BAD_VALUE', t.data.errors.nameRequired);
    findChat(id).title = title.trim();
    await persist();
    return chatDetail(id);
  }),

  updateAuthorNote: ready(async (chatId: number, note: AuthorNote) => {
    const E = t.data.errors;
    if (!intIn(note.depth, 0, 100)) throw new ApiRequestError('BAD_VALUE', E.noteDepth);
    if (!intIn(note.frequency, 0, 100)) throw new ApiRequestError('BAD_VALUE', E.noteFrequency);
    findChat(chatId).author_note = { content: note.content, depth: note.depth, frequency: note.frequency };
    await persist();
    return chatDetail(chatId);
  }),

  editMessage: ready(async (chatId: number, messageId: number, content: string) => {
    if (!content.trim()) throw new ApiRequestError('BAD_VALUE', t.data.errors.emptyMessage);
    const m = findMessage(chatId, messageId);
    putMessage({ ...replaceCurrent(m, content), status: m.status === 'error' ? 'complete' : m.status });
    await persist();
    return chatDetail(chatId);
  }),

  deleteMessage: ready(async (chatId: number, messageId: number) => {
    const chat = findChat(chatId);
    const list = chatMessages(chatId);
    const i = list.findIndex((m) => m.id === messageId);
    if (i < 0) throw new ApiRequestError('NOT_FOUND', t.data.notFound.message, 404);
    // Keep the summary anchored to a message that still exists.
    if (chat.summary.upto_message_id === messageId) chat.summary.upto_message_id = list[i - 1]?.id ?? null;
    const next = list[i + 1];
    if (next) putMessage({ ...next, parent_id: list[i]!.parent_id });
    state.messages = state.messages.filter((m) => m.id !== messageId);
    chat.updated_at = now();
    await persist();
    return chatDetail(chatId);
  }),

  swipeMessage: ready(async (chatId: number, messageId: number, index: number) => {
    const m = findMessage(chatId, messageId);
    putMessage(selectSwipe(m, index));
    await persist();
    return chatDetail(chatId);
  }),

  deleteSwipe: ready(async (chatId: number, messageId: number) => {
    putMessage(removeCurrentSwipe(requireLastReply(chatId, messageId)));
    await persist();
    return chatDetail(chatId);
  }),

  branchChat: ready(async (chatId: number, messageId: number) => {
    const source = findChat(chatId);
    const list = chatMessages(chatId);
    const cut = list.findIndex((m) => m.id === messageId);
    if (cut < 0) throw new ApiRequestError('NOT_FOUND', t.data.notFound.message, 404);
    const branch = newChat(source.character_id, t.data.branchTitle(source.title));
    branch.author_note = { ...source.author_note };
    state.chats.push(branch);

    const idMap = new Map<number, number>();
    let parent: number | null = null;
    for (const m of list.slice(0, cut + 1)) {
      const copy: MessageRecord = { ...structuredClone(m), id: nextId(), chat_id: branch.id, parent_id: parent };
      idMap.set(m.id, copy.id);
      parent = copy.id;
      state.messages.push(copy);
    }
    // The summary only carries over if it does not describe events after the branch point.
    const upto = source.summary.upto_message_id;
    if (source.summary.content && (upto === null || idMap.has(upto))) {
      branch.summary = { ...source.summary, upto_message_id: upto === null ? null : idMap.get(upto)! };
    }
    await persist();
    return chatDetail(branch.id);
  }),

  previewPrompt: ready(previewPrompt),

  getLastPrompt: ready(async (chatId: number) => lastPromptByChat.get(chatId) ?? null),

  summarizeChat: ready(async (chatId: number, signal: AbortSignal) => {
    const outcome = await summarizeChat(chatId, signal);
    return { chat: chatDetail(chatId), remaining: outcome.remaining };
  }),

  updateSummary: ready(async (chatId: number, content: string) => {
    await updateSummary(chatId, content);
    return chatDetail(chatId);
  }),
};
