import type {
  AreaLabelCollection,
  DisplayLayerCollection,
  DisplayPointCollection,
  MeasurementLabelCollection,
} from "../types";
import {
  MAP_LABEL_TEXT_HALO_COLOR,
  MAP_LABEL_TEXT_HALO_WIDTH,
  MAP_NUMBER_LABEL_TEXT_HALO_WIDTH,
} from "../config/numberLabelStyle";
import { getCategorySpriteDefinitions } from "./featureStyles";

type LngLat = [number, number];

export interface TencentCommittedRenderer {
  setDisplayData: (collection: DisplayLayerCollection) => void;
  setPointData: (collection: DisplayPointCollection) => void;
  setMeasurementData: (collection: MeasurementLabelCollection) => void;
  setAreaLabelData: (collection: AreaLabelCollection) => void;
  setFeatureClickEnabled: (enabled: boolean) => void;
  captureCanvas: () => HTMLCanvasElement | null;
  destroy: () => void;
}

const EMPTY_DISPLAY_COLLECTION: DisplayLayerCollection = {
  type: "FeatureCollection",
  features: [],
};

const EMPTY_POINT_COLLECTION: DisplayPointCollection = {
  type: "FeatureCollection",
  features: [],
};

const EMPTY_MEASUREMENT_COLLECTION: MeasurementLabelCollection = {
  type: "FeatureCollection",
  features: [],
};

const EMPTY_AREA_LABEL_COLLECTION: AreaLabelCollection = {
  type: "FeatureCollection",
  features: [],
};

const ICON_SVG_BY_ID = new Map(
  getCategorySpriteDefinitions(48).map((item) => [item.id, item.svg]),
);

const WHITE_ARTIFACT_SAMPLE_SIZE = 256;
const WHITE_ARTIFACT_CELL_SIZE = 5;
const JURISDICTION_COASTLINE_FEATURE_ID = "feature_jurisdiction_coastline_line";

function isBlankWhitePixel(data: Uint8ClampedArray, index: number): boolean {
  const red = data[index];
  const green = data[index + 1];
  const blue = data[index + 2];
  const alpha = data[index + 3];
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  return alpha > 210 && red > 225 && green > 225 && blue > 220 && spread < 26;
}

export function canvasHasBlankWhitePatch(canvas: HTMLCanvasElement): boolean {
  if (canvas.width <= 0 || canvas.height <= 0) return false;
  const probe = document.createElement("canvas");
  const scale = Math.min(
    1,
    WHITE_ARTIFACT_SAMPLE_SIZE / Math.max(canvas.width, canvas.height),
  );
  probe.width = Math.max(16, Math.round(canvas.width * scale));
  probe.height = Math.max(16, Math.round(canvas.height * scale));
  const context = probe.getContext("2d", { willReadFrequently: true });
  if (!context) return false;

  try {
    context.drawImage(canvas, 0, 0, probe.width, probe.height);
    const image = context.getImageData(0, 0, probe.width, probe.height);
    const data = image.data;
    let blankWhitePixels = 0;
    let opaquePixels = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] > 16) opaquePixels += 1;
      if (isBlankWhitePixel(data, index)) blankWhitePixels += 1;
    }
    const totalPixels = probe.width * probe.height;
    if (opaquePixels === 0) return true;
    if (blankWhitePixels / totalPixels > 0.92) return true;

    const cellsWide = Math.floor(probe.width / WHITE_ARTIFACT_CELL_SIZE);
    const cellsHigh = Math.floor(probe.height / WHITE_ARTIFACT_CELL_SIZE);
    const suspiciousCells = Array.from({ length: cellsHigh }, () => Array<boolean>(cellsWide).fill(false));
    let suspiciousCellCount = 0;
    for (let y = 0; y <= probe.height - WHITE_ARTIFACT_CELL_SIZE; y += WHITE_ARTIFACT_CELL_SIZE) {
      for (let x = 0; x <= probe.width - WHITE_ARTIFACT_CELL_SIZE; x += WHITE_ARTIFACT_CELL_SIZE) {
        let cellBlankWhite = 0;
        let cellOpaque = 0;
        for (let yy = 0; yy < WHITE_ARTIFACT_CELL_SIZE; yy += 1) {
          for (let xx = 0; xx < WHITE_ARTIFACT_CELL_SIZE; xx += 1) {
            const pixelIndex = ((y + yy) * probe.width + x + xx) * 4;
            if (data[pixelIndex + 3] > 16) cellOpaque += 1;
            if (isBlankWhitePixel(data, pixelIndex)) cellBlankWhite += 1;
          }
        }
        const cellPixels = WHITE_ARTIFACT_CELL_SIZE * WHITE_ARTIFACT_CELL_SIZE;
        if (cellOpaque / cellPixels > 0.95 && cellBlankWhite / cellPixels > 0.92) {
          const cellX = Math.floor(x / WHITE_ARTIFACT_CELL_SIZE);
          const cellY = Math.floor(y / WHITE_ARTIFACT_CELL_SIZE);
          suspiciousCells[cellY][cellX] = true;
          suspiciousCellCount += 1;
        }
      }
    }
    if (suspiciousCellCount === 0) return false;
    for (let y = 0; y < cellsHigh - 1; y += 1) {
      for (let x = 0; x < cellsWide - 1; x += 1) {
        if (
          suspiciousCells[y][x] &&
          suspiciousCells[y + 1][x] &&
          suspiciousCells[y][x + 1] &&
          suspiciousCells[y + 1][x + 1]
        ) {
          return true;
        }
      }
    }
    if (suspiciousCellCount / Math.max(1, cellsWide * cellsHigh) > 0.012) return true;
    return false;
  } catch {
    return false;
  }
}

