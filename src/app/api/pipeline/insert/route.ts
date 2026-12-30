import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveVideoSource } from "@/lib/video-source";
import { addProductsToVideo } from "@/lib/add-products-to-video";
import { parseTimeToSeconds } from "@/lib/repurpose-utils";
import { MAX_SOURCES, newSourceItem } from "@/lib/repurpose-sources";
import { SUPPORTED_CHANNELS, type SubtitleChoice } from "@/lib/repurpose-types";
import {
  DIRECTION_VALUES,
  INTRO_CLIP_SOURCE_VALUES,
  INTRO_STYLE_VALUES,
  type DirectionChoice,
  type IntroClipSourceChoice,
  type IntroStyleChoice,
  type ScriptChoice,
} from "@/lib/video-options";
import type { MediaItem } from "@/lib/news-types";

const VIDEO_TYPES = ["vertical-shorts", "horizontal-long"];
const SUBTITLE_CHOICES: SubtitleChoice[] = ["yes", "no", "later"];
type VoiceoverMode = "keep_original" | "new_with_speech" | "new_no_speech";

interface SeparateLaneInput {
  url: unknown;
  title?: unknown;
  voiceover_mode?: unknown;
  intro_mode?: unknown;
  new_intro_url?: unknown;
  new_intro_start?: unknown;
  instructions?: unknown;
  subtitles?: unknown;
  change_script?: unknown;
  product_direction?: unknown;
}

function bad(message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status: 400 });
}

function validMedia(value: unknown): value is MediaItem[] {
  return (
    Array.isArray(value) &&
    value.every((m) => {
      if (!m || typeof m !== "object" || typeof m.url !== "string" || m.url === "") return false;
      if (m.description !== undefined && typeof m.description !== "string") return false;
      if (m.type === "image") return true;
      return (
        m.type === "clip" &&
        typeof m.start === "number" &&
        typeof m.end === "number" &&
        m.start >= 0 &&
        m.end > m.start
      );
    })
  );
}

function buildInstructionNotes(instructions: unknown[]): Record<string, unknown> {
  const notes: Record<string, unknown> = {};
  let n = 0;
  for (const raw of instructions) {
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text) continue;
    if (text.length > 2000) throw new Error("An instruction is too long (2000 characters max).");
    n += 1;
    notes[`note_${n}`] = text;
  }
  return notes;
}

