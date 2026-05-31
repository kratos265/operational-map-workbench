import {
  useCallback,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type {
  FeatureCategory,
  ThematicLegendLayout,
  ThematicTitleLayout,
} from "../../types";
import { isLegendItemVisibleForWorkbench } from "../../workbench/legendVisibility";
import { type OverlayEditorTarget, useWorkbenchStore } from "../../workbench/store";
import { resolveLegendItemLabelStyle } from "../../workbench/thematic";
import { LegendItemPreview } from "./LegendItemPreview";

type EditableTarget = Exclude<OverlayEditorTarget, "none">;
type DragMode = "move" | "resize";

type DragSession = {
  target: EditableTarget;
  mode: DragMode;
  bounds: DOMRect;
  startX: number;
  startY: number;
  titleLayout: ThematicTitleLayout;
  legendLayout: ThematicLegendLayout;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function buildTitleStyle(layout: ThematicTitleLayout) {
  return {
    left: `${layout.x}%`,
    top: `${layout.y}%`,
    width: `${layout.width}%`,
  };
}

function buildLegendStyle(layout: ThematicLegendLayout) {
  return {
    left: `${layout.x}%`,
    top: `${layout.y}%`,
    width: `${layout.width}%`,
    minHeight: `${layout.height}%`,
  };
}

function buildTextHalo(color: string): string {
  return [
    `0 1px 0 ${color}`,
    `0 -1px 0 ${color}`,
    `1px 0 0 ${color}`,
    `-1px 0 0 ${color}`,
    `0 0 8px ${color}`,
    `0 0 18px ${color}`,
  ].join(", ");
}

function buildResizeHandleClass(active: boolean): string {
  return [
    "absolute",
    "-bottom-3",
    "-right-3",
    "h-6",
    "w-6",
    "rounded-full",
    "border",
    "bg-slate-950/92",
    "shadow-[0_12px_24px_rgba(0,0,0,0.26)]",
    "cursor-se-resize",
    active ? "border-cyan-200/60 text-cyan-50" : "border-white/12 text-slate-300",
  ].join(" ");
}

export function ThematicMapOverlay() {
  const workbenchMode = useWorkbenchStore((state) => state.workbenchMode);
  const thematicSettings = useWorkbenchStore((state) => state.thematicSettings);
  const legendItems = useWorkbenchStore((state) => state.legendItems);
  const featureCollection = useWorkbenchStore((state) => state.featureCollection);
  const filters = useWorkbenchStore((state) => state.filters);
  const visibleLayerIds = useWorkbenchStore((state) => state.visibleLayerIds);
  const overlayEditorTarget = useWorkbenchStore((state) => state.overlayEditorTarget);
  const setOverlayEditorTarget = useWorkbenchStore((state) => state.setOverlayEditorTarget);
  const updateThematicSettings = useWorkbenchStore((state) => state.updateThematicSettings);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dragSessionRef = useRef<DragSession | null>(null);

  const handlePointerMove = useCallback(
    (event: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;

      const dx = ((event.clientX - session.startX) / Math.max(session.bounds.width, 1)) * 100;
      const dy = ((event.clientY - session.startY) / Math.max(session.bounds.height, 1)) * 100;

      if (session.target === "title") {
        if (session.mode === "move") {
          updateThematicSettings({
            titleLayout: {
              ...session.titleLayout,
              x: clamp(session.titleLayout.x + dx, 0, 100 - session.titleLayout.width),
              y: clamp(session.titleLayout.y + dy, 0, 94),
            },
          });
          return;
        }

        updateThematicSettings({
          titleLayout: {
            ...session.titleLayout,
            width: clamp(session.titleLayout.width + dx, 16, 96 - session.titleLayout.x),
          },
        });
        return;
      }

      if (session.mode === "move") {
        updateThematicSettings({
          legendLayout: {
            ...session.legendLayout,
            x: clamp(
              session.legendLayout.x + dx,
              0,
              100 - session.legendLayout.width,
            ),
            y: clamp(
              session.legendLayout.y + dy,
              0,
              100 - session.legendLayout.height,
            ),
          },
        });
        return;
      }

      updateThematicSettings({
        legendLayout: {
          ...session.legendLayout,
          width: clamp(session.legendLayout.width + dx, 12, 96 - session.legendLayout.x),
          height: clamp(session.legendLayout.height + dy, 6, 94 - session.legendLayout.y),
        },
      });
    },
    [updateThematicSettings],
  );

  const stopDragging = useCallback(() => {
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", stopDragging);
    window.removeEventListener("pointercancel", stopDragging);
    dragSessionRef.current = null;
  }, [handlePointerMove]);

  useEffect(() => {
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopDragging);
      window.removeEventListener("pointercancel", stopDragging);
    };
  }, [handlePointerMove, stopDragging]);

  const startDrag = useCallback(
    (target: EditableTarget, mode: DragMode) =>
      (event: ReactPointerEvent<HTMLElement>) => {
        const bounds = overlayRef.current?.getBoundingClientRect();
        if (!bounds) return;

        event.preventDefault();
        event.stopPropagation();
        setOverlayEditorTarget(target);
        dragSessionRef.current = {
          target,
          mode,
          bounds,
          startX: event.clientX,
          startY: event.clientY,
          titleLayout: { ...thematicSettings.titleLayout },
          legendLayout: { ...thematicSettings.legendLayout },
        };
        event.currentTarget.setPointerCapture?.(event.pointerId);
        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", stopDragging);
        window.addEventListener("pointercancel", stopDragging);
      },
    [handlePointerMove, setOverlayEditorTarget, stopDragging, thematicSettings.legendLayout, thematicSettings.titleLayout],
  );

  if (workbenchMode !== "thematic") return null;

  const titleEditing = overlayEditorTarget === "title";
  const legendEditing = overlayEditorTarget === "legend";
  const titleVisible =
    Boolean(thematicSettings.title.trim()) ||
    Boolean(thematicSettings.subtitle.trim()) ||
    titleEditing;
  const legendVisible = thematicSettings.showLegend || legendEditing;
  const visibleLegendItems = legendItems.filter((item) =>
    isLegendItemVisibleForWorkbench(
      item,
      featureCollection,
      visibleLayerIds,
      filters as Partial<Record<FeatureCategory, boolean>>,
    ),
  );

  return (
    <div
      ref={overlayRef}
      className="pointer-events-none absolute inset-0 z-[18]"
      data-capture-include="true"
    >
      {titleVisible ? (
        <section
          className="pointer-events-auto absolute"
          style={buildTitleStyle(thematicSettings.titleLayout)}
        >
          <div
            className="relative cursor-grab active:cursor-grabbing"
            onPointerDown={startDrag("title", "move")}
            onClick={(event) => {
              event.stopPropagation();
              setOverlayEditorTarget("title");
            }}
          >
            {titleEditing ? (
              <div
                className="absolute inset-[-10px] rounded-[18px] border border-cyan-200/48 shadow-[0_0_0_1px_rgba(125,211,252,0.22),0_0_42px_rgba(56,189,248,0.18)]"
                data-capture-hidden="true"
              />
            ) : null}

            <div
              className="relative px-1"
              style={{
                textAlign: thematicSettings.titleLayout.align,
              }}
            >
              {thematicSettings.title ? (
                <h2
                  className="leading-tight text-slate-50"
                  style={{
                    fontSize: `${thematicSettings.titleTypography.titleSize}px`,
                    fontWeight: thematicSettings.titleTypography.titleWeight,
                    letterSpacing: "0.06em",
                    color: thematicSettings.titleColor,
                    textShadow: buildTextHalo(thematicSettings.titleHaloColor),
                  }}
                >
                  {thematicSettings.title}
                </h2>
              ) : null}

              {thematicSettings.subtitle ? (
                <p
                  className="mt-2 max-w-full leading-6 text-slate-100/90"
                  style={{
                    fontSize: `${thematicSettings.titleTypography.subtitleSize}px`,
                    fontWeight: thematicSettings.titleTypography.subtitleWeight,
                    color: thematicSettings.subtitleColor,
                    textShadow: buildTextHalo(thematicSettings.subtitleHaloColor),
                  }}
                >
                  {thematicSettings.subtitle}
                </p>
              ) : null}
            </div>

            {titleEditing ? (
              <button
                type="button"
                className={buildResizeHandleClass(true)}
                data-capture-hidden="true"
                onPointerDown={startDrag("title", "resize")}
                onClick={(event) => event.stopPropagation()}
                aria-label="调整标题区宽度"
              >
                ·
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {legendVisible ? (
        <aside
          className="pointer-events-auto absolute"
          style={buildLegendStyle(thematicSettings.legendLayout)}
        >
          <div
            className="relative cursor-grab active:cursor-grabbing"
            onPointerDown={startDrag("legend", "move")}
            onClick={(event) => {
              event.stopPropagation();
              setOverlayEditorTarget("legend");
            }}
          >
            {legendEditing ? (
              <div
                className="absolute inset-[-10px] rounded-[22px] border border-cyan-200/44 shadow-[0_0_0_1px_rgba(125,211,252,0.22),0_0_42px_rgba(56,189,248,0.18)]"
                data-capture-hidden="true"
              />
            ) : null}

            <div
              className="overflow-visible px-1 py-1"
            >
              {visibleLegendItems.length > 0 ? (
                <div
                  className="flex flex-col"
                  style={{
                    gap: `${thematicSettings.legendItemGap}px`,
                  }}
                >
                  {visibleLegendItems.map((item) => (
                    <div
                      key={item.id}
                      className="grid grid-cols-[56px_minmax(0,1fr)] items-center"
                      style={{
                        columnGap: `${Math.max(10, thematicSettings.legendItemGap)}px`,
                      }}
                    >
                      <div className="flex justify-center">
                        <LegendItemPreview item={item} />
                      </div>
                      <div
                        className="leading-[1.45] whitespace-normal break-words"
                        style={{
                          ...resolveLegendItemLabelStyle(item, thematicSettings),
                          fontSize: `${thematicSettings.legendTextSize}px`,
                        }}
                      >
                        {item.label}
                      </div>
                    </div>
                  ))}
                </div>
              ) : legendEditing ? (
                <div className="h-16 w-44" data-capture-hidden="true" />
              ) : null}
            </div>

            {legendEditing ? (
              <button
                type="button"
                className={buildResizeHandleClass(true)}
                data-capture-hidden="true"
                onPointerDown={startDrag("legend", "resize")}
                onClick={(event) => event.stopPropagation()}
                aria-label="调整说明区宽度和高度"
              >
                ·
              </button>
            ) : null}
          </div>
        </aside>
      ) : null}
    </div>
  );
}
