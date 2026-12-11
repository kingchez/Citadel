export type ArticleStatus =
  | "planning"
  | "researching"
  | "review_ready"
  | "revision_requested"
  | "canva_ready"
  | "final_review"
  | "approved"
  | "publishing"
  | "published"
  | "scheduled"
  | "posted"
  | "archived";

export interface ArticleProduct {
  asin: string;
  title: string;
  price?: string | null;
  extracted_price?: number | null;
  rating?: number | null;
  review_count?: number | null;
  thumbnail?: string | null;
  url?: string | null;
  sponsored?: boolean;
  bought_last_month?: string | null;
  clip?: "pending" | "done" | "error" | "exists" | "none";
  Exist?: string | number | false | null;
}

export interface ArticleRevisionEntry {
  id: string;
  note: string;
  status: "pending" | "resolved";
  created_at: string;
  resolved_at?: string | null;
}

export interface ArticleMediaInstruction {
  index: number;
  placeholder_id: string; // e.g. "media_index_1"
  type?: "screenshot" | "image" | "diagram" | "ai_prompt" | string;
  title: string;
  target_url?: string;
  navigation_steps?: string;
  capture_area?: string;
  highlight_notes?: string;
  caption?: string;
  ai_prompt?: string;
  uploaded?: boolean;
  drive_file_id?: string | null;
  drive_url?: string | null;
  direct_url?: string | null;
  wordpress_media_id?: number | null;
  uploaded_at?: string | null;
  notes?: string | null;
}

export interface ArticleSeoMetadata {
  focus_keyword?: string;
  secondary_keywords?: string[];
  meta_description?: string;
  schema_json?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ArticleSocialMetadata {
  x_post?: string;
  threads_post?: string;
  pinterest_pin?: {
    title?: string;
    description?: string;
    board?: string;
  };
  facebook_post?: string;
  [key: string]: unknown;
}

export interface ArticleRow {
  id: string;
  topic_id?: string | null;
  channel: string;
  category?: string | null;
  status: ArticleStatus;
  title: string;
  slug: string;
  body_html: string;
  product_ids: ArticleProduct[];
  media_instructions?: ArticleMediaInstruction[];
  wordpress_media_ids?: number[];
  thumbnail_drive_file_id?: string | null;
  thumbnail_drive_url?: string | null;
  wordpress_media_id?: number | null;
  seo_metadata: ArticleSeoMetadata;
  social_metadata: ArticleSocialMetadata;
  revision_history: ArticleRevisionEntry[];
  notes?: Record<string, unknown> | null;
  wordpress_post_id?: number | null;
  wordpress_url?: string | null;
  scheduled_for?: string | null;
  canva_design_url?: string | null;
  canva_template_key?: string | null;
  canva_design_version?: number | null;
  preferred_templates?: string[] | null;
  created_at: string;
  updated_at: string;
}

export type ContentTopicType = "article" | "video" | "shorts";

export interface ContentTopicRow {
  id: string;
  channel: string;
  category?: string | null;
  content_type: ContentTopicType;
  topic_title: string;
  target_keywords?: string[];
  target_week?: string | null;
  notes?: string | null;
  status: "proposed" | "approved" | "in_progress" | "completed" | "archived";
  created_at: string;
  updated_at: string;
}

export const ARTICLE_STATUS_LABELS: Record<ArticleStatus, string> = {
  planning: "Planning",
  researching: "Researching",
  review_ready: "Needs Review",
  revision_requested: "Revision Requested",
  canva_ready: "Canva Ready",
  final_review: "Final Review",
  approved: "Approved",
  publishing: "Publishing",
  published: "Published",
  scheduled: "Scheduled",
  posted: "Posted",
  archived: "Archived",
};

import type { StatusColor } from "./types";

export type ArticleStatusColor = StatusColor;

export const ARTICLE_STATUS_COLORS: Record<ArticleStatus, ArticleStatusColor> = {
  planning: "purple",
  researching: "cyan",
  review_ready: "amber",
  revision_requested: "pink",
  canva_ready: "teal",
  final_review: "yellow",
  approved: "blue",
  publishing: "orange",
  published: "green",
  scheduled: "plum",
  posted: "sage",
  archived: "slate",
};