/**
 * Add Video page insert, Viral Shop only for now.
 *  - mode "new"       -> a normal row in `videos`, status `planning`, exactly
 *                        like any other freshly planned video.
 *  - mode "repurpose" -> a row in `repurpose_videos` (its own status flow)
 *                        plus a linked row in `videos` at `planning`, created
 *                        together in one transaction.
 *    When `video_kind === "separate"`, creates N independent repurpose + video
 *    lanes sharing the same product ASIN/URL, with optional `_main_product_clip`
 *    gating so the Product Clips table is skipped when already covered.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));

    const mode = body?.mode;
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const channel = typeof body?.channel === "string" ? body.channel.trim() : "";
    const videoType = body?.video_type;
    const priority = body?.priority === true;
    const holdForMerge = mode === "repurpose" && body?.hold_for_merge === true;
    const scrapedVideoId = typeof body?.scraped_video_id === "string" && body.scraped_video_id ? body.scraped_video_id : null;
    const subtitles: SubtitleChoice = SUBTITLE_CHOICES.includes(body?.subtitles) ? body.subtitles : "later";
    const changeScript: ScriptChoice = body?.change_script === "yes" || body?.change_script === "no" ? body.change_script : "later";
    const direction: DirectionChoice = (DIRECTION_VALUES as readonly string[]).includes(body?.product_direction) ? body.product_direction : "later";

    const voiceover = body?.voiceover !== false;
    const renderMode: "render" | "canva" = body?.render_mode === "canva" ? "canva" : (body?.render_mode === "render" ? "render" : (voiceover ? "render" : "canva"));
    const selectedMedia: MediaItem[] = Array.isArray(body?.selected_media) ? body.selected_media : [];

    const introStyle: IntroStyleChoice | null = (INTRO_STYLE_VALUES as readonly string[]).includes(body?.intro_style)
      ? (body.intro_style as IntroStyleChoice)
      : null;
    const introClipSource: IntroClipSourceChoice | null = (INTRO_CLIP_SOURCE_VALUES as readonly string[]).includes(body?.intro_clip_source)
      ? (body.intro_clip_source as IntroClipSourceChoice)
      : null;
    const introClipStartRaw = typeof body?.intro_clip_start === "string" ? body.intro_clip_start.trim() : "";

    if (mode !== "new" && mode !== "repurpose") return bad("mode must be 'new' or 'repurpose'.");
    if (!title) return bad("Title is required.");
    if (title.length > 200) return bad("Title is too long (200 characters max).");
    if (!(SUPPORTED_CHANNELS as readonly string[]).includes(channel)) {
      return bad("Only Viral Shop is supported on this page for now.");
    }
    if (!VIDEO_TYPES.includes(videoType)) return bad("video_type must be 'vertical-shorts' or 'horizontal-long'.");

    const supabase = getSupabaseAdmin();

    // Separate-lanes repurpose batch: N URLs -> N independent repurpose_videos + videos pairs sharing 1 product.
    if (mode === "repurpose" && body?.video_kind === "separate") {
      const rawLanes: SeparateLaneInput[] = Array.isArray(body?.lanes) ? body.lanes : [];
      if (rawLanes.length < 1) return bad("Add at least one video link.");
      if (rawLanes.length > MAX_SOURCES) return bad(`At most ${MAX_SOURCES} videos can be added at once.`);

      const mainClipIndex = typeof body?.main_clip_index === "number" && Number.isInteger(body.main_clip_index) && body.main_clip_index >= 0 && body.main_clip_index < rawLanes.length
        ? body.main_clip_index
        : null;
      const productsRaw = typeof body?.products_raw === "string" ? body.products_raw.trim() : "";
      const hasProducts = productsRaw.length > 0;
      const skipProductClips = hasProducts && mainClipIndex !== null;

      const preparedLanes = [];
      for (let i = 0; i < rawLanes.length; i++) {
        const lane = rawLanes[i];
        const label = rawLanes.length > 1 ? `Video ${i + 1}` : "Video link";
        const resolved = resolveVideoSource(lane?.url, label);
        if (!resolved.ok) return bad(resolved.error);

        const laneTitleRaw = typeof lane?.title === "string" ? lane.title.trim() : "";
        const laneTitle = laneTitleRaw || (rawLanes.length > 1 ? `${title} (${i + 1}/${rawLanes.length})` : title);
        if (laneTitle.length > 200) return bad(`${label}: title is too long (200 characters max).`);

        const voMode: VoiceoverMode =
          lane?.voiceover_mode === "keep_original" || lane?.voiceover_mode === "new_no_speech" || lane?.voiceover_mode === "new_with_speech"
            ? lane.voiceover_mode
            : "keep_original";
        const laneVoiceover = voMode !== "keep_original";
        const skipInitialSplit = voMode !== "new_with_speech";

        const laneIntroMode: "none" | "keep_original" | "replace" =
          lane?.intro_mode === "none" || lane?.intro_mode === "replace" ? lane.intro_mode : "keep_original";
        let laneIntroUrl: string | null = null;
        let laneIntroStart: number | null = null;
        if (laneIntroMode === "replace") {
          const introRes = resolveVideoSource(lane?.new_intro_url, `${label} new intro`);
          if (!introRes.ok) return bad(introRes.error);
          const start = typeof lane?.new_intro_start === "string" ? parseTimeToSeconds(lane.new_intro_start) : null;
          if (start === null) return bad(`${label} new intro start time: use a format like 0:13 or 1:05.`);
          laneIntroUrl = introRes.url;
          laneIntroStart = start;
        }

        let laneNotes: Record<string, unknown>;
        try {
          laneNotes = buildInstructionNotes(Array.isArray(lane?.instructions) ? lane.instructions : []);
        } catch (err) {
          return bad(err instanceof Error ? `${label}: ${err.message}` : `${label}: invalid instruction.`);
        }

        const laneSubtitles: SubtitleChoice = SUBTITLE_CHOICES.includes(lane?.subtitles as SubtitleChoice) ? (lane.subtitles as SubtitleChoice) : "later";
        const laneScript: ScriptChoice = lane?.change_script === "yes" || lane?.change_script === "no" ? lane.change_script : "later";
        const laneDirection: DirectionChoice = (DIRECTION_VALUES as readonly string[]).includes(lane?.product_direction as string)
          ? (lane.product_direction as DirectionChoice)
          : "later";

        if (laneVoiceover) {
          if (laneSubtitles === "yes") {
            laneNotes.subtitles = "yes";
            laneNotes.subtitle_style = "capcut-style word-highlight (default)";
          } else if (laneSubtitles === "no") {
            laneNotes.subtitles = "no";
          }
          if (laneScript !== "later") laneNotes.change_product_video_script = laneScript;
          if (laneDirection !== "later") laneNotes.product_listing_direction = laneDirection;
        }
        if (laneIntroMode === "none") {
          laneNotes.intro_style = "none";
          laneNotes.intro_clip_source = "none";
        } else {
          laneNotes.intro_style = "single";
          laneNotes.intro_clip_source = laneIntroMode;
        }
        if (skipInitialSplit) laneNotes._skip_initial_split = true;
        if (mainClipIndex === i) laneNotes._main_product_clip = true;

        preparedLanes.push({
          laneTitle,
          source: newSourceItem(resolved.url, 0),
          laneIntroMode,
          laneIntroUrl,
          laneIntroStart,
          laneVoiceover,
          isMainClip: mainClipIndex === i,
          rpcNotes: {
            ...laneNotes,
            _voiceover: laneVoiceover,
            _render_mode: "render",
            ...(skipProductClips ? { _products_step: "skipped" } : {}),
          },
        });
      }

      const createdItems: Array<{ repurpose_id: string; video_id: string }> = [];
      const warnings: string[] = [];
      let lastProductsResult = null;

      for (const lane of preparedLanes) {
        const { data, error } = await supabase.rpc("create_repurpose_with_video", {
          p_title: lane.laneTitle,
          p_channel: channel,
          p_video_type: videoType,
          p_sources: [lane.source],
          p_intro_mode: lane.laneIntroMode,
          p_new_intro_url: lane.laneIntroUrl,
          p_new_intro_start_seconds: lane.laneIntroStart,
          p_notes: lane.rpcNotes,
        });
        if (error) return NextResponse.json({ error: error.message }, { status: 500 });
        const created = Array.isArray(data) ? data[0] : data;
        if (priority && created?.video_id) {
          const { error: prioError } = await supabase.from("videos").update({ priority: true }).eq("id", created.video_id);
          if (prioError) warnings.push(`Couldn't mark priority on "${lane.laneTitle}": ${prioError.message}`);
        }
        if (hasProducts && created?.video_id) {
          lastProductsResult = await addProductsToVideo(created.video_id, productsRaw);
          if (skipProductClips) {
            const { data: vRow } = await supabase
              .from("videos")
              .select("product_ids, Products_Processing_Status")
              .eq("id", created.video_id)
              .maybeSingle();
            if (lane.isMainClip) {
              // Hold the shop pass until RP Upload Main Clip to R2 finishes for new ASINs.
              if (vRow?.Products_Processing_Status === "pending") {
                await supabase
                  .from("videos")
                  .update({ Products_Processing_Status: "awaiting_clips" })
                  .eq("id", created.video_id);
              }
            } else if (Array.isArray(vRow?.product_ids)) {
              const updatedProducts = vRow.product_ids.map((p: Record<string, unknown>) =>
                p.clip === "exists" ? p : { ...p, clip: "none" }
              );
              await supabase
                .from("videos")
                .update({ product_ids: updatedProducts, Products_Processing_Status: "done" })
                .eq("id", created.video_id);
            }
          }
        }
        createdItems.push({ repurpose_id: created?.repurpose_id, video_id: created?.video_id });
      }

      return NextResponse.json({
        mode,
        video_kind: "separate",
        items: createdItems,
        products: lastProductsResult,
        warnings,
      });
    }

    if (!voiceover && renderMode === "canva") {
      if (selectedMedia.length === 0) {
        return bad("Add at least one clip or image for a Canva short.");
      }
      if (!validMedia(selectedMedia)) {
        return bad("Each clip needs a start time before its end time, and every item needs a valid URL.");
      }
      if (selectedMedia.some((m) => !m.description || !m.description.trim())) {
        return bad("Describe what each image or clip shows so the captions can match it.");
      }
    }

    // Notes = ONLY what King typed + chosen options. Each instruction is its own item (note_1, note_2, ...).
    let notes: Record<string, unknown>;
    try {
      notes = buildInstructionNotes(Array.isArray(body?.instructions) ? body.instructions : []);
    } catch (err) {
      return bad(err instanceof Error ? err.message : "Invalid instruction.");
    }
    if (voiceover) {
      if (subtitles === "yes") {
        notes.subtitles = "yes";
        notes.subtitle_style = "capcut-style word-highlight (default)";
      } else if (subtitles === "no") {
        notes.subtitles = "no";
      }
      if (changeScript !== "later") notes.change_product_video_script = changeScript;
      if (direction !== "later") notes.product_listing_direction = direction;
    }
    if (mode === "repurpose" && (voiceover || renderMode === "render")) {
      const resolvedStyle: IntroStyleChoice = introStyle ?? (body?.intro_mode === "replace" ? "single" : body?.intro_mode === "none" ? "none" : "four_clips");
      const resolvedSource: IntroClipSourceChoice =
        resolvedStyle === "none"
          ? "none"
          : resolvedStyle === "four_clips"
            ? "random_from_video"
            : introClipSource ?? (body?.intro_mode === "replace" ? "replace" : "keep_original");
      notes.intro_style = resolvedStyle;
      notes.intro_clip_source = resolvedSource;
      if (resolvedStyle === "single" && resolvedSource === "clip_from_video" && introClipStartRaw) {
        const clipStartSec = parseTimeToSeconds(introClipStartRaw);
        if (clipStartSec === null) return bad("Clip start time: use a format like 0:13 or 1:05.");
        notes.intro_clip_start = introClipStartRaw;
      }
    }
    const notesOrNull = Object.keys(notes).length > 0 ? notes : null;

    // Voiceless Canva shorts do not need audio extraction/transcription in repurpose_videos;
    // they insert directly into `videos` with status 'planning'.
    if (mode === "new" || (!voiceover && renderMode === "canva")) {
      const { data, error } = await supabase
        .from("videos")
        .insert({
          title,
          channel,
          status: "planning",
          video_type: videoType,
          voiceover,
          render_mode: renderMode,
          selected_media: selectedMedia.length > 0 ? selectedMedia : null,
          notes: notesOrNull,
          ...(priority ? { priority: true } : {}),
        })
        .select("id, title, status")
        .single();
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      const warnings: string[] = [];
      if (scrapedVideoId) {
        const { error: delError } = await supabase.from("repurpose_scraped_videos").delete().eq("id", scrapedVideoId);
        if (delError) warnings.push(`It was added, but couldn't be removed from the review pool: ${delError.message}`);
      }

      const products = await addProductsToVideo(data.id, body?.products_raw);
      return NextResponse.json({ mode, video: data, products, warnings });
    }

    if (scrapedVideoId) {
      const pooled = await supabase.from("repurpose_scraped_videos").select("id").eq("id", scrapedVideoId).maybeSingle();
      if (pooled.error) return NextResponse.json({ error: pooled.error.message }, { status: 500 });
      if (!pooled.data) {
        return NextResponse.json({ error: "That video is no longer in the review pool (it was already added or removed). Refresh the list." }, { status: 409 });
      }
    }

    // mode === "repurpose": one video (single) or several (merge) - each link becomes one json item.
    const rawUrls: unknown[] = Array.isArray(body?.source_video_urls)
      ? body.source_video_urls
      : body?.source_video_url
        ? [body.source_video_url]
        : [];
    if (rawUrls.length < 1) return bad("Add at least one video link.");
    if (rawUrls.length > MAX_SOURCES) return bad(`At most ${MAX_SOURCES} videos can be merged.`);
    const sources = [];
    for (let i = 0; i < rawUrls.length; i++) {
      const resolved = resolveVideoSource(rawUrls[i], rawUrls.length > 1 ? `Video ${i + 1}` : "Video link");
      if (!resolved.ok) return bad(resolved.error);
      sources.push(newSourceItem(resolved.url, i));
    }

    const isExternalIntro =
      (introStyle === "single" || introStyle === null) &&
      (body?.intro_mode === "replace" || introClipSource === "replace");
    const introMode = introStyle === "none" || body?.intro_mode === "none" ? "none" : isExternalIntro ? "replace" : "keep_original";
    let newIntroUrl: string | null = null;
    let newIntroStart: number | null = null;

    if (introMode === "replace") {
      const intro = resolveVideoSource(body?.new_intro_url, "New intro link");
      if (!intro.ok) return bad(intro.error);
      const start = typeof body?.new_intro_start === "string" ? parseTimeToSeconds(body.new_intro_start) : null;
      if (start === null) return bad("New intro start time: use a format like 0:13 or 1:05.");
      newIntroUrl = intro.url;
      newIntroStart = start;
    }

    // Pass _voiceover, _render_mode, and optional _selected_media inside p_notes;
    // create_repurpose_with_video sets them on `videos` and strips them from `notes`.
    const rpcNotes = {
      ...(notesOrNull || {}),
      _voiceover: voiceover,
      _render_mode: renderMode,
      ...(selectedMedia.length > 0 ? { _selected_media: selectedMedia } : {}),
    };

    const { data, error } = await supabase.rpc("create_repurpose_with_video", {
      p_title: title,
      p_channel: channel,
      p_video_type: videoType,
      p_sources: sources,
      p_intro_mode: introMode,
      p_new_intro_url: newIntroUrl,
      p_new_intro_start_seconds: newIntroStart,
      p_notes: rpcNotes,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const created = Array.isArray(data) ? data[0] : data;
    const warnings: string[] = [];
    if (holdForMerge) {
      const { data: held, error: holdError } = await supabase
        .from("repurpose_videos")
        .update({ status: "waiting_merge" })
        .eq("id", created?.repurpose_id)
        .eq("status", "pending_download")
        .select("id")
        .maybeSingle();
      if (holdError || !held) warnings.push("It was added, but couldn't be put on hold for merging (processing may have already started).");
    }
    if (priority) {
      const { error: prioError } = await supabase.from("videos").update({ priority: true }).eq("id", created?.video_id);
      if (prioError) warnings.push(`It was added, but couldn't be marked priority: ${prioError.message}`);
    }
    if (scrapedVideoId) {
      const { data: pooledRow } = await supabase.from("repurpose_scraped_videos").select("source_channel_id").eq("id", scrapedVideoId).maybeSingle();
      if (pooledRow?.source_channel_id) {
        const { error: chError } = await supabase.from("repurpose_videos").update({ source_channel_id: pooledRow.source_channel_id }).eq("id", created?.repurpose_id);
        if (chError) warnings.push(`It was added, but its source channel couldn't be saved (the product search will read every channel's site): ${chError.message}`);
      }
      const { error: delError } = await supabase.from("repurpose_scraped_videos").delete().eq("id", scrapedVideoId);
      if (delError) warnings.push(`It was added, but couldn't be removed from the review pool: ${delError.message}`);
    }
    const products = await addProductsToVideo(created?.video_id, body?.products_raw);
    return NextResponse.json({
      mode,
      item: { id: created?.repurpose_id, status: "pending_download" },
      video: { id: created?.video_id, status: "planning" },
      products,
      warnings,
    });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Unknown error" }, { status: 500 });
  }
}
