import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ChatDetail, GenerateRequest, MessageRecord } from '@tavern/shared';
import { api, ApiRequestError } from '../api';
import { keys } from '../api/queries';
import { t } from '../i18n/zh-TW';

export interface StreamError {
  code: string;
  message: string;
}

/** Which message the running stream writes into, so the page can draw it in place. */
export interface StreamTarget {
  mode: GenerateRequest['mode'];
  /** The reply being regenerated or continued; null = a new reply at the bottom. */
  messageId: number | null;
}

/** Drives one streamed generation and keeps the TanStack Query cache in sync. */
export function useChatStream(chatId: number) {
  const qc = useQueryClient();
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [target, setTarget] = useState<StreamTarget | null>(null);
  const [error, setError] = useState<StreamError | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  /** Adds a new message or replaces an updated one. */
  const upsert = useCallback(
    (msg: MessageRecord) => {
      qc.setQueryData<ChatDetail>(keys.chat(chatId), (old) => {
        if (!old) return old;
        const exists = old.messages.some((m) => m.id === msg.id);
        return { ...old, messages: exists ? old.messages.map((m) => (m.id === msg.id ? msg : m)) : [...old.messages, msg] };
      });
    },
    [qc, chatId],
  );

  // Leaving the page cancels an in-flight generation; the data layer keeps the partial text.
  useEffect(() => () => controllerRef.current?.abort(), [chatId]);

  const run = useCallback(
    async (request: GenerateRequest): Promise<boolean> => {
      if (controllerRef.current) return false;
      const controller = new AbortController();
      controllerRef.current = controller;
      const last = qc.getQueryData<ChatDetail>(keys.chat(chatId))?.messages.at(-1);
      setTarget({
        mode: request.mode,
        messageId: request.mode !== 'send' && last?.role === 'assistant' ? last.id : null,
      });
      setError(null);
      setStreamingText('');
      let accepted = request.mode !== 'send' || !request.content.trim();

      try {
        await api.generate(
          chatId,
          request,
          (event) => {
            switch (event.type) {
              case 'user_saved':
                accepted = true;
                upsert(event.message);
                break;
              case 'prompt':
                qc.setQueryData<ChatDetail>(keys.chat(chatId), (old) => (old ? { ...old, last_prompt: event.info } : old));
                break;
              case 'delta':
                setStreamingText((prev) => (prev ?? '') + event.text);
                break;
              case 'done':
                upsert(event.message);
                setStreamingText(null);
                break;
              case 'error':
                if (event.partial) upsert(event.partial);
                setError({ code: event.code, message: event.message });
                setStreamingText(null);
                break;
            }
          },
          controller.signal,
        );
      } catch (err) {
        setError({
          code: err instanceof ApiRequestError ? err.code : 'UNKNOWN',
          message: err instanceof Error ? err.message : t.errors.unknown,
        });
      } finally {
        controllerRef.current = null;
        setStreamingText(null);
        setTarget(null);
        // Aborted or not, the stored chat is the truth (partial replies, swipes, usage).
        void qc.invalidateQueries({ queryKey: keys.chat(chatId) });
        void qc.invalidateQueries({ queryKey: keys.chats, exact: true });
        void qc.invalidateQueries({ queryKey: keys.settings });
      }
      return accepted;
    },
    [chatId, upsert, qc],
  );

  const send = useCallback((content: string) => run({ mode: 'send', content }), [run]);
  const stop = useCallback(() => controllerRef.current?.abort(), []);

  return {
    send,
    regenerate: useCallback(() => run({ mode: 'regenerate' }), [run]),
    continueReply: useCallback(() => run({ mode: 'continue' }), [run]),
    stop,
    streamingText,
    target,
    isStreaming: streamingText !== null,
    error,
    clearError: () => setError(null),
  };
}
