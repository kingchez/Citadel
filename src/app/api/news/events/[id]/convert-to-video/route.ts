import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

/**
 * Turns a reviewed news event into a video.
 * - Canva videos (`render_mode === "canva"`, whether voiced or voiceless) stay
 *   exclusively on `public.events` (`post_format: "video"`, `video_id: null`)
 *   and are never inserted into `public.videos`.
 * - Render server videos (`render_mode === "render"`) are inserted into
 *   `public.videos` with `priority: true` and linked via `events.video_id`.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const channel: string = body?.channel || "Viral Notes";
    const videoType: string = body?.video_type || "vertical-shorts";

    const supabase = getSupabaseAdmin();
    const { data: event, error: fetchError } = await supabase.from("events").select("*").eq("id", id).single();

    if (fetchError) {
      return NextResponse.json({ error: fetchError.message }, { status: fetchError.code === "PGRST116" ? 404 : 500 });
    }

    const voiceover = typeof body?.voiceover === "boolean" ? body.voiceover : (event.voiceover ?? true);
    const renderMode: "canva" | "render" =
      body?.render_mode === "render" || body?.render_mode === "canva"
        ? body.render_mode
        : event.render_mode === "render"
        ? "render"
        : "canva";

    if (renderMode === "canva") {
      const { data: updatedEvent, error: updateError } = await supabase
        .from("events")
        .update({
          post_format: "video",
          voiceover,
          render_mode: "canva",
          video_id: null,
        })
        .eq("id", id)
        .select()
        .single();

      if (updateError) {
        return NextResponse.json({ error: updateError.message }, { status: 500 });
      }

      return NextResponse.json({ event: updatedEvent, mode: "canva" });
    }

    if (event.video_id) {
      return NextResponse.json({ error: "This event has already been turned into a video." }, { status: 409 });
    }

    const title = event.social_headline || event.article?.title || event.event_title || `News event #${event.id}`;

    const { data: video, error: insertError } = await supabase
      .from("videos")
      .insert({
        title,
        channel,
        status: "planning",
        video_type: videoType,
        priority: true,
        voiceover,
        render_mode: "render",
        selected_media: event.selected_media || null,
        source_event_id: event.id,
        notes: {
          source: "news_pipeline",
          event_id: event.id,
          social_headline: event.social_headline,
          snapshot_summary: event.snapshot_summary,
          article: event.article,
          thumbnail: event.thumbnail,
          thumbnails: event.selected_thumbnails ?? null,
          selected_media: event.selected_media ?? null,
          voiceover,
          render_mode: "render",
          golden_window_hours: event.golden_window_hours,
        },
      })
      .select()
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }

    const { error: linkError } = await supabase
      .from("events")
      .update({
        post_format: "video",
        voiceover,
        render_mode: "render",
        video_id: video.id,
      })
      .eq("id", id);

    if (linkError) {
      return NextResponse.json({ error: linkError.message }, { status: 500 });
    }

    return NextResponse.json({ video, mode: "render" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
