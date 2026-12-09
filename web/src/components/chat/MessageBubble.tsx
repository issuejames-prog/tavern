import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { swipesOf, type MessageRecord } from '@tavern/shared';
import { t } from '../../i18n/zh-TW';
import { renderRoleplay } from '../../lib/format';
import { Avatar } from '../common/Avatar';
import { Button } from '../common/ui';
import { Icon, type IconName } from '../common/icons';

export interface MessageActions {
  onEdit: (content: string) => Promise<unknown>;
  onDelete: () => void;
  onBranch: () => void;
  onSwipe?: (index: number) => void;
  /** Present on the newest reply: a new version. */
  onRegenerate?: () => void;
  onDeleteVersion?: () => void;
}

interface Props {
  message: MessageRecord;
  characterName: string;
  avatarColor: string;
  avatarUrl?: string | null;
  /** Text streamed into this message right now (continue: appended; regenerate: replaces). */
  streamingText?: string | null;
  streamMode?: 'replace' | 'append';
  /** Locks the actions while something is generating. */
  busy?: boolean;
  /** The opening message: its versions are the alternate greetings. */
  greeting?: boolean;
  actions?: MessageActions;
}

const A = t.chat.actions;

function Tool({ icon, label, onClick, disabled }: { icon: IconName; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-11 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-40"
    >
      <Icon name={icon} />
    </button>
  );
}

/** Copy / edit / branch / delete, shown on hover or keyboard focus (always on touch screens). */
function Toolbar({ children }: { children: ReactNode }) {
  return (
    <div
      role="toolbar"
      aria-label={A.label}
      className="flex items-center opacity-0 transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
    >
      {children}
    </div>
  );
}

function EditBox({ initial, onSave, onCancel }: { initial: string; onSave: (v: string) => Promise<unknown>; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 480)}px`;
  }, [value]);
  useEffect(() => {
    const el = ref.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const save = async () => {
    if (!value.trim() || saving) return;
    setSaving(true);
    try {
      await onSave(value);
    } finally {
      setSaving(false);
    }
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') onCancel();
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void save();
    }
  };
  return (
    <div className="w-full">
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={onKeyDown}
        className="prose-chat w-full resize-none rounded-lg border border-accent bg-surface px-3 py-2 text-ink focus:outline-none focus:ring-2 focus:ring-accent-soft"
      />
      <div className="mt-2 flex items-center justify-end gap-2">
        <span className="mr-auto hidden text-xs text-muted sm:inline">{A.editHint}</span>
        <Button variant="quiet" onClick={onCancel}>{A.cancel}</Button>
        <Button variant="primary" onClick={() => void save()} disabled={!value.trim() || saving}>{A.save}</Button>
      </div>
    </div>
  );
}

/** ‹ 2 / 3 › under the newest reply; going past the last version asks for a new one. */
function SwipeControl({ message, greeting, actions, busy }: { message: MessageRecord; greeting?: boolean; actions: MessageActions; busy?: boolean }) {
  const swipes = swipesOf(message);
  const at = message.swipe_id ?? 0;
  if (!actions.onSwipe || (swipes.length < 2 && !actions.onRegenerate)) return null;
  const atEnd = at >= swipes.length - 1;
  const next = () => (atEnd ? actions.onRegenerate?.() : actions.onSwipe?.(at + 1));
  return (
    <div className="mt-1 -ml-3 flex items-center text-xs text-muted">
      <Tool icon="left" label={A.prev} onClick={() => actions.onSwipe?.(at - 1)} disabled={busy || at === 0} />
      {swipes.length > 1 && (
        <span className="min-w-12 text-center tabular-nums">{greeting ? A.greeting(at + 1, swipes.length) : A.version(at + 1, swipes.length)}</span>
      )}
      <Tool icon="right" label={A.next} onClick={next} disabled={busy || (atEnd && !actions.onRegenerate)} />
      {swipes.length > 1 && actions.onDeleteVersion && (
        <button
          type="button"
          onClick={actions.onDeleteVersion}
          disabled={busy}
          className="ml-1 min-h-11 rounded-lg px-2 hover:bg-surface-2 hover:text-ink disabled:opacity-40"
        >
          {A.deleteVersion}
        </button>
      )}
    </div>
  );
}

export function MessageBubble({ message, characterName, avatarColor, avatarUrl, streamingText, streamMode, busy, greeting, actions }: Props) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const streaming = streamingText !== null && streamingText !== undefined;
  const shown = streaming ? (streamMode === 'append' ? message.content + streamingText : streamingText) : message.content;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked; nothing else to do
    }
  };

  const tools = actions && !streaming && (
    <Toolbar>
      <Tool icon={copied ? 'check' : 'copy'} label={copied ? t.common.copied : t.common.copy} onClick={() => void copy()} />
      <Tool icon="edit" label={A.edit} onClick={() => setEditing(true)} disabled={busy} />
      {actions.onRegenerate && <Tool icon="regenerate" label={t.chat.regenerate} onClick={actions.onRegenerate} disabled={busy} />}
      <Tool icon="branch" label={A.branch} onClick={actions.onBranch} disabled={busy} />
      <Tool icon="trash" label={A.delete} onClick={actions.onDelete} disabled={busy} />
    </Toolbar>
  );
  const editor = editing && actions && (
    <EditBox
      initial={message.content}
      onCancel={() => setEditing(false)}
      onSave={async (v) => {
        await actions.onEdit(v);
        setEditing(false);
      }}
    />
  );

  if (message.role === 'user') {
    if (editor) return <div className="rise">{editor}</div>;
    // Wide screens: the tools sit to the left of the bubble so they take no height; narrow: below it.
    return (
      <div className="rise group flex justify-end">
        <div className="relative flex max-w-[min(70ch,85%)] flex-col items-end">
          <div className="prose-chat rounded-lg rounded-br-sm border border-line bg-surface-2 px-4 py-3 text-ink">{renderRoleplay(message.content)}</div>
          <div className="-mr-2 sm:absolute sm:bottom-0 sm:right-full sm:mr-1">{tools}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="rise group flex gap-4">
      <Avatar name={characterName} color={avatarColor} src={avatarUrl} size={36} />
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex min-h-11 items-center gap-2 text-sm">
          <span className="font-medium">{characterName}</span>
          {message.status === 'aborted' && !streaming && <span className="text-xs text-muted">{t.chat.aborted}</span>}
          {!editing && <div className="-mr-2 ml-auto">{tools}</div>}
        </div>
        {editor || <div className={`prose-chat text-ink ${streaming ? 'caret' : ''}`}>{renderRoleplay(shown)}</div>}
        {actions && !editing && !streaming && <SwipeControl message={message} greeting={greeting} actions={actions} busy={busy} />}
      </div>
    </div>
  );
}

/** The bubble for a reply that is still arriving at the bottom of the chat. */
export function StreamingBubble({ text, characterName, avatarColor, avatarUrl }: { text: string; characterName: string; avatarColor: string; avatarUrl?: string | null }) {
  return (
    <div className="rise flex gap-4">
      <Avatar name={characterName} color={avatarColor} src={avatarUrl} size={36} />
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex min-h-11 items-center text-sm font-medium">{characterName}</div>
        <div className="prose-chat caret text-ink">{renderRoleplay(text)}</div>
      </div>
    </div>
  );
}
