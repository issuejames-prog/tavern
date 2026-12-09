import { useEffect, useRef, useState } from 'react';
import type { StorySummary } from '@tavern/shared';
import { useSummarizeChat, useUpdateSummary } from '../../api/queries';
import { t } from '../../i18n/zh-TW';
import { relativeTime } from '../../lib/format';
import { Modal } from '../common/Modal';
import { Button, ConfirmDialog, ErrorNote } from '../common/ui';

const S = t.chat.summary;

/** 前情提要: read, edit, or ask the model to fold older messages in (one paid call per click). */
export function SummaryDialog({ chatId, summary, open, onClose }: { chatId: number; summary: StorySummary; open: boolean; onClose: () => void }) {
  const summarize = useSummarizeChat(chatId);
  const save = useUpdateSummary(chatId);
  const [text, setText] = useState(summary.content);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      setText(summary.content);
      setRemaining(null);
      summarize.reset();
      save.reset();
    } else controller.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const run = () => {
    controller.current = new AbortController();
    summarize.mutate(controller.current.signal, {
      onSuccess: ({ chat, remaining: left }) => {
        setText(chat.summary.content);
        setRemaining(left);
      },
    });
  };

  const dirty = text.trim() !== summary.content.trim();
  const error = summarize.error ?? save.error;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={S.title}
      lead={S.lead}
      width={640}
      footer={
        <>
          {summary.content && (
            <Button variant="quiet" className="mr-auto" onClick={() => setConfirmClear(true)} disabled={summarize.isPending}>
              {S.clear}
            </Button>
          )}
          <Button variant="quiet" onClick={onClose}>{t.common.cancel}</Button>
          <Button
            variant="primary"
            disabled={!dirty || save.isPending || summarize.isPending}
            onClick={() => save.mutate(text, { onSuccess: onClose })}
          >
            {S.save}
          </Button>
        </>
      }
    >
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={S.placeholder}
        rows={9}
        disabled={summarize.isPending}
        aria-label={S.title}
        className="prose-chat w-full resize-y rounded-lg border border-line bg-surface px-3 py-2.5 text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent-soft disabled:opacity-60"
      />
      {summary.updated_at && <p className="mt-2 text-xs text-muted">{S.covered(relativeTime(summary.updated_at))}</p>}

      <div className="mt-5 rounded-lg border border-line bg-surface-2/50 p-4">
        <div className="flex flex-wrap items-center gap-3">
          {summarize.isPending ? (
            <>
              <span className="text-sm text-muted">{S.generating}</span>
              <Button variant="ghost" onClick={() => controller.current?.abort()}>{S.stop}</Button>
            </>
          ) : (
            <Button variant="ghost" onClick={run} disabled={dirty}>
              {remaining ? S.generateMore : S.generate}
            </Button>
          )}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted">{S.cost}</p>
        {summarize.isSuccess && <p className="mt-2 text-sm text-accent">{remaining ? S.remaining(remaining) : S.done}</p>}
      </div>
      {error && <div className="mt-4"><ErrorNote message={error.message} /></div>}

      <ConfirmDialog
        open={confirmClear}
        message={S.clearConfirm}
        busy={save.isPending}
        onCancel={() => setConfirmClear(false)}
        onConfirm={() =>
          save.mutate('', {
            onSuccess: () => {
              setConfirmClear(false);
              setText('');
            },
          })
        }
      />
    </Modal>
  );
}
