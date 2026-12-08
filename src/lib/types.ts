export type VideoStatus =
  | "planning"
  | "script_written"
  | "waiting_voiceover"
  | "partial_voiceover"
  | "voiceover_error"
  | "voiceover_done"
  | "waiting_voice_timing"
  | "partial_voice_timing"
  | "voice_timing_error"
  | "voice_timing_done"
  | "scenes_planned"
  | "awaiting_media"
  | "media_review"
  | "media_ready"
  | "final_scene_planned"
  | "rendering"
  | "render_error"
  | "production_review"
  | "revision_requested"
  | "retrying"
  | "done"
  | "shipped"
  | "scheduled"
  | "posted"
  | "chatterbox_delivery_stuck"
  | "whisperx_delivery_stuck"
  | "render_delivery_stuck"
  | "autobrowse_delivery_stuck";

export type VideoType = "vertical-shorts" | "horizontal-long";
export type RenderMode = "render" | "canva";

export interface ScriptSegment {
  index: number;
  text?: string;
  voiceover_drive_file_id?: string;
  error?: string;
  /** Voiceover/timing state of this one segment. A retry click sets `retry`
   * (and drops the whole video back to the voiceover stage); Main's Chatterbox
   * lane then sends only pending/retry segments. Errors wait for a click. */
  status?: "pending" | "retry" | "done" | "error";
  /** How many times this segment has failed; never limits retries. */
  error_count?: number;
  /** When the retry was clicked - lets Main ignore results of an older job. */
  retry_requested_at?: string;
  /** When the text was last edited - lets Main tell a running job's result is already out of date. */
  text_edited_at?: string;
  /** Set when the text was edited in Citadel after this segment already had
   * a voiceover, and the person declined the "retry now?" prompt. A
   * standing reminder until they click retry - cleared automatically the
   * moment a successful retry rebuilds this segment. */
  edited_pending_retry?: boolean;
}

export interface VoiceTimingEntry {
  index: number;
  language?: string;
  words?: unknown;
  segments?: unknown;
  error?: string;
}

export interface MediaAssetEntry {
  provided: boolean;
  source?: "stock" | "screen_recording" | "ai_generated" | "manual";
  status?: "pending" | "provided" | "partial" | "error";
  driveFileId?: string;
  driveUrl?: string;
  direct_url?: string;
  error?: string;
  failedAtIndex?: number;
  asset_query?: string;
  recording_instructions?: string;
  navigation_steps?: string;
  capture_area?: string;
  highlight_notes?: string;
  step_by_step_instructions?: string;
  autobrowse_actions?: unknown[];
  video_generation_prompt?: string;
  image_prompt?: string;
  animation_prompt?: string;
  /** Freeform note Kingsley leaves for whichever agent handles this asset -
   * set directly from the Media tab in Citadel. */
  citadel_note?: string;
  /** Set when the asset was swapped by hand through Citadel rather than
   * fetched by the pipeline - the resulting shape is otherwise identical to
   * an automated fetch (driveFileId/status/source) so downstream nodes
   * don't need to care who provided it. */
  replaced_via_citadel_at?: string;
  [key: string]: unknown;
}

export type RevisionStatus = "pending" | "resolved";

/** Where a product's own video clip stands: pending = waiting to be cut, done = clip uploaded as ASIN.mp4,
 * error = the cut failed (see clip_error), exists = the product is already in the shop (no new clip),
 * none = deliberately no clip (the product is created without a video). */
export type ProductClipStatus = "pending" | "done" | "error" | "exists" | "none";

export interface ProductEntry {
  index: number;
  asin: string;
  source_url?: string;
  added_at: string;
  /** The product's name as listed next to its ASIN (site listing / existing shop product). */
  name?: string;
  /** Footage window of this product: which video (repurpose source index) and seconds inside that video. */
  video_index?: number | null;
  start?: number | null;
  end?: number | null;
  clip?: ProductClipStatus;
  clip_error?: string | null;
  /** Set by the shop check: the WooCommerce post id when the product already exists, otherwise false. */
  Exist?: string | number | false | null;
}
export interface RevisionEntry {
  id: string;
  note: string;
  status: RevisionStatus;
  created_at: string;
  resolved_at?: string | null;
}

