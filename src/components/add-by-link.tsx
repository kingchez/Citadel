"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { Choice, Field, OptionalProducts, PriorityField, ScriptAndDirectionFields } from "@/components/add-video-ui";
import { MediaClipsBuilder } from "@/components/media-clips-builder";
import type { MediaItem } from "@/lib/news-types";
import type { DirectionChoice, IntroStyleChoice, ScriptChoice } from "@/lib/video-options";
import { parseTimeToSeconds, formatSeconds } from "@/lib/repurpose-utils";
import { classifyVideoUrl } from "@/lib/video-source";
import { MAX_SOURCES } from "@/lib/repurpose-sources";
import { SUPPORTED_CHANNELS, type SubtitleChoice } from "@/lib/repurpose-types";

type Mode = "repurpose" | "new";
type SingleIntroSource = "keep_original" | "clip_from_video" | "replace";
type VideoKind = "single" | "merge" | "separate";
type LaneVoiceoverMode = "keep_original" | "new_with_speech" | "new_no_speech";
type LaneIntroMode = "none" | "keep_original" | "replace";

interface SeparateLaneState {
  url: string;
  title: string;
  voiceover_mode: LaneVoiceoverMode;
  intro_mode: LaneIntroMode;
  new_intro_url: string;
  new_intro_start: string;
  instructions: string[];
  subtitles: SubtitleChoice;
  change_script: ScriptChoice;
  product_direction: DirectionChoice;
}

const emptyLane = (): SeparateLaneState => ({
  url: "",
  title: "",
  voiceover_mode: "keep_original",
  intro_mode: "none",
  new_intro_url: "",
  new_intro_start: "",
  instructions: [""],
  subtitles: "later",
  change_script: "later",
  product_direction: "later",
});

