import {
  addSwipe,
  assemblePrompt,
  estimateTokens,
  readCharacterNote,
  replaceCurrent,
  scanWorldBooks,
  selectWorldSnippets,
  worldBudget,
  type GenerateRequest,
  type MessageRecord,
  type PromptInfo,
  type PromptPreview,
  type StreamEvent,
  type TokenUsage,
} from '@tavern/shared';
import { t } from '../i18n/zh-TW';
import { BrowserLlmError, streamCompletion } from './browser-llm';
import {
  addMessage,
  chatMessages,
  currentProfile,
  ensureReady,
  findCharacter,
  findChat,
  getApiKey,
  persist,
  putMessage,
  state,
  usageToday,
} from './browser-store';
import { ApiRequestError } from './types';

export const DAILY_LIMIT = 300;

/** The last prompt sent per chat, for the budget meter and the preview (not persisted). */
export const lastPromptByChat = new Map<number, PromptPreview>();

/** What the request works on, derived from the chat as it is now. */
interface Turn {
  /** Messages sent as history (oldest first). */
  history: MessageRecord[];
  /** New user text; null when the model goes on without one. */
  latest: string | null;
  /** Reply that gets a new version (regenerate) or more text (continue); null = a new reply. */
  target: MessageRecord | null;
  continueFrom: string | null;
}

function turnFor(chatId: number, req: GenerateRequest): Turn {
  const msgs = chatMessages(chatId).filter((m) => m.content.trim());
  const last = msgs.at(-1);
  if (req.mode === 'send') {
    return { history: msgs, latest: req.content.trim() ? req.content : null, target: null, continueFrom: null };
  }
  if (!last) throw new ApiRequestError('NOTHING_TO_CONTINUE', t.browser.errors.nothingToContinue);
  if (req.mode === 'continue') {
    if (last.role !== 'assistant') throw new ApiRequestError('NOTHING_TO_CONTINUE', t.browser.errors.nothingToContinue);
    return { history: msgs.slice(0, -1), latest: null, target: last, continueFrom: last.content };
  }
  // regenerate: a new version of the last reply, or a reply to a trailing user message.
  const target = last.role === 'assistant' ? last : null;
  const rest = target ? msgs.slice(0, -1) : msgs;
  const tail = rest.at(-1);
  return tail?.role === 'user'
    ? { history: rest.slice(0, -1), latest: tail.content, target, continueFrom: null }
    : { history: rest, latest: null, target, continueFrom: null };
}

/** Steps 2–5 of CLAUDE.md §4.1: everything up to the API call. Also used by the preview. */
function buildPrompt(chatId: number, turn: Turn): PromptPreview {
  const chat = findChat(chatId);
  const character = findCharacter(chat.character_id);
  const card = character.card.data;
  const profile = currentProfile();
  const settings = state.settings;
  const budget = profile.context_tokens - profile.params.max_tokens;

  // World books: global ones plus the one linked to this character, scanned with the global settings.
  const books = state.worlds.filter((w) => w.global || w.id === character.world_book_id);
  const texts = [...turn.history.map((m) => m.content), turn.latest ?? turn.continueFrom ?? ''];
  const activated = scanWorldBooks(books, texts.slice(0, -1), texts.at(-1)!, settings.world);
  const wBudget = worldBudget(settings.world, budget);
  const selected = selectWorldSnippets(activated, estimateTokens, wBudget);

  // Author's note frequency: every N-th user message (1 = always, 0 = never).
  const userTurns = turn.history.filter((m) => m.role === 'user').length + (turn.latest !== null ? 1 : 0);
  const an = chat.author_note;
  const authorNoteOn = an.content.trim() !== '' && an.frequency > 0 && userTurns > 0 && userTurns % an.frequency === 0;
  const charNote = readCharacterNote(card);

  const assembled = assemblePrompt({
    systemPrompt: settings.system_prompt,
    card,
    userName: settings.user_name,
    userPersona: settings.user_persona,
    summary: chat.summary.content,
    world: selected.snippets,
    worldBudget: wBudget,
    history: turn.history.map((m) => ({ role: m.role, content: m.content })),
    latestUser: turn.latest,
    continueFrom: turn.continueFrom,
    characterNote: charNote.prompt.trim() ? { content: charNote.prompt, depth: charNote.depth, label: t.notes.character } : null,
    // Even when the note text is skipped this turn, its depth still anchors "author's note" world entries.
    authorNote: { content: authorNoteOn ? an.content : '', depth: an.depth, label: t.notes.author },
    budget,
    countTokens: estimateTokens,
  });

  // Cut messages the summary does not cover yet → the chat suggests 整理前情.
  const dropped = turn.history.slice(0, assembled.report.historyDropped);
  const upto = chat.summary.upto_message_id;
  const unsummarized = upto === null ? dropped.length : dropped.filter((m) => m.id > upto).length;

  const info: PromptInfo = {
    tokens: assembled.tokens,
    budget,
    world_included: assembled.report.worldLabels,
    notes: assembled.report.notes,
    world_dropped: assembled.report.worldDropped + selected.dropped,
    history_dropped: assembled.report.historyDropped,
    examples_dropped: assembled.report.examplesDropped,
    summary_included: chat.summary.content.trim() !== '',
    unsummarized_dropped: unsummarized,
    over_budget: assembled.report.overBudget,
  };
  return { info, messages: assembled.messages };
}

