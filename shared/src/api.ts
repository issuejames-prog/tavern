import type { CharacterCardV2 } from './card';
import type { WorldActivationSettings } from './world-engine';
import type { WorldBook } from './world-info';

export type Role = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  role: Role;
  content: string;
}

export interface GenParams {
  temperature: number;
  top_p: number;
  max_tokens: number;
}

export interface TokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

// ---- Resources ----

export interface CharacterSummary {
  id: number;
  name: string;
  description: string;
  tags: string[];
  avatar_color: string;
  /** Object URL of the avatar image, or null to draw the initial. */
  avatar_url: string | null;
  /** World book linked to this character (besides global books). */
  world_book_id: number | null;
  updated_at: string;
  creator: string;
  chat_count: number;
  /** Most recent chat with this character, for "繼續上次". */
  last_chat_id: number | null;
  last_chat_at: string | null;
}

export interface CharacterDetail extends CharacterSummary {
  card: CharacterCardV2;
}

export interface ChatSummary {
  id: number;
  title: string;
  character_id: number;
  character_name: string;
  avatar_color: string;
  avatar_url: string | null;
  updated_at: string;
  last_message: string | null;
  message_count: number;
}

export interface MessageRecord {
  id: number;
  chat_id: number;
  parent_id: number | null;
  role: Exclude<Role, 'system'>;
  content: string;
  status: 'complete' | 'aborted' | 'error';
  prompt_tokens: number | null;
  completion_tokens: number | null;
  created_at: string;
  /** Alternative versions of this message (重新生成／其他開場白); `content` is swipes[swipe_id]. */
  swipes?: string[];
  swipe_id?: number;
}

/** Per-chat author's note (作者備註): inserted N messages from the bottom, every `frequency` user turns. */
export interface AuthorNote {
  content: string;
  depth: number;
  /** 1 = every turn, N = every N-th user message, 0 = never. */
  frequency: number;
}

export const DEFAULT_AUTHOR_NOTE: AuthorNote = { content: '', depth: 4, frequency: 1 };

/** Running summary of earlier events (前情提要), written by the model on request and editable. */
export interface StorySummary {
  content: string;
  /** Last message the summary covers; null = nothing summarized yet. */
  upto_message_id: number | null;
  updated_at: string | null;
}

export const EMPTY_SUMMARY: StorySummary = { content: '', upto_message_id: null, updated_at: null };

export interface ChatDetail extends ChatSummary {
  messages: MessageRecord[];
  author_note: AuthorNote;
  summary: StorySummary;
  /** Budget report from the most recent generation in this session, if any. */
  last_prompt: PromptInfo | null;
}

export interface WorldBookSummary {
  id: number;
  name: string;
  description: string;
  global: boolean;
  entry_count: number;
  enabled_count: number;
  linked_characters: string[];
  updated_at: string;
}

export type { WorldBook };

export interface ModelProfile {
  id: number;
  name: string;
  provider: 'openrouter' | 'openai-compatible';
  base_url: string;
  model: string;
  /** Whether an API key has been entered in this browser. The key itself is never exposed to the UI. */
  key_present: boolean;
  params: GenParams;
  context_tokens: number;
}

export interface AppSettings {
  user_name: string;
  /** The user's own persona (用戶描述), sent after the character definition. */
  user_persona: string;
  system_prompt: string;
  /** Instruction used when the model writes the 前情提要. */
  summary_prompt: string;
  /** World Info activation settings (總體參數), shared by all world books. */
  world: WorldActivationSettings;
}

export interface SettingsResponse {
  settings: AppSettings;
  profile: ModelProfile;
  usage_today: { requests: number; limit: number };
}

/** What went into the last prompt — shown as the budget meter in the chat header. */
export interface PromptInfo {
  tokens: number;
  budget: number;
  world_included: string[];
  /** Depth notes sent, e.g. "角色備註 @4". */
  notes: string[];
  world_dropped: number;
  history_dropped: number;
  examples_dropped: boolean;
  /** Whether a 前情提要 was sent. */
  summary_included: boolean;
  /** Messages older than the summary's coverage that were cut: a hint to summarize. */
  unsummarized_dropped: number;
  over_budget: boolean;
}

/** The full prompt as it would be (or was) sent — for the preview dialog. */
export interface PromptPreview {
  info: PromptInfo;
  messages: ChatMessage[];
}

/** What a generation should do. */
export type GenerateRequest =
  | { mode: 'send'; content: string }
  /** A new version of the last reply (or a reply to a trailing user message). */
  | { mode: 'regenerate' }
  /** Extend the last reply. */
  | { mode: 'continue' };

// ---- Stream events for one generation ----

export type StreamEvent =
  | { type: 'user_saved'; message: MessageRecord }
  | { type: 'prompt'; info: PromptInfo }
  | { type: 'delta'; text: string }
  /** `message` is new (send) or the updated last reply (regenerate / continue). */
  | { type: 'done'; message: MessageRecord; usage: TokenUsage | null }
  | { type: 'error'; code: string; message: string; partial: MessageRecord | null };

export const DEFAULT_GEN_PARAMS: GenParams = {
  temperature: 0.9,
  top_p: 0.95,
  max_tokens: 600,
};

export const DEFAULT_CONTEXT_TOKENS = 8192;
