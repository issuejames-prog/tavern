import type { ChatMessage, MessageRecord } from './api';
import type { CharacterCardV2Data } from './card';
import { MESSAGE_OVERHEAD, substituteVars, type TokenCounter } from './text';

/*
 * Stage-three chat helpers: swipes (alternative versions of a reply, also used for
 * alternate greetings), and picking what a "summarize earlier events" request covers.
 */

/** Swipe list of a message; a message without swipes has exactly one version. */
export function swipesOf(m: Pick<MessageRecord, 'content' | 'swipes'>): string[] {
  return m.swipes?.length ? m.swipes : [m.content];
}

/** Shows version `index` (clamped) of the message. Returns a new record. */
export function selectSwipe<T extends MessageRecord>(m: T, index: number): T {
  const swipes = swipesOf(m);
  const i = Math.min(Math.max(0, index), swipes.length - 1);
  return { ...m, swipes, swipe_id: i, content: swipes[i]! };
}

/** Adds a new version and shows it. */
export function addSwipe<T extends MessageRecord>(m: T, text: string): T {
  const swipes = [...swipesOf(m), text];
  return { ...m, swipes, swipe_id: swipes.length - 1, content: text };
}

/** Replaces the version being shown (edit / continue). */
export function replaceCurrent<T extends MessageRecord>(m: T, text: string): T {
  if (!m.swipes?.length) return { ...m, content: text };
  const swipes = [...m.swipes];
  swipes[m.swipe_id ?? 0] = text;
  return { ...m, swipes, content: text };
}

/** Drops the version being shown; a message keeps at least one. */
export function removeCurrentSwipe<T extends MessageRecord>(m: T): T {
  const swipes = swipesOf(m);
  if (swipes.length < 2) return m;
  const at = m.swipe_id ?? 0;
  const rest = swipes.filter((_, i) => i !== at);
  return selectSwipe({ ...m, swipes: rest }, Math.min(at, rest.length - 1));
}

/** The opening message and the alternate greetings, as swipes of the first message. */
export function greetingSwipes(card: CharacterCardV2Data, vars: { char: string; user: string }): string[] {
  return [card.first_mes, ...card.alternate_greetings]
    .filter((g) => g.trim())
    .map((g) => substituteVars(g, vars));
}

export interface SummaryChunk {
  /** Messages to fold into the summary, oldest first. */
  messages: MessageRecord[];
  /** Messages after the chunk that are still not summarized (another round can cover them). */
  remaining: number;
}

/**
 * Picks the next messages to summarize: everything after the last summarized message,
 * except the newest `keepRecent` (still in the prompt verbatim), oldest first, within `budget` tokens.
 */
export function pickForSummary(
  messages: MessageRecord[],
  uptoId: number | null,
  keepRecent: number,
  budget: number,
  countTokens: TokenCounter,
): SummaryChunk | null {
  const start = uptoId === null ? 0 : messages.findIndex((m) => m.id === uptoId) + 1;
  const candidates = messages.slice(start, Math.max(start, messages.length - keepRecent)).filter((m) => m.content.trim());
  const picked: MessageRecord[] = [];
  let spent = 0;
  for (const m of candidates) {
    const c = countTokens(m.content) + MESSAGE_OVERHEAD;
    if (picked.length && spent + c > budget) break;
    picked.push(m);
    spent += c;
  }
  return picked.length ? { messages: picked, remaining: candidates.length - picked.length } : null;
}

/** The request that asks the model to update the running summary. */
export function summaryRequest(
  instruction: string,
  previous: string,
  chunk: MessageRecord[],
  names: { char: string; user: string },
): ChatMessage[] {
  const transcript = chunk
    .map((m) => `${m.role === 'user' ? names.user : names.char}：${m.content.trim()}`)
    .join('\n');
  const parts = [
    previous.trim() ? `[目前的前情提要]\n${previous.trim()}` : '',
    `[需要整理的對話]\n${transcript}`,
  ].filter(Boolean);
  return [
    { role: 'system', content: substituteVars(instruction, names) },
    { role: 'user', content: parts.join('\n\n') },
  ];
}
