import { useEffect, useMemo, useRef, useState } from "react";
import type { MapViewportHandle } from "../../map/createMap";
import { getAttachments } from "../../utils/storage";
import { createAttachmentPreviewAsset, type MediaOrientation } from "../../utils/mediaPreview";
import type { AttachmentRecord } from "../../types";
import { useWorkbenchStore } from "../../workbench/store";

type DetailCardCandidate = {
  id: string;
  featureId: string;
  lngLat: [number, number];
  title: string;
  desc: string;
  attachmentCount: number;
  accentColor: string;
  offset: {
    x: number;
    y: number;
  };
};

type DetailCardItem = DetailCardCandidate & {
  previewAttachment: AttachmentRecord | null;
  previewUrl: string | null;
  previewType: "image" | "video" | "none";
  mediaOrientation: MediaOrientation;
  mediaAspectRatio: number;
};

function getDetailCardWidthForTier(tier: "compact" | "medium" | "full"): number {
  if (tier === "compact") return 124;
  if (tier === "medium") return 156;
  return 188;
}

function getDetailCardMetrics(
  tier: "compact" | "medium" | "full",
  mediaOrientation: MediaOrientation | "none",
): { cardWidth: number; mediaHeight: number | null } {
  const baseWidth = getDetailCardWidthForTier(tier);
  if (mediaOrientation === "none") {
    return { cardWidth: baseWidth, mediaHeight: null };
  }

  if (mediaOrientation === "portrait") {
    return {
      cardWidth: baseWidth + (tier === "full" ? 34 : tier === "medium" ? 26 : 18),
      mediaHeight: tier === "full" ? 186 : tier === "medium" ? 168 : 148,
    };
  }

  if (mediaOrientation === "square") {
    return {
      cardWidth: baseWidth + (tier === "full" ? 16 : 10),
      mediaHeight: tier === "full" ? 132 : tier === "medium" ? 120 : 108,
    };
  }

  return {
    cardWidth: baseWidth + (tier === "full" ? 12 : 8),
    mediaHeight: tier === "full" ? 112 : tier === "medium" ? 102 : 92,
  };
}

