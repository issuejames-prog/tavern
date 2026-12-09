import { useEffect, useRef, type KeyboardEvent } from 'react';
import { t } from '../../i18n/zh-TW';
import { Button } from '../common/ui';

interface Props {
  text: string;
  setText: (v: string | ((cur: string) => string)) => void;
  streaming: boolean;
  onSend: (text: string) => Promise<boolean>;
  onStop: () => void;
  /** Extend the last reply (shown when the box is empty and the last message is the character's). */
  onContinue?: () => void;
  /** Let the character go on without a new message. */
  onNext?: () => void;
}

export function ChatComposer({ text, setText, streaming, onSend, onStop, onContinue, onNext }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Grow with content up to ~8 lines.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [text]);

  const submit = async () => {
    const content = text.trim();
    if (!content || streaming) return;
    setText('');
    const accepted = await onSend(content);
    // If the message was never saved, give the text back so nothing is lost.
    if (!accepted) setText((cur) => cur || content);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    }
  };

  const empty = !text.trim();

  return (
    <div className="mx-auto w-full max-w-3xl">
      {empty && !streaming && (onContinue || onNext) && (
        <div className="mb-2 flex flex-wrap items-center gap-1 text-sm" aria-label={t.chat.emptyComposerHint}>
          {onContinue && (
            <Button variant="quiet" className="min-h-9 px-3" title={t.chat.continueReplyHint} onClick={onContinue}>
              ↳ {t.chat.continueReply}
            </Button>
          )}
          {onNext && (
            <Button variant="quiet" className="min-h-9 px-3" title={t.chat.nextReplyHint} onClick={onNext}>
              ⋯ {t.chat.nextReply}
            </Button>
          )}
        </div>
      )}
      <div className="flex items-end gap-2 rounded-lg border border-line bg-surface p-2 shadow-[0_8px_30px_-12px_rgb(0_0_0/0.12)] focus-within:border-accent">
        <textarea
          ref={ref}
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t.chat.placeholder}
          className="max-h-[220px] min-h-11 flex-1 resize-none bg-transparent px-3 py-2.5 leading-relaxed text-ink placeholder:text-muted/70 focus:outline-none"
          aria-label={t.chat.placeholder}
        />
        {streaming ? (
          <Button variant="ghost" onClick={onStop}>
            <span className="size-2.5 rounded-[2px] bg-current" aria-hidden />
            {t.chat.stop}
          </Button>
        ) : (
          <Button variant="primary" onClick={() => void submit()} disabled={empty}>
            {t.chat.send}
          </Button>
        )}
      </div>
    </div>
  );
}
