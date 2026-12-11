import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

const VALID_CONTENT_TYPES = new Set(["article", "video", "shorts"]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const week = searchParams.get("week");
    const status = searchParams.get("status");
    const contentType = searchParams.get("content_type");

    const supabase = getSupabaseAdmin();
    let query = supabase
      .from("content_topics")
      .select("*")
      .order("created_at", { ascending: false });

    if (week) {
      query = query.eq("target_week", week);
    }
    if (status) {
      query = query.eq("status", status);
    }
    if (contentType && VALID_CONTENT_TYPES.has(contentType)) {
      query = query.eq("content_type", contentType);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ topics: data || [] });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const supabase = getSupabaseAdmin();

    const rawItems = Array.isArray(body) ? body : [body];
    const payload = rawItems.map((item) => ({
      ...item,
      content_type:
        typeof item?.content_type === "string" && VALID_CONTENT_TYPES.has(item.content_type)
          ? item.content_type
          : "article",
    }));

    const { data, error } = await supabase
      .from("content_topics")
      .insert(payload)
      .select();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ topics: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unknown error" },
      { status: 500 }
    );
  }
}
