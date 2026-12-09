import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { filterCharacters, tagCounts, type CharacterSort, type CharacterSummary } from '@tavern/shared';
import { api, downloadFile } from '../api';
import { useCharacters, useCreateChat, useDeleteCharacter, useImportCharacter, useSettings, useWorldBooks } from '../api/queries';
import { Icon } from '../components/common/icons';
import { Avatar } from '../components/common/Avatar';
import { ExampleButton } from '../components/common/ExampleButton';
import { DropZone, FileButton, Notice } from '../components/common/files';
import { Menu } from '../components/common/Menu';
import { SearchInput } from '../components/common/SearchInput';
import { Button, ConfirmDialog, EmptyState, ErrorNote, PageHeader, Spinner } from '../components/common/ui';
import { t } from '../i18n/zh-TW';
import { cardTeaser, relativeTime } from '../lib/format';

const CARD_FILES = '.png,.json,image/png,application/json';
const SORTS: CharacterSort[] = ['recent', 'updated', 'name'];
const MAX_TAGS = 14;
const C = t.characters;

const chip = (on: boolean) =>
  `min-h-9 rounded-full border px-3 text-sm transition-colors ${on ? 'border-accent bg-accent-soft text-ink' : 'border-line text-muted hover:text-ink'}`;

export function CharactersPage() {
  const characters = useCharacters();
  const worlds = useWorldBooks();
  const remove = useDeleteCharacter();
  const importCard = useImportCharacter();
  const createChat = useCreateChat();
  const navigate = useNavigate();
  const userName = useSettings().data?.settings.user_name ?? t.chat.you;
  const [pending, setPending] = useState<CharacterSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<string | null>(null);
  const [sort, setSort] = useState<CharacterSort>('recent');

  const all = characters.data ?? [];
  const tags = useMemo(() => tagCounts(all).slice(0, MAX_TAGS), [all]);
  const shown = useMemo(() => filterCharacters(all, { query, tag, sort }), [all, query, tag, sort]);
  const worldName = (id: number | null) => worlds.data?.find((w) => w.id === id)?.name;
  const filtering = query.trim() !== '' || tag !== null;

  const onFile = (file: File) => {
    setNotice(null);
    importCard.mutate(file, {
      onSuccess: ({ character, world }) =>
        setNotice(world ? C.importedWithWorld(character.name, world.name) : C.imported(character.name)),
    });
  };

  const exportAs = async (id: number, format: 'png' | 'json') => {
    setExportError(null);
    try {
      downloadFile(await api.exportCharacter(id, format));
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err));
    }
  };

  const start = (id: number) => createChat.mutate(id, { onSuccess: (chat) => navigate(`/chat/${chat.id}`) });

  return (
    <DropZone onFile={onFile} label={C.dropHere}>
      <div className="scroll-soft h-full overflow-y-auto">
        <div className="mx-auto max-w-5xl px-6 py-12 md:px-10">
          <PageHeader
            title={C.title}
            lead={C.lead}
            actions={
              <>
                <ExampleButton onDone={setNotice} onError={setExportError} />
                <FileButton accept={CARD_FILES} onFile={onFile} disabled={importCard.isPending}>
                  {importCard.isPending ? t.common.importing : t.common.import}
                </FileButton>
                <Link to="/characters/new">
                  <Button variant="primary">＋ {C.create}</Button>
                </Link>
              </>
            }
          />
          <p className="-mt-4 mb-8 text-xs leading-relaxed text-muted">{C.importHint}</p>

          {notice && <Notice message={notice} onClose={() => setNotice(null)} />}
          {importCard.error && <div className="mb-6"><ErrorNote message={importCard.error.message} /></div>}
          {exportError && <div className="mb-6"><ErrorNote message={exportError} /></div>}
          {createChat.error && <div className="mb-6"><ErrorNote message={createChat.error.message} /></div>}

          {characters.isPending && <Spinner />}
          {characters.error && <ErrorNote message={characters.error.message} onRetry={() => void characters.refetch()} />}
          {characters.data?.length === 0 && <EmptyState title={C.empty} />}

          {all.length > 0 && (
            <div className="mb-5 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <SearchInput value={query} onChange={setQuery} placeholder={C.search} className="min-w-0 flex-1 basis-64" />
                <div role="radiogroup" aria-label={C.sortLabel} className="inline-flex rounded-lg border border-line p-1 text-sm">
                  {SORTS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      role="radio"
                      aria-checked={sort === s}
                      onClick={() => setSort(s)}
                      className={`min-h-9 rounded-md px-3 transition-colors ${sort === s ? 'bg-accent-soft text-ink' : 'text-muted hover:text-ink'}`}
                    >
                      {C.sort[s]}
                    </button>
                  ))}
                </div>
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={C.tagFilter}>
                  <button type="button" className={chip(tag === null)} onClick={() => setTag(null)} aria-pressed={tag === null}>
                    {C.allTags}
                  </button>
                  {tags.map(({ tag: name, count }) => (
                    <button key={name} type="button" className={chip(tag === name)} aria-pressed={tag === name} onClick={() => setTag(tag === name ? null : name)}>
                      {name} <span className="text-xs text-muted">{count}</span>
                    </button>
                  ))}
                </div>
              )}
              <p className="text-xs text-muted">{C.count(shown.length, all.length)}</p>
            </div>
          )}

          {all.length > 0 && shown.length === 0 && (
            <EmptyState
              title={C.noMatch}
              action={
                filtering && (
                  <Button variant="ghost" onClick={() => { setQuery(''); setTag(null); }}>
                    {C.clearFilters}
                  </Button>
                )
              }
            />
          )}

          {shown.length > 0 && (
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
              {shown.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                  <Avatar name={c.name} color={c.avatar_color} src={c.avatar_url} size={52} />
                  <div className="min-w-0 flex-1 basis-48">
                    <div className="flex items-baseline gap-3">
                      <Link to={`/characters/${c.id}`} className="truncate font-serif text-lg font-semibold hover:text-accent">
                        {c.name}
                      </Link>
                      <span className="shrink-0 text-xs text-muted">
                        {c.last_chat_at ? C.lastChat(relativeTime(c.last_chat_at)) : relativeTime(c.updated_at)}
                      </span>
                    </div>
                    <p className="truncate text-sm text-muted">{cardTeaser(c.description, c.name, userName, 70)}</p>
                    <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                      <span>{C.chatCount(c.chat_count)}</span>
                      {c.tags.length > 0 && <span>{c.tags.join(' · ')}</span>}
                      {worldName(c.world_book_id) && <span className="text-accent">{C.linkedWorld(worldName(c.world_book_id)!)}</span>}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {c.last_chat_id !== null && (
                      <Link to={`/chat/${c.last_chat_id}`}>
                        <Button variant="ghost" className="min-h-10">{C.continueChat}</Button>
                      </Link>
                    )}
                    <Button variant="ghost" className="min-h-10" disabled={createChat.isPending} onClick={() => start(c.id)}>
                      {C.startChat}
                    </Button>
                    <Link to={`/characters/${c.id}`}>
                      <Button variant="quiet" className="min-h-10">{C.edit}</Button>
                    </Link>
                    <Menu
                      label={C.more}
                      trigger={<Icon name="more" className="size-5" />}
                      items={[
                        { label: C.exportPng, onSelect: () => void exportAs(c.id, 'png') },
                        { label: C.exportJson, onSelect: () => void exportAs(c.id, 'json') },
                        { label: t.common.delete, danger: true, onSelect: () => setPending(c) },
                      ]}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <ConfirmDialog
          open={pending !== null}
          message={pending ? C.deleteConfirm(pending.name) : ''}
          busy={remove.isPending}
          onCancel={() => setPending(null)}
          onConfirm={() => pending && remove.mutate(pending.id, { onSuccess: () => setPending(null) })}
        />
      </div>
    </DropZone>
  );
}
