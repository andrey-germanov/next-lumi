"use client";

// Media upload for /admin/content: image or video straight from the browser to
// Firebase Storage (resumable session from /api/content/admin/upload), with a
// progress bar. For a video it also grabs a poster frame and reads the size
// and duration, so the app can show the poster at the right ratio before the
// video loads.
import { useRef, useState } from "react";
import { api } from "./shared";

export interface UploadedMedia {
  type: "image" | "video";
  url: string;
  posterUrl?: string;
  width?: number;
  height?: number;
  durationSec?: number;
  focusY?: number;
}

const FOCUS: { label: string; value: number | undefined }[] = [
  { label: "Auto", value: undefined },
  { label: "Top", value: 0 },
  { label: "Upper", value: 0.3 },
  { label: "Middle", value: 0.5 },
  { label: "Bottom", value: 1 },
];

function putWithProgress(url: string, file: Blob, contentType: string, onProgress: (p: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`upload ${xhr.status}`)));
    xhr.onerror = () => reject(new Error("upload_network_error"));
    xhr.send(file);
  });
}

async function upload(key: string, itemId: string, file: Blob, name: string, onProgress: (p: number) => void): Promise<string> {
  const { uploadUrl, publicUrl } = await api<{ uploadUrl: string; publicUrl: string }>(key, "/api/content/admin/upload", {
    method: "POST",
    body: { itemId: itemId || undefined, fileName: name, contentType: file.type, size: file.size },
  });
  await putWithProgress(uploadUrl, file, file.type, onProgress);
  return publicUrl;
}

function imageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error("bad_image"));
    img.src = URL.createObjectURL(file);
  });
}

/** First meaningful frame (0.5 s in) as a JPEG, plus size and duration. */
function videoPoster(file: File): Promise<{ poster: Blob; width: number; height: number; durationSec: number }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = URL.createObjectURL(file);
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(0.5, (video.duration || 1) / 2);
    };
    video.onseeked = () => {
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1280 / Math.max(video.videoWidth, 1));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(video.src);
          if (!blob) return reject(new Error("poster_failed"));
          resolve({ poster: blob, width: video.videoWidth, height: video.videoHeight, durationSec: Math.round(video.duration * 10) / 10 });
        },
        "image/jpeg",
        0.82,
      );
    };
    video.onerror = () => reject(new Error("bad_video (use MP4 / H.264)"));
  });
}

/** Same rule as the app: admin value, else upper third for tall media, else middle. */
export function autoFocus(m?: UploadedMedia): number {
  if (!m) return 0.5;
  if (m.focusY !== undefined) return m.focusY;
  return m.width && m.height && m.height / m.width > 1.2 ? 0.3 : 0.5;
}

export function MediaUploader({
  adminKey,
  itemId,
  value,
  onChange,
  crop = true,
  accept = "image/*,video/mp4,video/quicktime",
  label,
}: {
  adminKey: string;
  itemId: string;
  value?: UploadedMedia;
  onChange: (media: UploadedMedia | undefined) => void;
  /** Show the "Crop in cards" control. Off where the picture is never cropped in a card. */
  crop?: boolean;
  accept?: string;
  label: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  // Local preview while the file uploads: the poster frame or the picture itself.
  const [local, setLocal] = useState<string | null>(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    if (!adminKey) return setError("Enter the admin key first.");
    try {
      setProgress(0);
      if (file.type.startsWith("video/")) {
        setStage("Reading the video…");
        const meta = await videoPoster(file);
        setLocal(URL.createObjectURL(meta.poster));
        setStage("Uploading the poster…");
        const posterUrl = await upload(adminKey, itemId, meta.poster, "poster.jpg", () => {});
        setStage("Uploading the video…");
        const url = await upload(adminKey, itemId, file, file.name, setProgress);
        onChange({ type: "video", url, posterUrl, width: meta.width, height: meta.height, durationSec: meta.durationSec });
      } else {
        const size = await imageSize(file);
        setLocal(URL.createObjectURL(file));
        setStage("Uploading…");
        const url = await upload(adminKey, itemId, file, file.name, setProgress);
        onChange({ type: "image", url, ...size });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
      setStage("");
      setLocal((u) => {
        if (u) URL.revokeObjectURL(u);
        return null;
      });
      if (input.current) input.current.value = "";
    }
  };

  const busy = progress !== null;
  const preview = local ?? (value?.type === "video" ? value.posterUrl : value?.url);
  // The browser reports 100% when the bytes are sent; storage still has to answer.
  const finishing = busy && (progress ?? 0) >= 0.999;

  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-semibold">{label}</span>
      <div
        className={`relative flex min-h-[132px] items-center gap-4 rounded-2xl border border-dashed p-3 transition ${busy ? "border-[#141414]" : "border-[#D4D4D8] hover:border-[#141414]/50"}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (!busy) pick(e.dataTransfer.files[0]);
        }}
      >
        <div className="relative h-[108px] w-[144px] shrink-0 overflow-hidden rounded-xl bg-[#F2F2F3]">
          {preview ? <img src={preview} alt="" className="h-full w-full object-cover" style={{ objectPosition: `50% ${Math.round(autoFocus(value) * 100)}%` }} /> : (
            <span className="flex h-full items-center justify-center text-[12px] text-[#8A8A90]">No file</span>
          )}
          {value?.type === "video" && (
            <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-white">
              ▶ {value.durationSec ? `${Math.round(value.durationSec)}s` : "video"}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {busy ? (
            <>
              <span className="text-[13px] font-medium">{finishing ? "Finishing…" : stage}</span>
              <span className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECECEE]">
                <span className="block h-full rounded-full bg-[#141414] transition-[width]" style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
              </span>
              <span className="font-mono text-[11px] text-[#6E6E73]">{Math.round((progress ?? 0) * 100)}%</span>
            </>
          ) : (
            <>
              <span className="text-[12px] leading-snug text-[#6E6E73]">
                {value ? [value.type, value.width && value.height ? `${value.width}×${value.height}` : null].filter(Boolean).join(" · ") : "Drop a file here. JPG, PNG, WebP up to 15 MB; MP4 up to 300 MB."}
              </span>
              {value && crop && (
                <span className="flex flex-wrap items-center gap-1">
                  <span className="mr-1 text-[12px] text-[#6E6E73]">Crop in cards</span>
                  {FOCUS.map((f) => (
                    <button
                      key={f.label}
                      type="button"
                      onClick={() => onChange({ ...value, focusY: f.value })}
                      className={`min-h-7 rounded-full px-2.5 text-[12px] font-medium ${value.focusY === f.value ? "bg-[#141414] text-white" : "bg-[#F2F2F3] text-[#141414]"}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </span>
              )}
              <span className="flex flex-wrap gap-2">
                <button type="button" onClick={() => input.current?.click()} className="min-h-9 rounded-full bg-[#141414] px-4 text-[13px] font-semibold text-white">
                  {value ? "Replace" : "Choose file"}
                </button>
                {value && (
                  <button type="button" onClick={() => onChange(undefined)} className="min-h-9 rounded-full border border-[var(--color-border)] px-4 text-[13px] font-semibold">
                    Remove
                  </button>
                )}
              </span>
            </>
          )}
          {error && <span className="text-[12px] font-medium text-[var(--color-danger)]">{error}</span>}
        </div>
        <input ref={input} type="file" accept={accept} className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </div>
    </div>
  );
}
