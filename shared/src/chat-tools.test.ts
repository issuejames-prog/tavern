import { describe, expect, it } from 'vitest';
import type { MessageRecord } from './api';
import { emptyCardData } from './card';
import { addSwipe, greetingSwipes, pickForSummary, removeCurrentSwipe, replaceCurrent, selectSwipe, summaryRequest, swipesOf } from './chat-tools';

const msg = (id: number, content: string, role: MessageRecord['role'] = 'assistant'): MessageRecord => ({
  id,
  chat_id: 1,
  parent_id: null,
  role,
  content,
  status: 'complete',
  prompt_tokens: null,
  completion_tokens: null,
  created_at: '',
});

describe('swipes', () => {
  it('adds, selects, edits and removes versions while content follows the shown one', () => {
    let m = msg(1, 'A');
    expect(swipesOf(m)).toEqual(['A']);
    m = addSwipe(m, 'B');
    expect(m).toMatchObject({ content: 'B', swipe_id: 1, swipes: ['A', 'B'] });
    m = selectSwipe(m, 0);
    expect(m.content).toBe('A');
    m = selectSwipe(m, 9); // clamped
    expect(m.swipe_id).toBe(1);
    m = replaceCurrent(m, 'B2');
    expect(m).toMatchObject({ content: 'B2', swipes: ['A', 'B2'] });
    m = removeCurrentSwipe(m);
    expect(m).toMatchObject({ content: 'A', swipes: ['A'], swipe_id: 0 });
    expect(removeCurrentSwipe(m)).toEqual(m); // the last version stays
  });

  it('edits a message without swipes in place', () => {
    expect(replaceCurrent(msg(1, 'old'), 'new')).toMatchObject({ content: 'new' });
    expect(replaceCurrent(msg(1, 'old'), 'new').swipes).toBeUndefined();
  });

  it('turns the opening and alternate greetings into swipes, skipping blanks', () => {
    const card = { ...emptyCardData('Nova'), first_mes: 'Hi {{user}}', alternate_greetings: ['', 'Yo {{user}}, I am {{char}}'] };
    expect(greetingSwipes(card, { char: 'Nova', user: 'Kai' })).toEqual(['Hi Kai', 'Yo Kai, I am Nova']);
  });
});

describe('summary', () => {
  const chat = Array.from({ length: 10 }, (_, i) => msg(i + 1, 'x'.repeat(10), i % 2 ? 'assistant' : 'user'));
  const count = (t: string) => t.length;

  it('picks unsummarized messages oldest first, keeping the newest ones out', () => {
    const c = pickForSummary(chat, null, 4, 1000, count)!;
    expect(c.messages.map((m) => m.id)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(c.remaining).toBe(0);
    expect(pickForSummary(chat, 6, 4, 1000, count)).toBeNull();
  });

  it('continues after the last summarized message and respects the budget', () => {
    const c = pickForSummary(chat, 2, 2, 30, count)!; // each message costs 10 + overhead
    expect(c.messages[0]!.id).toBe(3);
    expect(c.messages.length).toBeLessThan(6);
    expect(c.remaining).toBe(6 - c.messages.length);
  });

  it('builds the request with the previous summary and named speakers', () => {
    const req = summaryRequest('總結 {{char}} 與 {{user}}', '舊的提要', [msg(1, '你好', 'user'), msg(2, '歡迎')], { char: 'Nova', user: 'Kai' });
    expect(req[0]!.content).toBe('總結 Nova 與 Kai');
    expect(req[1]!.content).toContain('舊的提要');
    expect(req[1]!.content).toContain('Kai：你好\nNova：歡迎');
  });
});