function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function hexToRgba(input: string, alpha: number): string {
  const normalized = input.trim();
  if (normalized.startsWith("rgba") || normalized.startsWith("rgb")) {
    return normalized;
  }

  let hex = normalized.replace("#", "");
  if (hex.length === 3) {
    hex = hex
      .split("")
      .map((value) => `${value}${value}`)
      .join("");
  }

  if (hex.length !== 6) return normalized;
  const value = Number.parseInt(hex, 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function toPixelOffset(value = 0): number {
  return Math.round(value * 16);
}

function resolveAlignment(anchor?: "center" | "left" | "right" | "top" | "bottom"): {
  alignment: "center" | "left" | "right";
  verticalAlignment: "middle" | "top" | "bottom";
} {
  switch (anchor) {
    case "left":
      return { alignment: "left", verticalAlignment: "middle" };
    case "right":
      return { alignment: "right", verticalAlignment: "middle" };
    case "top":
      return { alignment: "center", verticalAlignment: "top" };
    case "bottom":
      return { alignment: "center", verticalAlignment: "bottom" };
    default:
      return { alignment: "center", verticalAlignment: "middle" };
  }
}

function buildTextHaloOffsets(width: number): Array<{ x: number; y: number }> {
  const radius = Math.max(1, Math.min(2, Math.round(width)));
  return [
    { x: -radius, y: 0 },
    { x: radius, y: 0 },
    { x: 0, y: -radius },
    { x: 0, y: radius },
    { x: -radius, y: -radius },
    { x: radius, y: -radius },
    { x: -radius, y: radius },
    { x: radius, y: radius },
  ];
}

function destroyOverlay(overlay: any): void {
  if (!overlay) return;
  overlay.setMap?.(null);
  overlay.destroy?.();
}

function extractGeometryId(event: any): string | null {
  const candidates = [
    event?.geometry?.id,
    event?.geometryId,
    event?.id,
    event?.detail?.geometry?.id,
  ];
  for (const value of candidates) {
    if (typeof value === "string" || typeof value === "number") {
      return String(value);
    }
  }
  return null;
}

function bindFeatureClick(
  overlay: any,
  selectionLookup: Map<string, string>,
  clickEnabled: boolean,
  onFeatureClick?: (featureId: string) => void,
): void {
  if (!overlay) return;
  overlay.setStopPropagation?.(clickEnabled);
  if (!clickEnabled || typeof overlay.on !== "function" || !onFeatureClick) return;
  overlay.on("click", (event: any) => {
    const geometryId = extractGeometryId(event);
    if (!geometryId) return;
    const targetId = selectionLookup.get(geometryId) ?? geometryId;
    onFeatureClick(targetId);
  });
}

export function captureCompositeCanvas(host: HTMLElement): HTMLCanvasElement | null {
  const canvases = Array.from(host.querySelectorAll<HTMLCanvasElement>("canvas")).filter(
    (canvas) => canvas.width > 0 && canvas.height > 0,
  );
  if (canvases.length === 0) return null;

  const hostRect = host.getBoundingClientRect();
  const hostArea = Math.max(1, hostRect.width * hostRect.height);
  const canvasRects = canvases
    .map((canvas) => ({
      canvas,
      rect: canvas.getBoundingClientRect(),
    }))
    .filter(({ canvas, rect }) => {
      if (rect.width <= 0 || rect.height <= 0) return false;
      const relativeArea = (rect.width * rect.height) / hostArea;
      return relativeArea >= 0.75 || !canvasHasBlankWhitePatch(canvas);
    });
  if (canvasRects.length === 0) return null;
  const scale = Math.max(
    1,
    ...canvasRects.map(({ canvas, rect }) => (
      rect.width > 0 ? canvas.width / rect.width : 1
    )),
  );
  const width = Math.max(
    1,
    Math.round(
      (hostRect.width > 0
        ? hostRect.width
        : Math.max(...canvasRects.map(({ rect }) => rect.right), 0) -
          Math.min(...canvasRects.map(({ rect }) => rect.left), 0)) * scale,
    ),
  );
  const height = Math.max(
    1,
    Math.round(
      (hostRect.height > 0
        ? hostRect.height
        : Math.max(...canvasRects.map(({ rect }) => rect.bottom), 0) -
          Math.min(...canvasRects.map(({ rect }) => rect.top), 0)) * scale,
    ),
  );
  const composite = document.createElement("canvas");
  composite.width = width;
  composite.height = height;
  const context = composite.getContext("2d");
  if (!context) return null;

  const originLeft = hostRect.width > 0
    ? hostRect.left
    : Math.min(...canvasRects.map(({ rect }) => rect.left), 0);
  const originTop = hostRect.height > 0
    ? hostRect.top
    : Math.min(...canvasRects.map(({ rect }) => rect.top), 0);

  canvasRects.forEach(({ canvas, rect }) => {
    if (rect.width <= 0 || rect.height <= 0) return;
    context.drawImage(
      canvas,
      0,
      0,
      canvas.width,
      canvas.height,
      Math.round((rect.left - originLeft) * scale),
      Math.round((rect.top - originTop) * scale),
      Math.round(rect.width * scale),
      Math.round(rect.height * scale),
    );
  });

  return composite;
}

function buildMarkerPayload(
  TMapRef: any,
  collection: DisplayPointCollection,
  transform: (lngLat: LngLat) => LngLat,
): { styles: Record<string, any>; geometries: any[]; selectionLookup: Map<string, string> } {
  const styles: Record<string, any> = {};
  const geometries: any[] = [];
  const selectionLookup = new Map<string, string>();

  collection.features.forEach((feature) => {
    if (feature.properties.kind === "arrow_label") return;
    if (feature.properties.kind === "text_note" || feature.properties.kind === "number_label") return;
    if ((feature.properties.iconScale ?? 1) <= 0.05) return;

    const svg = ICON_SVG_BY_ID.get(feature.properties.iconId);
    if (!svg) return;

    const width = Math.max(18, Math.round(30 * (feature.properties.iconScale ?? 1)));
    const height = width;
    const styleId = `marker_${feature.id}`;
    styles[styleId] = new TMapRef.MarkerStyle({
      width,
      height,
      anchor: { x: width / 2, y: height / 2 },
      src: svgToDataUri(svg),
      rotate: feature.properties.rotation ?? 0,
    });

    const geometryId = String(feature.id);
    selectionLookup.set(geometryId, feature.properties.parentId ?? feature.properties.id);

    geometries.push({
      id: geometryId,
      styleId,
      position: new TMapRef.LatLng(
        transform(feature.geometry.coordinates as LngLat)[1],
        transform(feature.geometry.coordinates as LngLat)[0],
      ),
    });
  });

  return { styles, geometries, selectionLookup };
}

function buildLabelPayload(
  TMapRef: any,
  collection: DisplayPointCollection,
  measurements: MeasurementLabelCollection,
  areaLabels: AreaLabelCollection,
  transform: (lngLat: LngLat) => LngLat,
): { styles: Record<string, any>; geometries: any[]; selectionLookup: Map<string, string> } {
  const styles: Record<string, any> = {};
  const geometries: any[] = [];
  const selectionLookup = new Map<string, string>();

  collection.features.forEach((feature) => {
    if (!feature.properties.showLabel) return;

    const styleId = `point_label_${feature.id}`;
    const alignment = resolveAlignment(feature.properties.labelAnchor);
    const baseOffset = {
      x: toPixelOffset(feature.properties.labelOffsetX),
      y: toPixelOffset(feature.properties.labelOffsetY),
    };
    const labelSize = Math.max(12, Math.round(feature.properties.textSize ?? 14));
    const labelPosition = new TMapRef.LatLng(
      transform(feature.geometry.coordinates as LngLat)[1],
      transform(feature.geometry.coordinates as LngLat)[0],
    );
    const isNumberLabel = feature.properties.kind === "number_label";
    const isTextNote = feature.properties.kind === "text_note";
    const haloWidth =
      feature.properties.textHaloWidth ??
      (isNumberLabel ? MAP_NUMBER_LABEL_TEXT_HALO_WIDTH : MAP_LABEL_TEXT_HALO_WIDTH);
    const haloColor = feature.properties.textHaloColor ?? MAP_LABEL_TEXT_HALO_COLOR;

    buildTextHaloOffsets(haloWidth).forEach((offset, index) => {
      const haloStyleId = `${styleId}_halo_${index}`;
      styles[haloStyleId] = new TMapRef.LabelStyle({
        color: haloColor,
        size: labelSize,
        offset: {
          x: baseOffset.x + offset.x,
          y: baseOffset.y + offset.y,
        },
        backgroundColor: "rgba(0, 0, 0, 0)",
        borderWidth: 0,
        padding: 0,
        alignment: alignment.alignment,
        verticalAlignment: alignment.verticalAlignment,
      });

      const haloGeometryId = `label_${feature.id}_halo_${index}`;
      selectionLookup.set(haloGeometryId, feature.properties.parentId ?? feature.properties.id);
      geometries.push({
        id: haloGeometryId,
        styleId: haloStyleId,
        position: labelPosition,
        content: feature.properties.labelText,
      });
    });

    styles[styleId] = new TMapRef.LabelStyle({
      color: feature.properties.textColor ?? "#f8fafc",
      size: labelSize,
      offset: baseOffset,
      backgroundColor: isTextNote ? "rgba(2, 6, 23, 0.74)" : "rgba(0, 0, 0, 0)",
      borderWidth: isTextNote ? 1 : 0,
      borderColor: "rgba(255,255,255,0.14)",
      padding: isTextNote ? 4 : 0,
      alignment: alignment.alignment,
      verticalAlignment: alignment.verticalAlignment,
    });

    const geometryId = `label_${feature.id}`;
    selectionLookup.set(geometryId, feature.properties.parentId ?? feature.properties.id);

    geometries.push({
      id: geometryId,
      styleId,
      position: labelPosition,
      content: feature.properties.labelText,
    });
  });

  measurements.features.forEach((feature) => {
    const styleId = `measurement_${feature.id}`;
    styles[styleId] = new TMapRef.LabelStyle({
      color: "#f8fafc",
      size: 12,
      offset: { x: 0, y: -12 },
      backgroundColor: "rgba(9, 15, 18, 0.82)",
      borderWidth: 0,
      padding: 6,
      alignment: "center",
      verticalAlignment: "bottom",
    });
    const geometryId = `measurement_label_${feature.id}`;
    selectionLookup.set(geometryId, String(feature.properties.id).replace(/__measurement$/, ""));

    geometries.push({
      id: geometryId,
      styleId,
      position: new TMapRef.LatLng(
        transform(feature.geometry.coordinates as LngLat)[1],
        transform(feature.geometry.coordinates as LngLat)[0],
      ),
      content: feature.properties.labelText,
    });
  });

  areaLabels.features.forEach((feature) => {
    const styleId = `area_label_${feature.id}`;
    const offset =
      feature.properties.placement === "below"
        ? { x: 0, y: 16 }
        : feature.properties.placement === "right"
          ? { x: 14, y: 0 }
          : { x: 0, y: 6 };
    const alignment =
      feature.properties.placement === "right"
        ? { alignment: "left" as const, verticalAlignment: "middle" as const }
        : feature.properties.placement === "below"
          ? { alignment: "center" as const, verticalAlignment: "top" as const }
          : { alignment: "center" as const, verticalAlignment: "middle" as const };

    styles[styleId] = new TMapRef.LabelStyle({
      color: "#e5eef2",
      size: 12,
      offset,
      backgroundColor: "rgba(9, 15, 18, 0.76)",
      borderWidth: 0,
      padding: 4,
      alignment: alignment.alignment,
      verticalAlignment: alignment.verticalAlignment,
    });
    const geometryId = `area_label_${feature.id}`;
    selectionLookup.set(geometryId, feature.properties.id);

    geometries.push({
      id: geometryId,
      styleId,
      position: new TMapRef.LatLng(
        transform(feature.geometry.coordinates as LngLat)[1],
        transform(feature.geometry.coordinates as LngLat)[0],
      ),
      content: feature.properties.labelText,
    });
  });

  return { styles, geometries, selectionLookup };
}

function buildPolylinePayload(
  TMapRef: any,
  collection: DisplayLayerCollection,
  transform: (lngLat: LngLat) => LngLat,
): { styles: Record<string, any>; geometries: any[]; selectionLookup: Map<string, string> } {
  const styles: Record<string, any> = {};
  const geometries: any[] = [];
  const selectionLookup = new Map<string, string>();

  collection.features
    .filter((feature) => feature.geometry.type === "LineString")
    .forEach((feature) => {
      const styleId = `line_${feature.id}`;
      const styleOptions: Record<string, unknown> = {
        color: feature.properties.renderColor,
        width: Math.max(2, Math.round(feature.properties.renderLineWidth ?? 2)),
        borderWidth: 0,
        lineCap: "round",
        lineJoin: "round",
      };
      const forceSolidLine =
        feature.properties.id === JURISDICTION_COASTLINE_FEATURE_ID ||
        feature.properties.parentId === JURISDICTION_COASTLINE_FEATURE_ID;
      if (!forceSolidLine && feature.properties.renderLineDashStyle === "dashed") {
        styleOptions.dashArray = feature.properties.style.lineDash ?? [3, 4];
      }
      styles[styleId] = new TMapRef.PolylineStyle(styleOptions);

      const geometryId = String(feature.id);
      selectionLookup.set(geometryId, feature.properties.parentId ?? feature.properties.id);

      geometries.push({
        id: geometryId,
        styleId,
        paths: feature.geometry.coordinates.map((point) => {
          const next = transform(point as LngLat);
          return new TMapRef.LatLng(next[1], next[0]);
        }),
      });
    });

  return { styles, geometries, selectionLookup };
}

function buildPolygonPayload(
  TMapRef: any,
  collection: DisplayLayerCollection,
  transform: (lngLat: LngLat) => LngLat,
): { styles: Record<string, any>; geometries: any[]; selectionLookup: Map<string, string> } {
  const styles: Record<string, any> = {};
  const geometries: any[] = [];
  const selectionLookup = new Map<string, string>();

  collection.features
    .filter((feature) => feature.geometry.type === "Polygon")
    .forEach((feature) => {
      const borderWidth = Math.max(0, Math.round(feature.properties.renderLineWidth ?? 1));
      const styleId = `area_${feature.id}`;
      styles[styleId] = new TMapRef.PolygonStyle({
        color: hexToRgba(feature.properties.renderFillColor, feature.properties.renderOpacity),
        showBorder: borderWidth > 0,
        borderColor: feature.properties.renderColor,
        borderWidth,
      });

      const geometryId = String(feature.id);
      selectionLookup.set(geometryId, feature.properties.parentId ?? feature.properties.id);

      geometries.push({
        id: geometryId,
        styleId,
        paths: (feature.geometry.coordinates[0] ?? []).map((point) => {
          const next = transform(point as LngLat);
          return new TMapRef.LatLng(next[1], next[0]);
        }),
      });
    });

  return { styles, geometries, selectionLookup };
}

export function createTencentCommittedRenderer(options: {
  TMapRef: any;
  map: any;
  host: HTMLElement;
  transform: (lngLat: LngLat) => LngLat;
  onFeatureClick?: (featureId: string) => void;
}): TencentCommittedRenderer {
  let displayCollection = EMPTY_DISPLAY_COLLECTION;
  let pointCollection = EMPTY_POINT_COLLECTION;
  let measurementCollection = EMPTY_MEASUREMENT_COLLECTION;
  let areaLabelCollection = EMPTY_AREA_LABEL_COLLECTION;

  let polygonOverlay: any = null;
  let polylineOverlay: any = null;
  let markerOverlay: any = null;
  let labelOverlay: any = null;
  let renderRaf = 0;
  let destroyed = false;
  let featureClickEnabled = true;

  const disposeAll = () => {
    destroyOverlay(polygonOverlay);
    destroyOverlay(polylineOverlay);
    destroyOverlay(markerOverlay);
    destroyOverlay(labelOverlay);
    polygonOverlay = null;
    polylineOverlay = null;
    markerOverlay = null;
    labelOverlay = null;
  };

  const renderNow = () => {
    if (destroyed) return;
    disposeAll();

    const polygonPayload = buildPolygonPayload(options.TMapRef, displayCollection, options.transform);
    if (polygonPayload.geometries.length > 0) {
      polygonOverlay = new options.TMapRef.MultiPolygon({
        id: "committed-polygons",
        map: options.map,
        styles: polygonPayload.styles,
        geometries: polygonPayload.geometries,
      });
      bindFeatureClick(
        polygonOverlay,
        polygonPayload.selectionLookup,
        featureClickEnabled,
        options.onFeatureClick,
      );
    }

    const polylinePayload = buildPolylinePayload(options.TMapRef, displayCollection, options.transform);
    if (polylinePayload.geometries.length > 0) {
      polylineOverlay = new options.TMapRef.MultiPolyline({
        id: "committed-polylines",
        map: options.map,
        styles: polylinePayload.styles,
        geometries: polylinePayload.geometries,
      });
      bindFeatureClick(
        polylineOverlay,
        polylinePayload.selectionLookup,
        featureClickEnabled,
        options.onFeatureClick,
      );
    }

    const markerPayload = buildMarkerPayload(options.TMapRef, pointCollection, options.transform);
    if (markerPayload.geometries.length > 0) {
      markerOverlay = new options.TMapRef.MultiMarker({
        id: "committed-markers",
        map: options.map,
        styles: markerPayload.styles,
        geometries: markerPayload.geometries,
      });
      bindFeatureClick(
        markerOverlay,
        markerPayload.selectionLookup,
        featureClickEnabled,
        options.onFeatureClick,
      );
    }

    const labelPayload = buildLabelPayload(
      options.TMapRef,
      pointCollection,
      measurementCollection,
      areaLabelCollection,
      options.transform,
    );
    if (labelPayload.geometries.length > 0) {
      labelOverlay = new options.TMapRef.MultiLabel({
        id: "committed-labels",
        map: options.map,
        styles: labelPayload.styles,
        geometries: labelPayload.geometries,
      });
      bindFeatureClick(
        labelOverlay,
        labelPayload.selectionLookup,
        featureClickEnabled,
        options.onFeatureClick,
      );
    }
  };

  const scheduleRender = () => {
    if (renderRaf !== 0) cancelAnimationFrame(renderRaf);
    renderRaf = requestAnimationFrame(() => {
      renderRaf = 0;
      renderNow();
    });
  };

  return {
    setDisplayData(collection) {
      displayCollection = collection;
      scheduleRender();
    },
    setPointData(collection) {
      pointCollection = collection;
      scheduleRender();
    },
    setMeasurementData(collection) {
      measurementCollection = collection;
      scheduleRender();
    },
    setAreaLabelData(collection) {
      areaLabelCollection = collection;
      scheduleRender();
    },
    setFeatureClickEnabled(enabled) {
      featureClickEnabled = enabled;
      scheduleRender();
    },
    captureCanvas() {
      return captureCompositeCanvas(options.host);
    },
    destroy() {
      destroyed = true;
      if (renderRaf !== 0) cancelAnimationFrame(renderRaf);
      disposeAll();
    },
  };
}