export function AddByLink() {
  const router = useRouter();

  const [channels, setChannels] = useState<string[]>([]);
  const [videoType, setVideoType] = useState<"vertical-shorts" | "horizontal-long">("vertical-shorts");
  const [channel, setChannel] = useState("");
  const [mode, setMode] = useState<Mode>("repurpose");
  const [title, setTitle] = useState("");
  const [voiceover, setVoiceover] = useState(true);
  const [renderMode, setRenderMode] = useState<"canva" | "render">("canva");
  const [selectedMedia, setSelectedMedia] = useState<MediaItem[]>([]);
  const [videoKind, setVideoKind] = useState<VideoKind>("single");
  const [sourceUrls, setSourceUrls] = useState<string[]>([""]);
  const [lanes, setLanes] = useState<SeparateLaneState[]>([emptyLane()]);
  const [mainClipIndex, setMainClipIndex] = useState<number | null>(0);
  const [introStyle, setIntroStyle] = useState<IntroStyleChoice>("four_clips");
  const [singleIntroSource, setSingleIntroSource] = useState<SingleIntroSource>("keep_original");
  const [introClipStart, setIntroClipStart] = useState("");
  const [introUrl, setIntroUrl] = useState("");
  const [introStart, setIntroStart] = useState("");
  const [productsRaw, setProductsRaw] = useState("");
  const [subtitles, setSubtitles] = useState<SubtitleChoice>("later");
  const [changeScript, setChangeScript] = useState<ScriptChoice>("later");
  const [direction, setDirection] = useState<DirectionChoice>("later");
  const [instructions, setInstructions] = useState<string[]>([""]);
  const [priority, setPriority] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedLines, setFailedLines] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ message: string; lines: string[]; href: string } | null>(null);

  useEffect(() => {
    fetch("/api/channels")
      .then((r) => r.json())
      .then((data: { channels?: string[] }) => {
        const list = data.channels || [];
        setChannels(list);
        setChannel((prev) => prev || (list.includes("Viral Shop") ? "Viral Shop" : ""));
      })
      .catch(() => setError("Couldn't load channels."));
  }, []);

  const supported = (SUPPORTED_CHANNELS as readonly string[]).includes(channel);
  const startSeconds = useMemo(() => parseTimeToSeconds(introStart), [introStart]);
  const clipStartSeconds = useMemo(() => parseTimeToSeconds(introClipStart), [introClipStart]);
  const downloadNote = (url: string) => {
    const kind = url.trim() ? classifyVideoUrl(url) : "direct";
    if (kind === "direct") return null;
    const label = kind === "youtube" ? "YouTube" : kind === "tiktok" ? "TikTok" : "Instagram";
    return `${label} link - it will be downloaded automatically before processing.`;
  };

  const changeKind = (k: VideoKind) => {
    setVideoKind(k);
    if (k === "single") setSourceUrls((prev) => [prev[0] ?? ""]);
    else if (k === "merge") setSourceUrls((prev) => (prev.length >= 2 ? prev : [...prev, ""]));
  };
  const setUrlAt = (i: number, v: string) => setSourceUrls((prev) => prev.map((u, idx) => (idx === i ? v : u)));
  const updateLane = (i: number, patch: Partial<SeparateLaneState>) =>
    setLanes((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const activeUrls = videoKind === "single" ? sourceUrls.slice(0, 1) : sourceUrls;

  const isSeparate = mode === "repurpose" && videoKind === "separate";

  const introValid =
    introStyle === "four_clips" ||
    introStyle === "none" ||
    singleIntroSource === "keep_original" ||
    (singleIntroSource === "clip_from_video" && (!introClipStart.trim() || clipStartSeconds !== null)) ||
    (singleIntroSource === "replace" && !!introUrl.trim() && startSeconds !== null);

  const separateValid =
    lanes.length >= 1 &&
    lanes.every(
      (l) =>
        !!l.url.trim() &&
        (l.intro_mode !== "replace" || (!!l.new_intro_url.trim() && parseTimeToSeconds(l.new_intro_start) !== null))
    );

  const canSubmit =
    supported &&
    !!title.trim() &&
    (mode === "new" ||
      (isSeparate
        ? separateValid
        : activeUrls.length >= 1 &&
          activeUrls.every((u) => !!u.trim()) &&
          introValid &&
          (voiceover || renderMode !== "canva" || (selectedMedia.length > 0 && selectedMedia.every((m) => !!m.description?.trim())))));

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    setFailedLines([]);
    try {
      const isExternalReplace = introStyle === "single" && singleIntroSource === "replace";
      const payload = isSeparate
        ? {
            mode,
            video_kind: "separate",
            title,
            channel,
            video_type: videoType,
            products_raw: productsRaw,
            priority,
            main_clip_index: mainClipIndex,
            lanes: lanes.map((l) => ({
              url: l.url.trim(),
              title: l.title.trim() || undefined,
              voiceover_mode: l.voiceover_mode,
              intro_mode: l.intro_mode,
              ...(l.intro_mode === "replace" ? { new_intro_url: l.new_intro_url.trim(), new_intro_start: l.new_intro_start.trim() } : {}),
              instructions: l.instructions.map((t) => t.trim()).filter(Boolean),
              subtitles: l.subtitles,
              change_script: l.change_script,
              product_direction: l.product_direction,
            })),
          }
        : {
            mode,
            title,
            channel,
            video_type: videoType,
            voiceover,
            render_mode: voiceover ? "render" : renderMode,
            selected_media: !voiceover && renderMode === "canva" ? selectedMedia : undefined,
            subtitles,
            change_script: changeScript,
            product_direction: direction,
            instructions: instructions.map((t) => t.trim()).filter(Boolean),
            products_raw: productsRaw,
            priority,
            ...(mode === "repurpose"
              ? {
                  source_video_urls: activeUrls.map((u) => u.trim()),
                  intro_style: introStyle,
                  intro_clip_source: introStyle === "none" ? "none" : introStyle === "four_clips" ? "random_from_video" : singleIntroSource,
                  ...(introStyle === "single" && singleIntroSource === "clip_from_video" && introClipStart.trim()
                    ? { intro_clip_start: introClipStart.trim() }
                    : {}),
                  intro_mode: introStyle === "none" ? "none" : isExternalReplace ? "replace" : "keep_original",
                  ...(isExternalReplace ? { new_intro_url: introUrl, new_intro_start: introStart } : {}),
                }
              : {}),
          };

      const res = await fetch("/api/pipeline/insert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Something went wrong.");
        setFailedLines(data.failed || []);
        return;
      }
      const href = data.mode === "new" || (!isSeparate && !voiceover && renderMode === "canva") ? `/pipeline/videos/${data.video.id}` : "/pipeline/repurpose";
      const p = data.products as { error?: string; failed?: string[] } | null;
      const warnings = (data.warnings as string[] | undefined) || [];
      if (warnings.length > 0 && !(p && (p.error || (p.failed && p.failed.length > 0)))) {
        setNotice({ message: warnings.join(" "), lines: [], href });
        return;
      }
      if (p && (p.error || (p.failed && p.failed.length > 0))) {
        setNotice({
          message: p.error
            ? `Video created, but the products couldn't be added: ${p.error} You can add them from the video page.`
            : "Video created. These product links/ASINs couldn't be read (the rest were added):",
          lines: p.failed || [],
          href,
        });
        return;
      }
      router.push(href);
    } catch {
      setError("Network error - nothing was saved.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto">
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4 sm:p-6 space-y-6">
        <Field label="Video type">
          <div className="flex gap-2">
            <Choice value="vertical-shorts" current={videoType} onSelect={setVideoType}>
              Short (vertical)
            </Choice>
            <Choice value="horizontal-long" current={videoType} onSelect={setVideoType}>
              Long (horizontal)
            </Choice>
          </div>
        </Field>

        <Field label="Channel">
          <select className="input-field text-sm" value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="">Select a channel…</option>
            {channels.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {channel && !supported && (
            <p className="text-xs text-[var(--color-amber)]">Only Viral Shop is supported on this page for now.</p>
          )}
        </Field>

        {supported && (
          <>
            <Field label="Kind">
              <div className="flex gap-2">
                <Choice value="repurpose" current={mode} onSelect={setMode}>
                  Repurpose
                </Choice>
                <Choice value="new" current={mode} onSelect={setMode}>
                  New
                </Choice>
              </div>
            </Field>

            <Field label={isSeparate ? "Base title" : "Title"}>
              <input
                className="input-field text-sm"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isSeparate ? "Base title for these videos (e.g. Product Name)" : "Working title for this video"}
                maxLength={200}
              />
            </Field>

            {mode === "repurpose" && (
              <Field label="Kind of video">
                <div className="flex gap-2 flex-wrap">
                  <Choice value="single" current={videoKind} onSelect={changeKind}>
                    Single video
                  </Choice>
                  <Choice value="merge" current={videoKind} onSelect={changeKind}>
                    Merge several videos
                  </Choice>
                  <Choice value="separate" current={videoKind} onSelect={changeKind}>
                    Separate videos (same product)
                  </Choice>
                </div>
              </Field>
            )}

            {!isSeparate && (
              <>
                <Field label="Voice-over">
                  <div className="flex gap-2">
                    <Choice value="voiced" current={voiceover ? "voiced" : "voiceless"} onSelect={() => setVoiceover(true)}>
                      With voice-over
                    </Choice>
                    <Choice value="voiceless" current={voiceover ? "voiced" : "voiceless"} onSelect={() => setVoiceover(false)}>
                      No voice-over
                    </Choice>
                  </div>
                </Field>

                {!voiceover && (
                  <Field label="Render with">
                    <div className="flex gap-2">
                      <Choice value="canva" current={renderMode} onSelect={setRenderMode}>
                        Canva template
                      </Choice>
                      <Choice value="render" current={renderMode} onSelect={setRenderMode}>
                        Render server
                      </Choice>
                    </div>
                  </Field>
                )}

                {!voiceover && renderMode === "canva" && (
                  <MediaClipsBuilder
                    items={selectedMedia}
                    onChange={setSelectedMedia}
                    defaultUrl={activeUrls[0] || ""}
                  />
                )}
              </>
            )}

            {mode === "repurpose" && isSeparate && (
              <Field
                label="Videos (each processed in its own lane)"
                hint="Each link is downloaded and processed on its own, sharing the product ASIN/URL below. Choose one as the Main product video so it skips the Product Clips table."
              >
                <div className="space-y-4">
                  {lanes.map((lane, i) => {
                    const laneIntroStartSec = parseTimeToSeconds(lane.new_intro_start);
                    return (
                      <div key={i} className="rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] p-4 space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[var(--text)]">Video {i + 1}</span>
                          <div className="flex items-center gap-3">
                            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] cursor-pointer">
                              <input
                                type="radio"
                                name="main-product-clip"
                                checked={mainClipIndex === i}
                                onChange={() => setMainClipIndex(i)}
                              />
                              Main product video
                            </label>
                            {lanes.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setLanes((prev) => prev.filter((_, idx) => idx !== i));
                                  setMainClipIndex((prev) => (prev === i ? null : prev !== null && prev > i ? prev - 1 : prev));
                                }}
                                className="text-xs text-[var(--text-faint)] hover:text-[var(--color-red)]"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <input
                            className="input-field text-sm font-mono"
                            value={lane.url}
                            onChange={(e) => updateLane(i, { url: e.target.value })}
                            placeholder="https://www.instagram.com/reel/…  or  YouTube / TikTok / Drive link"
                          />
                          {downloadNote(lane.url) && <p className="text-xs text-[var(--color-purple)]">{downloadNote(lane.url)}</p>}
                        </div>

                        <input
                          className="input-field text-sm"
                          value={lane.title}
                          onChange={(e) => updateLane(i, { title: e.target.value })}
                          placeholder="Optional title override for this video"
                          maxLength={200}
                        />

                        <Field label="Voice-over">
                          <div className="flex gap-2 flex-wrap">
                            <Choice value="keep_original" current={lane.voiceover_mode} onSelect={(v) => updateLane(i, { voiceover_mode: v })}>
                              Keep original (no VO)
                            </Choice>
                            <Choice value="new_with_speech" current={lane.voiceover_mode} onSelect={(v) => updateLane(i, { voiceover_mode: v })}>
                              New VO (has speech)
                            </Choice>
                            <Choice value="new_no_speech" current={lane.voiceover_mode} onSelect={(v) => updateLane(i, { voiceover_mode: v })}>
                              New VO (no speech — from product)
                            </Choice>
                          </div>
                        </Field>

                        <Field label="Intro">
                          <div className="flex gap-2 flex-wrap">
                            <Choice value="none" current={lane.intro_mode} onSelect={(v) => updateLane(i, { intro_mode: v })}>
                              No intro
                            </Choice>
                            <Choice value="keep_original" current={lane.intro_mode} onSelect={(v) => updateLane(i, { intro_mode: v })}>
                              Keep original
                            </Choice>
                            <Choice value="replace" current={lane.intro_mode} onSelect={(v) => updateLane(i, { intro_mode: v })}>
                              New intro
                            </Choice>
                          </div>
                        </Field>

                        {lane.intro_mode === "replace" && (
                          <div className="space-y-3 pl-3 border-l border-[var(--border)]">
                            <input
                              className="input-field text-sm font-mono"
                              value={lane.new_intro_url}
                              onChange={(e) => updateLane(i, { new_intro_url: e.target.value })}
                              placeholder="New intro URL (IG / YT / TikTok / Drive)"
                            />
                            {downloadNote(lane.new_intro_url) && (
                              <p className="text-xs text-[var(--color-purple)]">{downloadNote(lane.new_intro_url)}</p>
                            )}
                            <input
                              className="input-field text-sm font-mono w-40"
                              value={lane.new_intro_start}
                              onChange={(e) => updateLane(i, { new_intro_start: e.target.value })}
                              placeholder="Start time (e.g. 0:00)"
                            />
                            {lane.new_intro_start.trim() && laneIntroStartSec === null && (
                              <p className="text-xs text-[var(--color-red)]">Not a valid time.</p>
                            )}
                          </div>
                        )}

                        <Field label="Notes for the agent">
                          <div className="space-y-2">
                            {lane.instructions.map((inst, j) => (
                              <div key={j} className="flex gap-2 items-start">
                                <textarea
                                  className="input-field text-sm resize-none flex-1"
                                  rows={2}
                                  value={inst}
                                  onChange={(e) =>
                                    updateLane(i, {
                                      instructions: lane.instructions.map((x, idx) => (idx === j ? e.target.value : x)),
                                    })
                                  }
                                  placeholder={`Instruction ${j + 1} for Video ${i + 1}`}
                                  maxLength={2000}
                                />
                                {lane.instructions.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateLane(i, { instructions: lane.instructions.filter((_, idx) => idx !== j) })
                                    }
                                    className="text-xs text-[var(--text-faint)] hover:text-[var(--color-red)] px-2 pt-2"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => updateLane(i, { instructions: [...lane.instructions, ""] })}
                              className="text-xs font-medium text-[var(--color-purple)] hover:underline"
                            >
                              + Add instruction
                            </button>
                          </div>
                        </Field>

                        {lane.voiceover_mode !== "keep_original" && (
                          <div className="space-y-3 pt-2 border-t border-[var(--border)]">
                            <Field label="Subtitles">
                              <div className="flex gap-2 flex-wrap">
                                <Choice value="yes" current={lane.subtitles} onSelect={(v) => updateLane(i, { subtitles: v })}>
                                  Yes
                                </Choice>
                                <Choice value="no" current={lane.subtitles} onSelect={(v) => updateLane(i, { subtitles: v })}>
                                  No
                                </Choice>
                                <Choice value="later" current={lane.subtitles} onSelect={(v) => updateLane(i, { subtitles: v })}>
                                  Decide later
                                </Choice>
                              </div>
                            </Field>
                            <ScriptAndDirectionFields
                              script={lane.change_script}
                              onScript={(v) => updateLane(i, { change_script: v })}
                              direction={lane.product_direction}
                              onDirection={(v) => updateLane(i, { product_direction: v })}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <div className="flex items-center justify-between flex-wrap gap-2">
                    {lanes.length < MAX_SOURCES && (
                      <button
                        type="button"
                        onClick={() => setLanes((prev) => [...prev, emptyLane()])}
                        className="text-xs font-medium text-[var(--color-purple)] hover:underline"
                      >
                        + Add another video
                      </button>
                    )}
                    <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] cursor-pointer">
                      <input
                        type="radio"
                        name="main-product-clip"
                        checked={mainClipIndex === null}
                        onChange={() => setMainClipIndex(null)}
                      />
                      No main product video (send to Product Clips table)
                    </label>
                  </div>
                </div>
              </Field>
            )}

            {mode === "repurpose" && !isSeparate && (
              <>
                <Field
                  label={videoKind === "merge" ? "Videos to merge (in order)" : "Original video link"}
                  hint="Each link: Google Drive, a YouTube, TikTok, or Instagram link, or a direct link to the video file. Must be reachable without signing in."
                >
                  <div className="space-y-2">
                    {activeUrls.map((u, i) => (
                      <div key={i} className="space-y-1">
                        <div className="flex gap-2 items-center">
                          {videoKind === "merge" && (
                            <span className="text-xs font-semibold text-[var(--text-faint)] w-14 flex-shrink-0">Video {i + 1}</span>
                          )}
                          <input
                            className="input-field text-sm font-mono flex-1"
                            value={u}
                            onChange={(e) => setUrlAt(i, e.target.value)}
                            placeholder="https://…/video.mp4  or  https://drive.google.com/file/d/…"
                          />
                          {videoKind === "merge" && activeUrls.length > 2 && (
                            <button
                              type="button"
                              onClick={() => setSourceUrls((prev) => prev.filter((_, idx) => idx !== i))}
                              className="text-xs text-[var(--text-faint)] hover:text-[var(--color-red)] px-2"
                              aria-label={`Remove video ${i + 1}`}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        {downloadNote(u) && <p className="text-xs text-[var(--color-purple)] pl-0">{downloadNote(u)}</p>}
                      </div>
                    ))}
                    {videoKind === "merge" && activeUrls.length < MAX_SOURCES && (
                      <button
                        type="button"
                        onClick={() => setSourceUrls((prev) => [...prev, ""])}
                        className="text-xs font-medium text-[var(--color-purple)] hover:underline"
                      >
                        + Add another video
                      </button>
                    )}
                  </div>
                </Field>

                {(voiceover || renderMode === "render") && (
                  <>
                    <Field
                      label="Intro style"
                      hint={
                        introStyle === "none"
                          ? "No intro overlay or clip swap."
                          : introStyle === "four_clips"
                            ? "The planner will automatically pick 4 engaging product clips from the video for the 2×2 intro grid."
                            : "Full-screen single intro clip with the same editorial + lime-pill title design."
                      }
                    >
                      <div className="flex gap-2 flex-wrap">
                        <Choice value="four_clips" current={introStyle} onSelect={setIntroStyle}>
                          4-clip grid (random from video)
                        </Choice>
                        <Choice value="single" current={introStyle} onSelect={setIntroStyle}>
                          Single clip intro
                        </Choice>
                        <Choice value="none" current={introStyle} onSelect={setIntroStyle}>
                          No intro
                        </Choice>
                      </div>
                    </Field>

                    {introStyle === "single" && (
                      <div className="space-y-4 pl-4 border-l border-[var(--border)]">
                        <Field label="Single intro source">
                          <div className="flex gap-2 flex-wrap">
                            <Choice value="keep_original" current={singleIntroSource} onSelect={setSingleIntroSource}>
                              Use original intro
                            </Choice>
                            <Choice value="clip_from_video" current={singleIntroSource} onSelect={setSingleIntroSource}>
                              Choose a clip from the video
                            </Choice>
                            <Choice value="replace" current={singleIntroSource} onSelect={setSingleIntroSource}>
                              Add another link to download
                            </Choice>
                          </div>
                        </Field>

                        {singleIntroSource === "clip_from_video" && (
                          <Field
                            label="Clip start time in video (optional)"
                            hint={
                              clipStartSeconds !== null
                                ? `Starts at ${formatSeconds(clipStartSeconds)} in the source video.`
                                : "Format like 0:42, or leave blank for the planner to choose the best clip from the video."
                            }
                          >
                            <input
                              className="input-field text-sm font-mono w-40"
                              value={introClipStart}
                              onChange={(e) => setIntroClipStart(e.target.value)}
                              placeholder="Optional (e.g. 0:42)"
                            />
                            {introClipStart.trim() && clipStartSeconds === null && (
                              <p className="text-xs text-[var(--color-red)]">Not a valid time.</p>
                            )}
                          </Field>
                        )}

                        {singleIntroSource === "replace" && (
                          <>
                            <Field label="New intro video link">
                              <input
                                className="input-field text-sm font-mono"
                                value={introUrl}
                                onChange={(e) => setIntroUrl(e.target.value)}
                                placeholder="https://…/intro.mp4  or  https://drive.google.com/file/d/…"
                              />
                              {downloadNote(introUrl) && <p className="text-xs text-[var(--color-purple)]">{downloadNote(introUrl)}</p>}
                            </Field>
                            <Field
                              label="Start cutting from"
                              hint={
                                startSeconds !== null
                                  ? `Starts at ${formatSeconds(startSeconds)} in the new intro. The planning agent trims as much as the original intro is long.`
                                  : "Format like 0:13 or 1:05."
                              }
                            >
                              <input
                                className="input-field text-sm font-mono w-40"
                                value={introStart}
                                onChange={(e) => setIntroStart(e.target.value)}
                                placeholder="0:00"
                              />
                              {introStart.trim() && startSeconds === null && (
                                <p className="text-xs text-[var(--color-red)]">Not a valid time.</p>
                              )}
                            </Field>
                          </>
                        )}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            <PriorityField priority={priority} onChange={setPriority} />

            <OptionalProducts hasValue={productsRaw.trim() !== ""}>
              <Field
                label="Affiliate products"
                hint={isSeparate ? "Paste the shared Amazon URL or ASIN once for all videos above." : "Optional. Paste Amazon URLs or ASINs, one per line or comma separated."}
              >
                <textarea
                  className="input-field text-sm resize-none font-mono"
                  rows={4}
                  value={productsRaw}
                  onChange={(e) => setProductsRaw(e.target.value)}
                  placeholder="https://www.amazon.com/dp/B0XXXXXXXX"
                />
              </Field>
            </OptionalProducts>

            {!isSeparate && (
              <Field
                label="Notes for the agent"
                hint="Optional. Anything the agent must know or do for this video - one instruction per box. Saved on the video (you can add more on the video page later)."
              >
                <div className="space-y-2">
                  {instructions.map((t, i) => (
                    <div key={i} className="flex gap-2 items-start">
                      <textarea
                        className="input-field text-sm resize-none flex-1"
                        rows={2}
                        value={t}
                        onChange={(e) => setInstructions((prev) => prev.map((x, idx) => (idx === i ? e.target.value : x)))}
                        placeholder={`Instruction ${i + 1}`}
                        maxLength={2000}
                      />
                      {instructions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setInstructions((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-xs text-[var(--text-faint)] hover:text-[var(--color-red)] px-2 pt-2"
                          aria-label={`Remove instruction ${i + 1}`}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setInstructions((prev) => [...prev, ""])}
                    className="text-xs font-medium text-[var(--color-purple)] hover:underline"
                  >
                    + Add another instruction
                  </button>
                </div>
              </Field>
            )}

            {!isSeparate && voiceover && (
              <>
                <Field label="Subtitles" hint="“Decide later” leaves it for the planning agent to ask.">
                  <div className="flex gap-2 flex-wrap">
                    <Choice value="yes" current={subtitles} onSelect={setSubtitles}>
                      Yes
                    </Choice>
                    <Choice value="no" current={subtitles} onSelect={setSubtitles}>
                      No
                    </Choice>
                    <Choice value="later" current={subtitles} onSelect={setSubtitles}>
                      Decide later
                    </Choice>
                  </div>
                </Field>

                <ScriptAndDirectionFields script={changeScript} onScript={setChangeScript} direction={direction} onDirection={setDirection} />
              </>
            )}
          </>
        )}

        {notice && (
          <div className="rounded-xl bg-[var(--color-amber-soft)] border border-[var(--color-amber)]/30 px-4 py-3 text-sm text-[var(--color-amber)] space-y-2">
            <p>{notice.message}</p>
            {notice.lines.length > 0 && (
              <ul className="font-mono text-xs list-disc pl-5">
                {notice.lines.map((l) => (
                  <li key={l} className="break-all">
                    {l}
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="btn-primary text-xs" onClick={() => router.push(notice.href)}>
              Continue
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-[var(--color-red-soft)] border border-[var(--color-red)]/30 px-4 py-3 text-sm text-[var(--color-red)] space-y-1">
            <p>{error}</p>
            {failedLines.length > 0 && (
              <ul className="font-mono text-xs list-disc pl-5">
                {failedLines.map((l) => (
                  <li key={l} className="break-all">
                    {l}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <button type="button" className="btn-primary flex items-center gap-2" disabled={!canSubmit || submitting || !!notice} onClick={submit}>
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {mode === "repurpose" ? (isSeparate ? `Add ${lanes.length} to repurpose queue` : "Add to repurpose queue") : "Add video"}
          </button>
        </div>
      </div>
    </div>
  );
}
