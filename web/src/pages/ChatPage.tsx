import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { MessageRecord } from '@tavern/shared';
import {
  useBranchChat,
  useChat,
  useDeleteChat,
  useDeleteMessage,
  useDeleteSwipe,
  useEditMessage,
  useSettings,
  useSwipeMessage,
} from '../api/queries';
import { AuthorNoteDialog } from '../components/chat/AuthorNoteDialog';
import { ChatComposer } from '../components/chat/ChatComposer';
import { ChatHeader, type ChatDialog } from '../components/chat/ChatHeader';
import { MessageBubble, StreamingBubble, type MessageActions } from '../components/chat/MessageBubble';
import { PromptPreviewDialog } from '../components/chat/PromptPreviewDialog';
import { RenameDialog } from '../components/chat/RenameDialog';
import { SummaryDialog } from '../components/chat/SummaryDialog';
import { Button, ConfirmDialog, ErrorNote, Spinner } from '../components/common/ui';
import { useChatStream } from '../hooks/useChatStream';
import { t } from '../i18n/zh-TW';
import { useUiStore } from '../stores/ui-store';

type Pending = { kind: 'message' | 'version'; id: number } | null;

export function ChatPage() {
  const chatId = Number(useParams().chatId);
  const chat = useChat(chatId);
  const settings = useSettings();
  const stream = useChatStream(chatId);
  const deleteChat = useDeleteChat();
  const editMessage = useEditMessage(chatId);
  const deleteMessage = useDeleteMessage(chatId);
  const swipe = useSwipeMessage(chatId);
  const deleteSwipe = useDeleteSwipe(chatId);
  const branch = useBranchChat(chatId);
  const navigate = useNavigate();
  const { readingSerif, setReadingSerif } = useUiStore();
  const [dialog, setDialog] = useState<ChatDialog | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  // Follow the stream only while the reader is already near the bottom.
  const onScroll = () => {
    const el = scrollRef.current;
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [chat.data?.messages.length, stream.streamingText]);
  useEffect(() => {
    stickToBottom.current = true;
    setDraft('');
    setDialog(null);
  }, [chatId]);

  if (chat.isPending) return <div className="px-10"><Spinner /></div>;
  if (chat.error || !chat.data) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16">
        <ErrorNote message={chat.error?.message ?? t.chat.notFound} />
        <Link to="/" className="mt-6 inline-block text-sm text-accent hover:underline">← {t.common.back}</Link>
      </div>
    );
  }

  const data = chat.data;
  const messages = data.messages;
  const last = messages.at(-1);
  const busy = stream.isStreaming;
  const opError = editMessage.error ?? deleteMessage.error ?? swipe.error ?? deleteSwipe.error ?? branch.error;
  // Only the opening message so far: its versions are the alternate greetings, not model output.
  const onlyGreeting = messages.length === 1 && last?.role === 'assistant';

  const actionsFor = (m: MessageRecord): MessageActions => {
    const isLast = m.id === last?.id;
    const lastReply = isLast && m.role === 'assistant';
    return {
      onEdit: (content) => editMessage.mutateAsync({ id: m.id, content }),
      onDelete: () => setPending({ kind: 'message', id: m.id }),
      onBranch: () => branch.mutate(m.id, { onSuccess: (c) => navigate(`/chat/${c.id}`) }),
      onSwipe: lastReply ? (index) => swipe.mutate({ id: m.id, index }) : undefined,
      onRegenerate: lastReply && !onlyGreeting ? () => void stream.regenerate() : undefined,
      onDeleteVersion: lastReply && !onlyGreeting ? () => setPending({ kind: 'version', id: m.id }) : undefined,
    };
  };

  const target = stream.target;
  const unsummarized = data.last_prompt?.unsummarized_dropped ?? 0;

  return (
    <div className={`flex h-full flex-col ${readingSerif ? 'reading-serif' : ''}`}>
      <ChatHeader
        chat={data}
        model={settings.data?.profile.model}
        readingSerif={readingSerif}
        onToggleReading={() => setReadingSerif(!readingSerif)}
        onOpen={setDialog}
      />

      <div ref={scrollRef} onScroll={onScroll} className="scroll-soft min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-3xl space-y-7 px-5 py-10 md:px-8">
          {messages.length === 0 && !busy && <p className="text-center text-sm text-muted">{t.chat.emptyHint}</p>}
          {messages.map((m, i) => {
            const streamsHere = busy && target?.messageId === m.id;
            return (
              <MessageBubble
                key={m.id}
                message={m}
                characterName={data.character_name}
                avatarColor={data.avatar_color}
                avatarUrl={data.avatar_url}
                greeting={i === 0 && m.role === 'assistant'}
                streamingText={streamsHere ? stream.streamingText : null}
                streamMode={target?.mode === 'continue' ? 'append' : 'replace'}
                busy={busy}
                actions={actionsFor(m)}
              />
            );
          })}
          {busy && target?.messageId === null && (
            <StreamingBubble text={stream.streamingText ?? ''} characterName={data.character_name} avatarColor={data.avatar_color} avatarUrl={data.avatar_url} />
          )}
          {stream.error && (
            <div>
              <p className="mb-2 text-sm font-medium text-danger">{t.chat.errorTitle}</p>
              <ErrorNote message={stream.error.message} />
              <div className="mt-3 flex flex-wrap gap-4 text-sm">
                {['MISSING_API_KEY', 'PROVIDER_AUTH', 'PROVIDER_BAD_REQUEST'].includes(stream.error.code) ? (
                  <Link to="/settings" className="text-accent hover:underline">{t.nav.settings} →</Link>
                ) : (
                  last?.role === 'user' && (
                    <button type="button" className="min-h-9 text-accent hover:underline" onClick={() => void stream.regenerate()}>
                      {t.chat.regenerate}
                    </button>
                  )
                )}
              </div>
            </div>
          )}
          {opError && <ErrorNote message={opError.message} />}
        </div>
      </div>

      <div className="px-4 pb-5 pt-2 md:px-8">
        {unsummarized > 0 && !busy && (
          <div className="mx-auto mb-3 flex max-w-3xl flex-wrap items-center gap-3 rounded-lg border border-accent/40 bg-accent-soft px-4 py-2.5 text-sm">
            <span className="min-w-0 flex-1 leading-relaxed">{t.chat.summary.hint(unsummarized)}</span>
            <Button variant="ghost" className="min-h-9" onClick={() => setDialog('summary')}>{t.chat.summary.hintAction}</Button>
          </div>
        )}
        <ChatComposer
          text={draft}
          setText={setDraft}
          streaming={busy}
          onSend={stream.send}
          onStop={stream.stop}
          onContinue={last?.role === 'assistant' && !onlyGreeting ? () => void stream.continueReply() : undefined}
          onNext={messages.length > 0 ? () => void stream.send('') : undefined}
        />
      </div>

      <AuthorNoteDialog chatId={chatId} note={data.author_note} open={dialog === 'author'} onClose={() => setDialog(null)} />
      <SummaryDialog chatId={chatId} summary={data.summary} open={dialog === 'summary'} onClose={() => setDialog(null)} />
      <PromptPreviewDialog chatId={chatId} draft={draft} open={dialog === 'prompt'} onClose={() => setDialog(null)} />
      <RenameDialog chatId={chatId} title={data.title} open={dialog === 'rename'} onClose={() => setDialog(null)} />
      <ConfirmDialog
        open={pending !== null}
        message={pending?.kind === 'version' ? t.chat.actions.deleteVersionConfirm : t.chat.actions.deleteConfirm}
        busy={deleteMessage.isPending || deleteSwipe.isPending}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (!pending) return;
          const done = { onSettled: () => setPending(null) };
          if (pending.kind === 'version') deleteSwipe.mutate(pending.id, done);
          else deleteMessage.mutate(pending.id, done);
        }}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        message={t.chat.deleteConfirm}
        busy={deleteChat.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() =>
          deleteChat.mutate(chatId, {
            onSuccess: () => {
              setDialog(null);
              navigate('/', { replace: true });
            },
          })
        }
      />
    </div>
  );
}