export interface VideoRow {
  id: string;
  title: string;
  channel: string;
  status: VideoStatus;
  video_type: VideoType;
  notes?: unknown;
  priority?: boolean;
  voiceover?: boolean;
  render_mode?: RenderMode;
  selected_media?: unknown;
  source_event_id?: number | null;
  with_product?: boolean;
  product_ids?: ProductEntry[];
  product_output_url?: string;
  script_segments?: ScriptSegment[];
  voice_timing?: VoiceTimingEntry[];
  scenes?: unknown;
  media_assets?: Record<string, MediaAssetEntry>;
  render_job_id?: string;
  output_drive_link?: string;
  error_details?: string;
  revision_history?: RevisionEntry[];
  vps_in_use?: boolean;
  vps_status?: string;
  vps_current_service?: string | null;
  vps_job_triggered_at?: string;
  created_at: string;
  updated_at: string;
}

export type RetryService = "chatterbox" | "whisperx" | "render" | "autobrowse";

/** Review checkpoints where a one-click approve is meaningful. */
export const REVIEW_STATUSES: VideoStatus[] = ["media_review", "production_review"];

/** Statuses that represent an item actively waiting on external work. */
export const IN_PROGRESS_STATUSES: VideoStatus[] = [
  "waiting_voiceover",
  "waiting_voice_timing",
  "rendering",
  "retrying",
];

/** Statuses that need the person's attention. */
export const ERROR_STATUSES: VideoStatus[] = [
  "voiceover_error",
  "voice_timing_error",
  "render_error",
  "partial_voiceover",
  "partial_voice_timing",
  "chatterbox_delivery_stuck",
  "whisperx_delivery_stuck",
  "render_delivery_stuck",
  "autobrowse_delivery_stuck",
];

/** Statuses that mean "finished," for the Done tab and dashboard stat. */
export const DONE_STATUSES: VideoStatus[] = ["done", "shipped", "scheduled", "posted"];

export const STATUS_LABELS: Record<VideoStatus, string> = {
  planning: "Planning",
  script_written: "Script Written",
  waiting_voiceover: "Waiting Voiceover",
  partial_voiceover: "Partial Voiceover",
  voiceover_error: "Voiceover Error",
  voiceover_done: "Voiceover Done",
  waiting_voice_timing: "Waiting Voice Timing",
  partial_voice_timing: "Partial Voice Timing",
  voice_timing_error: "Voice Timing Error",
  voice_timing_done: "Voice Timing Done",
  scenes_planned: "Scenes Planned",
  awaiting_media: "Awaiting Media",
  media_review: "Media Review",
  media_ready: "Media Ready",
  final_scene_planned: "Scene Planned",
  rendering: "Rendering",
  render_error: "Render Error",
  production_review: "Production Review",
  revision_requested: "Revision Requested",
  retrying: "Retrying",
  done: "Done",
  shipped: "Shipped",
  scheduled: "Scheduled",
  posted: "Posted",
  chatterbox_delivery_stuck: "Chatterbox Delivery Stuck",
  whisperx_delivery_stuck: "WhisperX Delivery Stuck",
  render_delivery_stuck: "Render Delivery Stuck",
  autobrowse_delivery_stuck: "Media Delivery Stuck",
};

/** Distinct status colors across all Citadel pipelines (no two statuses in a pipeline share a color). */
export type StatusColor =
  | "purple"
  | "violet"
  | "indigo"
  | "blue"
  | "sky"
  | "azure"
  | "cyan"
  | "teal"
  | "emerald"
  | "green"
  | "mint"
  | "lime"
  | "sage"
  | "yellow"
  | "ochre"
  | "amber"
  | "orange"
  | "bronze"
  | "rust"
  | "red"
  | "crimson"
  | "rose"
  | "pink"
  | "fuchsia"
  | "plum"
  | "berry"
  | "periwinkle"
  | "slate"
  | "gray";

export const STATUS_COLORS: Record<VideoStatus, StatusColor> = {
  planning: "purple",
  script_written: "indigo",
  waiting_voiceover: "cyan",
  partial_voiceover: "amber",
  voiceover_error: "red",
  voiceover_done: "teal",
  waiting_voice_timing: "sky",
  partial_voice_timing: "orange",
  voice_timing_error: "crimson",
  voice_timing_done: "blue",
  scenes_planned: "violet",
  awaiting_media: "azure",
  media_review: "yellow",
  media_ready: "mint",
  final_scene_planned: "periwinkle",
  rendering: "ochre",
  render_error: "rose",
  production_review: "lime",
  revision_requested: "pink",
  retrying: "bronze",
  done: "emerald",
  shipped: "green",
  scheduled: "plum",
  posted: "sage",
  chatterbox_delivery_stuck: "fuchsia",
  whisperx_delivery_stuck: "berry",
  render_delivery_stuck: "rust",
  autobrowse_delivery_stuck: "slate",
};
