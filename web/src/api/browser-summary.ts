import { estimateTokens, pickForSummary, summaryRequest, type StorySummary } from '@tavern/shared';
import { t } from '../i18n/zh-TW';
import { requireKeyAndQuota } from './browser-chat';
import { BrowserLlmError, streamCompletion } from './browser-llm';
import { chatMessages, currentProfile, ensureReady, findCharacter, findChat, now, persist, state, usageToday } from './browser-store';
import { ApiRequestError } from './types';

/*
 * 前情提要: the model folds older messages into a running summary, only when the user
 * presses the button (CLAUDE.md §6.3 — no background calls). The newest messages stay
 * out of it because they are still sent verbatim.
 */

export const SUMMARY_KEEP_RECENT = 4;
// Room for the instruction, the previous summary and the reply.
const SUMMARY_RESERVE = 400;

export interface SummarizeOutcome {
  summary: StorySummary;
  /** Unsummarized messages left after this round (press again to fold them in). */
  remaining: number;
}

export async function summarizeChat(chatId: number, signal: AbortSignal): Promise<SummarizeOutcome> {
  await ensureReady();
  const chat = findChat(chatId);
  const apiKey = requireKeyAndQuota();
  const profile = currentProfile();
  const previous = chat.summary.content;
  const budget = profile.context_tokens - profile.params.max_tokens - estimateTokens(previous) - SUMMARY_RESERVE;

  const chunk = pickForSummary(chatMessages(chatId), chat.summary.upto_message_id, SUMMARY_KEEP_RECENT, budget, estimateTokens);
  if (!chunk) throw new ApiRequestError('NOTHING_TO_SUMMARIZE', t.chat.summary.errors.nothing(SUMMARY_KEEP_RECENT));

  const names = { char: findCharacter(chat.character_id).card.data.name, user: state.settings.user_name };
  const messages = summaryRequest(state.settings.summary_prompt, previous, chunk.messages, names);

  let text = '';
  usageToday().requests += 1;
  try {
    for await (const piece of streamCompletion({
      profile,
      apiKey,
      messages,
      // A summary should be faithful rather than creative.
      params: { ...profile.params, temperature: Math.min(profile.params.temperature, 0.5) },
      signal,
      onUsage: () => {},
    })) {
      text += piece;
    }
  } catch (err) {
    if (signal.aborted) throw new ApiRequestError('ABORTED', t.chat.summary.errors.aborted);
    if (err instanceof BrowserLlmError) throw new ApiRequestError(err.code, err.message);
    throw new ApiRequestError('GENERATION_FAILED', t.browser.errors.generic(err instanceof Error ? err.message : ''));
  }
  if (signal.aborted) throw new ApiRequestError('ABORTED', t.chat.summary.errors.aborted);
  if (!text.trim()) throw new ApiRequestError('EMPTY_SUMMARY', t.chat.summary.errors.empty);

  chat.summary = { content: text.trim(), upto_message_id: chunk.messages.at(-1)!.id, updated_at: now() };
  await persist();
  return { summary: chat.summary, remaining: chunk.remaining };
}

/** Manual edit; keeps how far the summary reaches unless told otherwise. Empty text clears it. */
export async function updateSummary(chatId: number, content: string): Promise<StorySummary> {
  await ensureReady();
  const chat = findChat(chatId);
  chat.summary = content.trim()
    ? { ...chat.summary, content: content.trim(), updated_at: now() }
    : { content: '', upto_message_id: null, updated_at: null };
  await persist();
  return chat.summary;
}