export function DetailCardsOverlay({
  map,
  candidates,
  onOffsetChange,
  onSelectFeature,
}: {
  map: MapViewportHandle | null;
  candidates: DetailCardCandidate[];
  onOffsetChange: (featureId: string, offset: { x: number; y: number }) => void;
  onSelectFeature: (featureId: string) => void | Promise<void>;
}) {
  const selectedFeatureId = useWorkbenchStore((state) =>
    state.selectedFeatureIds.length === 1 ? state.primarySelectedFeatureId : null,
  );
  const [version, setVersion] = useState(0);
  const [items, setItems] = useState<DetailCardItem[]>([]);
  const dragSession = useRef<{
    featureId: string;
    startClientX: number;
    startClientY: number;
    startOffset: { x: number; y: number };
    hasMoved: boolean;
  } | null>(null);
  const [draftOffsets, setDraftOffsets] = useState<Record<string, { x: number; y: number }>>({});

  useEffect(() => {
    if (!map) return;
    return map.onViewportChange(() => setVersion((value) => value + 1));
  }, [map]);

  useEffect(() => {
    let cancelled = false;
    const cleanups: Array<() => void> = [];

    void Promise.all(
      candidates.map(async (candidate) => {
        const attachments = await getAttachments(
          useWorkbenchStore
            .getState()
            .featureCollection.features.find((feature) => feature.properties.id === candidate.featureId)
            ?.properties.attachmentIds ?? [],
        );
        const previewAttachment = attachments[0] ?? null;
        if (!previewAttachment) {
          return {
            ...candidate,
            previewAttachment: null,
            previewUrl: null,
            previewType: "none",
            mediaOrientation: "landscape" as const,
            mediaAspectRatio: 1,
          } satisfies DetailCardItem;
        }

        const asset = await createAttachmentPreviewAsset(previewAttachment);
        cleanups.push(asset.cleanup);
        return {
          ...candidate,
          previewAttachment,
          previewUrl: asset.previewUrl,
          previewType: asset.mediaType,
          mediaOrientation: asset.orientation,
          mediaAspectRatio: asset.aspectRatio,
        } as DetailCardItem;
      }),
    ).then((rows) => {
      if (!cancelled) {
        setItems(rows);
      }
    });

    return () => {
      cancelled = true;
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [candidates]);

  useEffect(() => {
    const handleMove = (event: PointerEvent) => {
      if (!dragSession.current) return;
      const deltaX = event.clientX - dragSession.current.startClientX;
      const deltaY = event.clientY - dragSession.current.startClientY;
      if (Math.hypot(deltaX, deltaY) > 6) {
        dragSession.current.hasMoved = true;
      }
      if (!dragSession.current.hasMoved) return;
      setDraftOffsets((current) => ({
        ...current,
        [dragSession.current!.featureId]: {
          x: dragSession.current!.startOffset.x + deltaX,
          y: dragSession.current!.startOffset.y + deltaY,
        },
      }));
    };

    const handleUp = () => {
      if (!dragSession.current) return;
      if (!dragSession.current.hasMoved) {
        void onSelectFeature(dragSession.current.featureId);
        dragSession.current = null;
        return;
      }
      const offset =
        draftOffsets[dragSession.current.featureId] ?? dragSession.current.startOffset;
      onOffsetChange(dragSession.current.featureId, offset);
      dragSession.current = null;
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [draftOffsets, onOffsetChange, onSelectFeature]);

  const zoomTier = useMemo(() => {
    if (!map) return "full" as const;
    const zoom = map.getZoom();
    if (zoom < 11) return "compact" as const;
    if (zoom < 13.5) return "medium" as const;
    return "full" as const;
  }, [map, version]);

  if (!map) return null;

  return (
    <div className="map-detail-overlay" data-capture-include="true">
      {items.map((item) => {
        if (!map.isInView(item.lngLat)) return null;
        const projected = map.project(item.lngLat);
        const offset = draftOffsets[item.featureId] ?? item.offset;
        const { cardWidth, mediaHeight } = getDetailCardMetrics(
          zoomTier,
          item.previewType === "none" ? "none" : item.mediaOrientation,
        );
        const cardX = projected.x + offset.x;
        const cardY = projected.y + offset.y;
        const anchorTargetX = offset.x >= 0 ? cardX : cardX + cardWidth;
        const anchorTargetY = cardY + 20;
        const dx = anchorTargetX - projected.x;
        const dy = anchorTargetY - projected.y;
        const length = Math.max(10, Math.hypot(dx, dy));
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const selected = item.featureId === selectedFeatureId;

        return (
          <div key={item.id}>
            <div
              className={selected ? "map-detail-card__connector is-selected" : "map-detail-card__connector"}
              style={{
                ["--detail-accent" as string]: item.accentColor,
                left: projected.x,
                top: projected.y,
                width: length,
                transform: `rotate(${angle}deg)`,
              }}
            />
            <article
              className={`map-detail-card map-detail-card--${zoomTier}${selected ? " is-selected" : ""}`}
              style={{
                ["--detail-accent" as string]: item.accentColor,
                ["--detail-card-width" as string]: `${cardWidth}px`,
                left: cardX,
                top: cardY,
              }}
              onPointerDown={(event) => {
                event.preventDefault();
                dragSession.current = {
                  featureId: item.featureId,
                  startClientX: event.clientX,
                  startClientY: event.clientY,
                  startOffset: offset,
                  hasMoved: false,
                };
              }}
            >
              {item.previewUrl && mediaHeight ? (
                <div className="map-detail-card__media" style={{ height: `${mediaHeight}px` }}>
                  <img
                    className="map-detail-card__preview"
                    src={item.previewUrl}
                    alt={item.title}
                  />
                  {item.previewType === "video" ? (
                    <span className="map-detail-card__badge">视频</span>
                  ) : null}
                </div>
              ) : null}
              <strong className="map-detail-card__title">{item.title}</strong>
              {item.desc ? <p className="map-detail-card__desc">{item.desc}</p> : null}
            </article>
          </div>
        );
      })}
    </div>
  );
}
