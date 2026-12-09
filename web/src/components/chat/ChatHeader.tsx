import type { ChatDetail } from '@tavern/shared';
import { t } from '../../i18n/zh-TW';
import { Avatar } from '../common/Avatar';
import { Menu } from '../common/Menu';
import { Button } from '../common/ui';
import { Icon } from '../common/icons';
import { PromptBudget } from './PromptBudget';

export type ChatDialog = 'author' | 'summary' | 'prompt' | 'rename' | 'delete';

/** Character, model, budget meter, author's note, and the rest of the chat tools in a menu. */
export function ChatHeader({
  chat,
  model,
  readingSerif,
  onToggleReading,
  onOpen,
}: {
  chat: ChatDetail;
  model: string | undefined;
  readingSerif: boolean;
  onToggleReading: () => void;
  onOpen: (d: ChatDialog) => void;
}) {
  const M = t.chat.menu;
  const hasNote = chat.author_note.content.trim() !== '';
  return (
    <header className="relative z-20 flex items-center gap-2 border-b border-line bg-bg/80 px-4 py-3 backdrop-blur md:gap-3 md:px-8">
      <Avatar name={chat.character_name} color={chat.avatar_color} src={chat.avatar_url} size={40} />
      <div className="min-w-0 flex-1">
        <h1 className="truncate font-serif text-lg font-semibold">{chat.character_name}</h1>
        <p className="truncate text-xs text-muted">
          {chat.title}
          {model ? ` · ${model}` : ''}
        </p>
      </div>
      {chat.last_prompt && (
        <div className="hidden sm:block">
          <PromptBudget info={chat.last_prompt} onOpenPreview={() => onOpen('prompt')} />
        </div>
      )}
      <Button variant="quiet" className={`min-h-9 px-3 ${hasNote ? 'text-accent' : ''}`} onClick={() => onOpen('author')}>
        {hasNote ? t.chat.authorNote.on(chat.author_note.depth) : t.chat.authorNote.button}
      </Button>
      <Menu
        label={M.more}
        trigger={<Icon name="more" className="size-5" />}
        items={[
          { label: M.summary, hint: chat.summary.content ? '✓' : undefined, onSelect: () => onOpen('summary') },
          { label: M.prompt, onSelect: () => onOpen('prompt') },
          { label: M.rename, onSelect: () => onOpen('rename') },
          { label: M.readingMode, hint: readingSerif ? t.common.on : t.common.off, onSelect: onToggleReading },
          { label: M.delete, danger: true, onSelect: () => onOpen('delete') },
        ]}
      />
    </header>
  );
}
