import { useEffect, useMemo } from "react";
import { Dialog, DialogContent } from "../ui/dialog";
import type { AttachmentRecord } from "../../types";

export function AttachmentPreviewDialog({
  attachment,
  open,
  onOpenChange,
}: {
  attachment: AttachmentRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const url = useMemo(() => {
    if (!attachment) return null;
    return URL.createObjectURL(attachment.blob);
  }, [attachment]);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {attachment ? (
        <DialogContent className="w-[min(96vw,1240px)] overflow-visible border-transparent bg-transparent p-0 shadow-none">
          {attachment.mimeType.startsWith("video/") ? (
            <video
              className="max-h-[90vh] w-full rounded-[28px] bg-slate-950/92 object-contain"
              controls
              playsInline
              src={url ?? undefined}
            />
          ) : (
            <img
              className="max-h-[90vh] w-full rounded-[28px] bg-slate-950/92 object-contain"
              src={url ?? undefined}
              alt={attachment.name}
            />
          )}
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