/** The prompt the next send would use (with `draft` as the new message). Nothing is saved or sent. */
export async function previewPrompt(chatId: number, draft: string): Promise<PromptPreview> {
  await ensureReady();
  const last = chatMessages(chatId).filter((m) => m.content.trim()).at(-1);
  // An empty draft after a user message means "reply to it", like the regenerate button.
  const req: GenerateRequest = !draft.trim() && last?.role === 'user' ? { mode: 'regenerate' } : { mode: 'send', content: draft };
  return buildPrompt(chatId, turnFor(chatId, req));
}

/** Common checks before any paid call. */
export function requireKeyAndQuota(): string {
  const apiKey = getApiKey();
  if (!apiKey) throw new ApiRequestError('MISSING_API_KEY', t.browser.errors.missingKey);
  if (usageToday().requests >= DAILY_LIMIT) throw new ApiRequestError('DAILY_LIMIT', t.browser.errors.dailyLimit(DAILY_LIMIT));
  return apiKey;
}

/** One generation — the steps of CLAUDE.md §4.1, in order. */
export async function generate(
  chatId: number,
  req: GenerateRequest,
  onEvent: (e: StreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  await ensureReady();
  findChat(chatId);
  let turn = turnFor(chatId, req);

  // 1. Save the user's message first so a failure never loses it.
  if (req.mode === 'send' && turn.latest !== null) {
    const userMsg = addMessage(chatId, 'user', req.content);
    await persist();
    onEvent({ type: 'user_saved', message: userMsg });
  }

  let partial = '';
  /** Writes what arrived into the chat: a new reply, a new version, or more text on the last reply. */
  const store = (status: MessageRecord['status'], usage: TokenUsage | null, promptTokens: number | null): MessageRecord => {
    const meta = { status, prompt_tokens: usage?.prompt_tokens ?? promptTokens, completion_tokens: usage?.completion_tokens ?? null };
    if (!turn.target) return addMessage(chatId, 'assistant', partial, meta);
    const base = turn.continueFrom !== null ? replaceCurrent(turn.target, turn.target.content + partial) : addSwipe(turn.target, partial);
    return putMessage({ ...base, ...meta });
  };
  const fail = async (code: string, message: string) => {
    const saved = partial ? store('error', null, null) : null;
    await persist();
    onEvent({ type: 'error', code, message, partial: saved });
  };

  let apiKey: string;
  let prompt: PromptPreview;
  try {
    apiKey = requireKeyAndQuota();
    // 2–5. Character, history, world books, assembly within budget.
    prompt = buildPrompt(chatId, turn);
  } catch (err) {
    if (err instanceof ApiRequestError) return fail(err.code, err.message);
    throw err;
  }
  lastPromptByChat.set(chatId, prompt);
  onEvent({ type: 'prompt', info: prompt.info });

  // 6. Stream from the provider.
  const profile = currentProfile();
  let usage: TokenUsage | null = null;
  usageToday().requests += 1;
  try {
    for await (const text of streamCompletion({
      profile,
      apiKey,
      messages: prompt.messages,
      params: profile.params,
      signal,
      onUsage: (u) => (usage = u),
    })) {
      partial += text;
      onEvent({ type: 'delta', text });
    }
  } catch (err) {
    if (!signal.aborted) {
      if (err instanceof BrowserLlmError) return fail(err.code, err.message);
      return fail('GENERATION_FAILED', t.browser.errors.generic(err instanceof Error ? err.message : ''));
    }
  }

  // 7. Save the reply; an aborted stream keeps whatever arrived.
  if (!partial) {
    await persist();
    return;
  }
  // The target may have been swiped meanwhile; continue from the stored copy.
  if (turn.target) turn = { ...turn, target: chatMessages(chatId).find((m) => m.id === turn.target!.id) ?? turn.target };
  const reply = store(signal.aborted ? 'aborted' : 'complete', usage as TokenUsage | null, prompt.info.tokens);
  await persist();
  if (!signal.aborted) onEvent({ type: 'done', message: reply, usage });
}
