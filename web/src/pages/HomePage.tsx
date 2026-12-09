import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { filterCharacters, filterChats, type ChatSummary } from '@tavern/shared';
import { useCharacters, useChats, useCreateChat, useSettings } from '../api/queries';
import { Avatar } from '../components/common/Avatar';
import { SearchInput } from '../components/common/SearchInput';
import { Button, EmptyState, ErrorNote, MugIcon, Spinner } from '../components/common/ui';
import { t } from '../i18n/zh-TW';
import { cardTeaser, plainPreview, relativeTime } from '../lib/format';

const RECENT = 4;
const PAGE = 12;
const H = t.home;

function greeting(): string {
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return H.greeting.morning;
  if (h >= 11 && h < 16) return H.greeting.noon;
  if (h >= 16 && h < 21) return H.greeting.evening;
  return H.greeting.night;
}

function ChatCard({ chat }: { chat: ChatSummary }) {
  return (
    <Link
      to={`/chat/${chat.id}`}
      className="group flex gap-4 rounded-lg border border-line bg-surface p-4 transition-colors hover:border-accent/50 hover:bg-surface-2/60"
    >
      <Avatar name={chat.character_name} color={chat.avatar_color} src={chat.avatar_url} size={44} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-medium">{chat.character_name}</span>
          <span className="shrink-0 text-xs text-muted">{relativeTime(chat.updated_at)}</span>
        </div>
        <p className="truncate text-xs text-muted">{chat.title}</p>
        <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted">{plainPreview(chat.last_message, 80)}</p>
      </div>
    </Link>
  );
}

/** Every chat, searchable — the hall's archive below the recent ones. */
function AllChats({ chats }: { chats: ChatSummary[] }) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const found = useMemo(() => filterChats(chats, query), [chats, query]);
  const shown = found.slice(0, limit);
  return (
    <section className="mb-14">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium tracking-widest text-muted">{H.allChats}</h2>
        <SearchInput value={query} onChange={(v) => { setQuery(v); setLimit(PAGE); }} placeholder={H.searchChats} className="w-full sm:w-72" />
      </div>
      {found.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-5 py-6 text-center text-sm text-muted">{H.noChatMatch}</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {shown.map((c) => (
            <li key={c.id}>
              <Link to={`/chat/${c.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2/60">
                <Avatar name={c.character_name} color={c.avatar_color} src={c.avatar_url} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">
                    <span className="font-medium">{c.character_name}</span>
                    <span className="text-muted"> · {c.title}</span>
                  </p>
                  <p className="truncate text-xs text-muted">{plainPreview(c.last_message, 70)}</p>
                </div>
                <span className="hidden shrink-0 text-xs text-muted sm:inline">{H.messages(c.message_count)}</span>
                <span className="w-16 shrink-0 text-right text-xs text-muted">{relativeTime(c.updated_at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {found.length > shown.length && (
        <div className="mt-3 text-center">
          <Button variant="quiet" onClick={() => setLimit((n) => n + PAGE)}>{H.showMore(Math.min(PAGE, found.length - shown.length))}</Button>
        </div>
      )}
    </section>
  );
}

export function HomePage() {
  const chats = useChats();
  const characters = useCharacters();
  const settings = useSettings();
  const createChat = useCreateChat();
  const navigate = useNavigate();

  const start = (characterId: number) =>
    createChat.mutate(characterId, { onSuccess: (chat) => navigate(`/chat/${chat.id}`) });

  const userName = settings.data?.settings.user_name;
  const needsKey = settings.data?.profile.key_present === false;
  const sortedCharacters = useMemo(() => filterCharacters(characters.data ?? [], { sort: 'recent' }), [characters.data]);

  return (
    <div className="scroll-soft h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl px-6 py-12 md:px-10">
        <header className="mb-12">
          <h1 className="font-serif text-4xl font-semibold tracking-wide">
            {greeting()}
            {userName ? `，${userName}` : ''}
          </h1>
          <p className="mt-3 text-lg text-muted">{H.lead}</p>
        </header>

        {needsKey && (
          <section className="rise mb-12 flex flex-wrap items-center gap-5 rounded-lg border border-accent/40 bg-accent-soft p-6">
            <span className="flex size-12 items-center justify-center rounded-full bg-surface text-accent">
              <MugIcon className="size-8" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-serif text-lg font-semibold">{t.browser.welcomeTitle}</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">{t.browser.welcomeBody}</p>
            </div>
            <Link to="/settings">
              <Button variant="primary">{t.browser.goToSettings}</Button>
            </Link>
          </section>
        )}

        {chats.error && <div className="mb-8"><ErrorNote message={chats.error.message} onRetry={() => void chats.refetch()} /></div>}
        {chats.data && chats.data.length > 0 && (
          <section className="mb-14">
            <h2 className="mb-4 text-sm font-medium tracking-widest text-muted">{H.continueTitle}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {chats.data.slice(0, RECENT).map((chat) => (
                <ChatCard key={chat.id} chat={chat} />
              ))}
            </div>
          </section>
        )}

        <section className="mb-14">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-sm font-medium tracking-widest text-muted">{H.charactersTitle}</h2>
            <Link to="/characters" className="text-sm text-accent hover:underline">
              {H.viewAll}
            </Link>
          </div>

          {characters.isPending && <Spinner />}
          {characters.error && <ErrorNote message={characters.error.message} onRetry={() => void characters.refetch()} />}
          {createChat.error && <div className="mb-4"><ErrorNote message={createChat.error.message} /></div>}
          {characters.data?.length === 0 && (
            <EmptyState
              title={H.noCharacters}
              action={
                <Link to="/characters/new">
                  <Button variant="primary">{H.createFirst}</Button>
                </Link>
              }
            />
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sortedCharacters.map((c) => (
              <article key={c.id} className="flex flex-col rounded-lg border border-line bg-surface p-5">
                <div className="flex items-center gap-3">
                  <Avatar name={c.name} color={c.avatar_color} src={c.avatar_url} size={48} />
                  <div className="min-w-0">
                    <h3 className="truncate font-serif text-lg font-semibold">{c.name}</h3>
                    <p className="truncate text-xs text-muted">{c.tags.join(' · ') || t.characters.chatCount(c.chat_count)}</p>
                  </div>
                </div>
                <p className="mt-4 line-clamp-3 flex-1 text-sm leading-relaxed text-muted">
                  {cardTeaser(c.description, c.name, userName ?? t.chat.you, 90)}
                </p>
                <div className="mt-5 flex gap-2">
                  {c.last_chat_id !== null && (
                    <Link to={`/chat/${c.last_chat_id}`} className="flex-1">
                      <Button variant="primary" className="w-full">{H.continueLast}</Button>
                    </Link>
                  )}
                  <Button variant="ghost" className="flex-1" disabled={createChat.isPending} onClick={() => start(c.id)}>
                    {createChat.isPending && createChat.variables === c.id
                      ? H.starting
                      : c.last_chat_id !== null
                        ? H.newChat
                        : H.startChat}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {chats.data && chats.data.length > RECENT && <AllChats chats={chats.data} />}
      </div>
    </div>
  );
}
