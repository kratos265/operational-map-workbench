import type { AttachmentRecord } from "../types";

export type MediaOrientation = "landscape" | "portrait" | "square";

export type AttachmentPreviewAsset = {
  mediaType: "image" | "video";
  mediaUrl: string;
  previewUrl: string;
  aspectRatio: number;
  orientation: MediaOrientation;
  cleanup: () => void;
};

function resolveOrientation(width: number, height: number): MediaOrientation {
  const safeHeight = Math.max(height, 1);
  const ratio = width / safeHeight;
  if (ratio > 1.08) return "landscape";
  if (ratio < 0.92) return "portrait";
  return "square";
}

function loadImageMetadata(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      resolve({
        width: Math.max(image.naturalWidth, 1),
        height: Math.max(image.naturalHeight, 1),
      });
    };
    image.onerror = () => reject(new Error("无法读取图片尺寸"));
    image.src = url;
  });
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
        return;
      }
      reject(new Error("无法读取媒体预览"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("无法读取媒体预览"));
    reader.readAsDataURL(blob);
  });
}

function loadVideoPoster(url: string): Promise<{ width: number; height: number; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    let settled = false;

    const cleanup = () => {
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
    };

    const finish = (value: { width: number; height: number; previewUrl: string }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("无法生成视频预览"));
    };

    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";

    video.addEventListener(
      "loadeddata",
      () => {
        const width = Math.max(video.videoWidth, 1);
        const height = Math.max(video.videoHeight, 1);
        const scale = Math.min(1, 512 / Math.max(width, height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const context = canvas.getContext("2d");

        if (!context) {
          fail();
          return;
        }

        try {
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          finish({
            width,
            height,
            previewUrl: canvas.toDataURL("image/png"),
          });
        } catch {
          fail();
        }
      },
      { once: true },
    );

    video.addEventListener("error", fail, { once: true });
    video.src = url;
    video.load();
  });
}

export async function createAttachmentPreviewAsset(
  attachment: AttachmentRecord,
): Promise<AttachmentPreviewAsset> {
  if (attachment.mimeType.startsWith("video/")) {
    const mediaUrl = URL.createObjectURL(attachment.blob);
    const { width, height, previewUrl } = await loadVideoPoster(mediaUrl);
    return {
      mediaType: "video",
      mediaUrl,
      previewUrl,
      aspectRatio: width / Math.max(height, 1),
      orientation: resolveOrientation(width, height),
      cleanup: () => {
        URL.revokeObjectURL(mediaUrl);
      },
    };
  }

  const previewUrl = await readBlobAsDataUrl(attachment.blob);
  const { width, height } = await loadImageMetadata(previewUrl);
  return {
    mediaType: "image",
    mediaUrl: previewUrl,
    previewUrl,
    aspectRatio: width / Math.max(height, 1),
    orientation: resolveOrientation(width, height),
    cleanup: () => {},
  };
}
