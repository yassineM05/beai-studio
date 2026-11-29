"use client";

import * as React from "react";

/**
 * Thin wrappers over the browser's MediaDevices APIs. They only capture media
 * locally — nothing is analysed or uploaded here. When a device is missing or
 * permission is denied, callers offer an explicit demo fallback instead.
 */

export type MediaStatus = "idle" | "requesting" | "live" | "denied" | "unsupported";

function supported() {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

export function useCamera() {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const [status, setStatus] = React.useState<MediaStatus>("idle");

  const stop = React.useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStatus((s) => (s === "live" ? "idle" : s));
  }, []);

  const start = React.useCallback(async () => {
    if (!supported()) {
      setStatus("unsupported");
      return;
    }
    setStatus("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } }, audio: false });
      streamRef.current = stream;
      setStatus("live");
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setStatus("denied");
    }
  }, []);

  /** Grabs the current frame as a JPEG blob (mirrored like the preview). */
  const snapshot = React.useCallback(async (): Promise<Blob | null> => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return null;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(v, 0, 0);
    return new Promise((r) => c.toBlob((b) => r(b), "image/jpeg", 0.9));
  }, []);

  React.useEffect(() => () => streamRef.current?.getTracks().forEach((t) => t.stop()), []);

  return { videoRef, status, start, stop, snapshot };
}

export type RecorderStatus = "idle" | "requesting" | "recording" | "done" | "denied" | "unsupported";

export function useMicRecorder({ bars = 48 }: { bars?: number } = {}) {
  const [status, setStatus] = React.useState<RecorderStatus>("idle");
  const [levels, setLevels] = React.useState<number[]>(() => Array(bars).fill(0.04));
  const [seconds, setSeconds] = React.useState(0);
  const [blob, setBlob] = React.useState<Blob | null>(null);
  const [simulated, setSimulated] = React.useState(false);

  const recRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const ctxRef = React.useRef<AudioContext | null>(null);
  const rafRef = React.useRef<number>(0);
  const tickRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const startedRef = React.useRef(0);

  const cleanup = React.useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
  }, []);

  React.useEffect(() => cleanup, [cleanup]);

  const startTimer = () => {
    startedRef.current = Date.now();
    setSeconds(0);
    tickRef.current = setInterval(() => setSeconds((Date.now() - startedRef.current) / 1000), 100);
  };

  const start = React.useCallback(async () => {
    setBlob(null);
    setSimulated(false);
    if (!supported() || typeof MediaRecorder === "undefined") {
      setStatus("unsupported");
      return;
    }
    setStatus("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i] - 128) / 128);
        setLevels((prev) => [...prev.slice(1), Math.min(1, 0.04 + peak * 1.8)]);
        rafRef.current = requestAnimationFrame(loop);
      };
      loop();

      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        setBlob(new Blob(chunks, { type: rec.mimeType || "audio/webm" }));
        setStatus("done");
        cleanup();
      };
      recRef.current = rec;
      rec.start();
      startTimer();
      setStatus("recording");
    } catch {
      cleanup();
      setStatus("denied");
    }
  }, [cleanup]);

  /** Demo fallback when no microphone is available — produces an empty, clearly-labelled sample. */
  const simulate = React.useCallback(() => {
    setBlob(null);
    setSimulated(true);
    setStatus("recording");
    startTimer();
    let t = 0;
    const loop = () => {
      t += 1;
      setLevels((prev) => [...prev.slice(1), 0.12 + Math.abs(Math.sin(t / 5)) * 0.5 * Math.random() + 0.1 * Math.random()]);
      rafRef.current = requestAnimationFrame(loop);
    };
    loop();
  }, []);

  const stop = React.useCallback(() => {
    if (simulated) {
      cancelAnimationFrame(rafRef.current);
      if (tickRef.current) clearInterval(tickRef.current);
      setBlob(new Blob([], { type: "audio/webm" }));
      setStatus("done");
      return;
    }
    if (recRef.current?.state === "recording") recRef.current.stop();
  }, [simulated]);

  const reset = React.useCallback(() => {
    if (recRef.current?.state === "recording") recRef.current.stop();
    cleanup();
    setBlob(null);
    setSeconds(0);
    setSimulated(false);
    setLevels(Array(bars).fill(0.04));
    setStatus("idle");
  }, [bars, cleanup]);

  return { status, levels, seconds, blob, simulated, start, stop, simulate, reset };
}
