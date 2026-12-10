import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { EVENT_STATUS_LABELS } from "@/lib/news-types";
import { ARTICLE_STATUS_LABELS } from "@/lib/article-types";
import { STATUS_LABELS } from "@/lib/types";
import { REPURPOSE_STATUS_LABELS } from "@/lib/repurpose-types";

export type BulkStatusTable = "events" | "articles" | "videos" | "repurpose_videos";

const ALLOWED_STATUSES: Record<BulkStatusTable, Set<string>> = {
  events: new Set(Object.keys(EVENT_STATUS_LABELS)),
  articles: new Set(Object.keys(ARTICLE_STATUS_LABELS)),
  videos: new Set(Object.keys(STATUS_LABELS)),
  repurpose_videos: new Set(Object.keys(REPURPOSE_STATUS_LABELS)),
};

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      table?: string;
      ids?: Array<string | number>;
      status?: string;
    };

    const table = body.table as BulkStatusTable | undefined;
    if (!table || !(table in ALLOWED_STATUSES)) {
      return NextResponse.json({ error: "Invalid pipeline table." }, { status: 400 });
    }

    const status = typeof body.status === "string" ? body.status.trim() : "";
    if (!status || !ALLOWED_STATUSES[table].has(status)) {
      return NextResponse.json({ error: "Invalid status for this pipeline." }, { status: 400 });
    }

    const ids = Array.isArray(body.ids)
      ? body.ids.filter((id) => id !== null && id !== undefined && id !== "")
      : [];
    if (ids.length === 0) {
      return NextResponse.json({ error: "Select at least one row." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from(table)
      .update({ status })
      .in("id", ids)
      .select("id");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, updated: data?.length ?? ids.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update statuses.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
