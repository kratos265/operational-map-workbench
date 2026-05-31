import { useEffect, useState } from "react";
import { Camera, Expand, Minus, Plus, Shrink } from "lucide-react";
import type { MapViewportHandle } from "../../map/createMap";
import { Button } from "../ui/button";

const ZOOM_MIN = 3;
const ZOOM_MAX = 20;
const ZOOM_STEP = 0.05;

function clampZoom(value: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));
}

function formatZoom(value: number): string {
  return clampZoom(value).toFixed(2);
}

export function MapViewportControls({
  map,
  isFullscreen,
  isCapturing,
  onToggleFullscreen,
  onCapture,
}: {
  map: MapViewportHandle | null;
  isFullscreen: boolean;
  isCapturing: boolean;
  onToggleFullscreen: () => Promise<void>;
  onCapture: () => Promise<void>;
}) {
  const [zoom, setZoom] = useState(() => map?.getZoom() ?? 0);
  const [zoomInput, setZoomInput] = useState(() => formatZoom(map?.getZoom() ?? ZOOM_MIN));
  const [isEditingZoom, setIsEditingZoom] = useState(false);

  useEffect(() => {
    if (!map) return undefined;
    const syncZoom = () => {
      const nextZoom = Number(map.getZoom().toFixed(2));
      setZoom(nextZoom);
      if (!isEditingZoom) {
        setZoomInput(formatZoom(nextZoom));
      }
    };
    syncZoom();
    return map.onViewportChange(syncZoom);
  }, [isEditingZoom, map]);

  const handleZoomChange = (value: number) => {
    const nextZoom = clampZoom(value);
    setZoom(nextZoom);
    setZoomInput(formatZoom(nextZoom));
    map?.setZoom(nextZoom);
  };

  const applyZoomInput = () => {
    const trimmedZoom = zoomInput.trim();
    const nextZoom = Number(trimmedZoom);
    if (
      trimmedZoom === "" ||
      !Number.isFinite(nextZoom) ||
      nextZoom < ZOOM_MIN ||
      nextZoom > ZOOM_MAX
    ) {
      setZoomInput(formatZoom(zoom));
      return;
    }
    handleZoomChange(nextZoom);
  };

  return (
    <div className="map-viewport-controls" data-capture-hidden="true">
      <div className="map-viewport-controls__group">
        <label className="map-viewport-controls__zoom">
          <span className="map-viewport-controls__zoom-header">
            <span>缩放</span>
            <input
              aria-label="手动输入缩放级别"
              className="map-viewport-controls__zoom-input"
              disabled={!map}
              inputMode="decimal"
              max={ZOOM_MAX}
              min={ZOOM_MIN}
              step={ZOOM_STEP}
              type="number"
              value={zoomInput}
              onBlur={() => {
                setIsEditingZoom(false);
                applyZoomInput();
              }}
              onChange={(event) => setZoomInput(event.target.value)}
              onFocus={(event) => {
                setIsEditingZoom(true);
                event.currentTarget.select();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.currentTarget.blur();
                }
                if (event.key === "Escape") {
                  setZoomInput(formatZoom(zoom));
                  event.currentTarget.blur();
                }
              }}
            />
          </span>
          <input
            aria-label="精细缩放"
            className="map-viewport-controls__zoom-range"
            disabled={!map}
            max={ZOOM_MAX}
            min={ZOOM_MIN}
            step={ZOOM_STEP}
            type="range"
            value={clampZoom(zoom)}
            onChange={(event) => handleZoomChange(Number(event.target.value))}
          />
        </label>
        <Button
          size="icon"
          className="map-viewport-controls__button"
          aria-label="放大"
          onClick={() => map?.zoomIn()}
        >
          <Plus className="h-4 w-4" />
        </Button>
        <Button
          size="icon"
          className="map-viewport-controls__button"
          aria-label="缩小"
          onClick={() => map?.zoomOut()}
        >
          <Minus className="h-4 w-4" />
        </Button>
        <Button
          size="icon"
          className="map-viewport-controls__button"
          aria-label={isFullscreen ? "退出全屏" : "进入全屏"}
          onClick={() => void onToggleFullscreen()}
        >
          {isFullscreen ? <Shrink className="h-4 w-4" /> : <Expand className="h-4 w-4" />}
        </Button>
        <Button
          size="icon"
          className="map-viewport-controls__button"
          aria-label="截图下载"
          disabled={isCapturing}
          onClick={() => void onCapture()}
        >
          <Camera className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
