import { useEffect, useState } from 'react';
import type { PromptPreview } from '@tavern/shared';
import { estimateTokens } from '@tavern/shared';
import { api } from '../../api';
import { t } from '../../i18n/zh-TW';
import { Modal } from '../common/Modal';
import { Button, ErrorNote, Spinner } from '../common/ui';

const P = t.chat.preview;

/** Every message of the prompt, top to bottom — to check the layout of CLAUDE.md §4.1 against reality. */
export function PromptPreviewDialog({ chatId, draft, open, onClose }: { chatId: number; draft: string; open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<'next' | 'last'>('next');
  const [data, setData] = useState<PromptPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    setError(null);
    (tab === 'next' ? api.previewPrompt(chatId, draft) : api.getLastPrompt(chatId))
      .then((p) => alive && setData(p))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open, tab, chatId, draft]);

  const copyAll = () =>
    data && void navigator.clipboard.writeText(data.messages.map((m) => `### ${P.roles[m.role]}\n${m.content}`).join('\n\n')).catch(() => {});

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={P.title}
      lead={P.lead}
      width={760}
      footer={
        <>
          {data && <span className="mr-auto text-xs text-muted">{P.total(data.info.tokens, data.info.budget)}</span>}
          <Button variant="quiet" onClick={copyAll} disabled={!data}>{P.copy}</Button>
          <Button variant="primary" onClick={onClose}>{P.close}</Button>
        </>
      }
    >
      <div role="tablist" className="mb-4 inline-flex rounded-lg border border-line p-1 text-sm">
        {(['next', 'last'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-9 rounded-md px-3 transition-colors ${tab === k ? 'bg-accent-soft text-ink' : 'text-muted hover:text-ink'}`}
          >
            {P[k]}
          </button>
        ))}
      </div>
      {tab === 'next' && <p className="mb-4 text-xs text-muted">{P.draftNote}</p>}
      {loading && <Spinner />}
      {error && <ErrorNote message={error} />}
      {!loading && !error && tab === 'last' && !data && <p className="text-sm text-muted">{P.noLast}</p>}
      {!loading && data && (
        <ol className="space-y-3">
          {data.messages.map((m, i) => (
            <li key={i} className={`rounded-lg border px-4 py-3 ${m.role === 'system' ? 'border-line bg-surface-2/50' : 'border-line bg-surface'}`}>
              <div className="mb-1.5 flex items-center justify-between text-xs text-muted">
                <span className={m.role === 'system' ? '' : 'font-medium text-accent'}>
                  {i + 1}. {P.roles[m.role]}
                </span>
                <span>{P.tokens(estimateTokens(m.content))}</span>
              </div>
              <pre className="whitespace-pre-wrap break-words font-[inherit] text-sm leading-relaxed text-ink">{m.content}</pre>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}
