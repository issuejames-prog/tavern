import { MAX_SCAN_DEPTH, type AppSettings, type WorldActivationSettings } from '@tavern/shared';
import { t } from '../i18n/zh-TW';
import { backupApi } from './browser-backup';
import { addCharacter, characterApi } from './browser-characters';
import { DAILY_LIMIT, generate } from './browser-chat';
import { chatApi } from './browser-chats';
import { currentProfile, persist, setApiKey, state, usageToday } from './browser-store';
import { ready } from './browser-util';
import { worldApi } from './browser-worlds';
import { fantasyExample } from './sample-data';
import { ApiRequestError, type ProfileInput, type TavernApi } from './types';

/*
 * The app's whole "backend", running in the browser (CLAUDE.md §1, §4.7).
 * Characters, world books, chats and backups live in their own modules; settings and examples here.
 */

const settingsResponse = () => ({
  settings: state.settings,
  profile: currentProfile(),
  usage_today: { requests: usageToday().requests, limit: DAILY_LIMIT },
});

const intIn = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;

function validateWorldSettings(w: WorldActivationSettings) {
  const E = t.data.errors;
  if (!intIn(w.scan_depth, 1, MAX_SCAN_DEPTH)) throw new ApiRequestError('BAD_VALUE', E.scanDepth(MAX_SCAN_DEPTH));
  if (!intIn(w.context_percent, 1, 100)) throw new ApiRequestError('BAD_VALUE', E.contextPercent);
  if (!intIn(w.budget_cap, 0, 1_000_000)) throw new ApiRequestError('BAD_VALUE', E.budgetCap);
}

export const browserApi: TavernApi = {
  ...characterApi,
  ...worldApi,
  ...backupApi,
  ...chatApi,

  generate,

  // ---------- settings ----------
  getSettings: ready(async () => settingsResponse()),

  updateSettings: ready(async (input: Partial<AppSettings>) => {
    if (input.user_name !== undefined && !input.user_name.trim()) throw new ApiRequestError('BAD_VALUE', t.data.errors.userName);
    if (input.world) validateWorldSettings(input.world);
    // An empty instruction would make summaries useless; fall back to the default.
    if (input.summary_prompt !== undefined && !input.summary_prompt.trim()) input = { ...input, summary_prompt: t.data.defaultSummaryPrompt };
    state.settings = { ...state.settings, ...input };
    await persist();
    return settingsResponse();
  }),

  updateProfile: ready(async (input: ProfileInput) => {
    const E = t.data.errors;
    const { params, api_key, ...rest } = input;
    const next = { ...state.profile, ...rest, params: { ...state.profile.params, ...params } };
    if (!(next.params.temperature >= 0 && next.params.temperature <= 2)) throw new ApiRequestError('BAD_VALUE', E.temperature);
    if (!(next.params.top_p > 0 && next.params.top_p <= 1)) throw new ApiRequestError('BAD_VALUE', E.topP);
    if (!(next.params.max_tokens >= 16)) throw new ApiRequestError('BAD_VALUE', E.maxTokensMin);
    if (next.params.max_tokens >= next.context_tokens) throw new ApiRequestError('BAD_VALUE', E.maxTokensContext);
    if (!/^https:\/\//.test(next.base_url)) throw new ApiRequestError('BAD_VALUE', E.baseUrl);
    if (!next.model.trim()) throw new ApiRequestError('BAD_VALUE', E.model);
    state.profile = next;
    if (api_key !== undefined) setApiKey(api_key);
    await persist();
    return currentProfile();
  }),

  // ---------- examples ----------
  addFantasyExample: ready(async () => {
    const ex = fantasyExample();
    // The card art ships with the site (same origin, allowed by the CSP); without it the initial is drawn.
    let image: Blob | null = null;
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}examples/lisel.png`);
      if (res.ok) image = await res.blob();
    } catch {
      // offline or missing: fall back to the colour avatar
    }
    return addCharacter(ex.card, image, ex.color);
  }),
};
