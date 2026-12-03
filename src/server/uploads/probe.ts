import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { env } from "../env.ts";

const run = promisify(execFile);

export type MediaProbe = {
  formatName: string;
  durationMs: number | null;
  width: number | null;
  height: number | null;
  hasAudio: boolean;
  hasVideo: boolean;
};

type FfprobeStream = {
  codec_type?: string;
  width?: number;
  height?: number;
  duration?: string;
  disposition?: { attached_pic?: number };
};

type FfprobeOutput = {
  format?: { format_name?: string; duration?: string };
  streams?: FfprobeStream[];
};

function seconds(value: string | undefined): number | null {
  if (!value || value === "N/A") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function ffprobe(args: string[]): Promise<string> {
  const { stdout } = await run(env().FFPROBE_PATH, ["-v", "error", ...args], {
    timeout: 30_000,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout;
}

/**
 * Browser recordings (MediaRecorder WebM) often carry no duration in their
 * header. Fall back to the timestamp of the last packet.
 */
async function durationFromPackets(file: string, stream: "a:0" | "v:0"): Promise<number | null> {
  const out = await ffprobe([
    "-select_streams",
    stream,
    "-show_entries",
    "packet=pts_time,duration_time",
    "-of",
    "csv=p=0",
    file,
  ]);
  let last = 0;
  for (const line of out.split(/\r?\n/)) {
    const [pts, dur] = line.split(",");
    const end = Number(pts) + (Number(dur) || 0);
    if (Number.isFinite(end) && end > last) last = end;
  }
  return last > 0 ? last : null;
}

/** Reads container, duration and dimensions with ffprobe. Throws if the file is not media. */
export async function probeMedia(file: string): Promise<MediaProbe> {
  const raw = await ffprobe(["-print_format", "json", "-show_format", "-show_streams", file]);
  const data = JSON.parse(raw) as FfprobeOutput;
  const streams = data.streams ?? [];
  // Cover art inside an MP3/M4A shows up as a video stream; it isn't one.
  const video = streams.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const audio = streams.find((s) => s.codec_type === "audio");

  let duration =
    seconds(data.format?.duration) ?? seconds(audio?.duration) ?? seconds(video?.duration);
  if (duration === null && (audio || video)) {
    duration = await durationFromPackets(file, audio ? "a:0" : "v:0");
  }

  return {
    formatName: data.format?.format_name ?? "",
    durationMs: duration === null ? null : Math.round(duration * 1000),
    width: video?.width ?? null,
    height: video?.height ?? null,
    hasAudio: Boolean(audio),
    hasVideo: Boolean(video),
  };
}
