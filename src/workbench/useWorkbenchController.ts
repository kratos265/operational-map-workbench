import { toPng } from "html-to-image";
import { jsPDF } from "jspdf";
import { useEffect, useRef, useState } from "react";
import type * as GeoJSON from "geojson";
import type maplibregl from "maplibre-gl";
import { baseLayerId, maxAttachmentSize } from "../config/app";
import { basemaps } from "../config/basemaps";
import {
  NUMBER_LABEL_TEXT_COLOR,
  NUMBER_LABEL_TEXT_HALO_COLOR,
  NUMBER_LABEL_TEXT_HALO_WIDTH,
  NUMBER_LABEL_TEXT_SIZE,
} from "../config/numberLabelStyle";
import { createMap, type MapBridge, type MapViewportHandle } from "../map/createMap";
import { canvasHasBlankWhitePatch } from "../map/tencentCommittedRenderer";
import {
  buildAreaLabelCollection,
  buildDetailCardCandidates,
  buildDisplayLayerCollection,
  buildMeasurementLabelCollection,
  buildPointDisplayCollection,
  getCategoryLabel,
  renderCategoryIconSvg,
} from "../map/featureStyles";
import {
  clearFeatureCollection,
  getFeatureById,
  getFeaturesByIds,
  removeFeatures,
  upsertFeature,
} from "../map/featureStore";
import { createGeomanController, type GeomanController } from "../map/geomanTools";
import type {
  AttachmentRecord,
  BusinessFeature,
  BusinessFeatureCollection,
  AreaLabelCollection,
  DisplayLayerCollection,
  DisplayPointCollection,
  DisplayPointFeature,
  FeatureCategory,
  LegendItemConfig,
  MapToolKey,
  MeasurementLabelCollection,
  PersistedWorkspace,
  SearchPlacementCategory,
  SearchResultItem,
  TaskLayer,
  UndoSnapshot,
} from "../types";
import { gcj02ToWgs84, wgs84ToGcj02 } from "../utils/coordTransform";
import {
  buildQuadraticCurveCoordinates,
  createDefaultFeatureProperties,
  createFeatureId,
  createTaskId,
  featureLngLat,
  getArrowKindForTool,
  normalizeCategory,
  normalizeFeature,
  normalizeFeatureCollection,
  rewriteFeatureProperties,
} from "../utils/geojson";
import { putAttachment, deleteAttachment as deleteStoredAttachment } from "../utils/storage";
import { parseLngLatInput } from "../utils/search";
import { searchLocationCandidates } from "../services/locationSearchService";
import { reverseGeocodeFromWgs84 } from "../services/reverseGeocodeService";
import { isArrowTool, isCustomDrawingTool } from "./constants";
import {
  featureIntersectsViewport,
  getTaskLabel,
  isFeatureVisibleInWorkbench,
  resolveFeatureLayerId,
} from "./helpers";
import {
  applyDemoFeatureMetadata,
  JURISDICTION_AREA_FEATURE_ID,
  JURISDICTION_COASTLINE_FEATURE_ID,
  isJurisdictionBoundaryFeature,
  isManagedDemoFeature,
  TARGETED_V7_TASK_NAME,
} from "./taskPresets";
import {
  buildCoastlineGeometryFromSegments,
  buildJurisdictionAreaGeometryFromSegments,
  createBoundarySegmentEditFeature,
  getBoundarySegments,
  parseBoundarySegmentEditId,
  replaceBoundarySegment,
  selectBoundarySegment,
} from "./boundarySegments";
import { persistWorkbenchState } from "./persistence";
import { useWorkbenchStore } from "./store";
import { getNextNumberLabel, syncNumberLegendItemsWithFeatures } from "./thematic";

type SaveFeaturePayload = {
  title: string;
  desc: string;
  category: FeatureCategory;
  stylePatch: {
    color?: string;
    strokeColor?: string;
    textColor?: string;
    textSize?: number;
    textHaloColor?: string;
    textHaloWidth?: number;
    lineWidth?: number;
    fillOpacity?: number;
    lineDash?: number[];
    showCenterIcon?: boolean;
  };
};

type ExportSourceLabel = "腾讯高清底图（分块渲染）" | "当前屏幕底图";

type CaptureRenderResult = {
  canvas: HTMLCanvasElement;
  warnings: string[];
  sourceLabel: ExportSourceLabel;
  longEdge: number;
};

type MapViewportSnapshot = {
  cssWidth: number;
  cssHeight: number;
  exportWidth: number;
  exportHeight: number;
  longEdge: number;
  pixelRatio: number;
  center: [number, number];
  zoom: number;
  bounds: [number, number, number, number] | null;
  basemapId: string;
};

type LayerRenderResult = {
  kind: "layers";
  basemapCanvas: HTMLCanvasElement;
  overlayCanvas: HTMLCanvasElement;
  warnings: string[];
  sourceLabel: ExportSourceLabel;
};

type CompositeRenderResult = {
  kind: "composite";
  canvas: HTMLCanvasElement;
  warnings: string[];
  sourceLabel: "当前屏幕底图";
};

type FeaturePreset = BusinessFeature["properties"]["style"]["preset"];

type SearchPlacementConfig = {
  category: FeatureCategory;
  preset: FeaturePreset;
  titleMode: "query" | "number";
};

const CUSTOM_DRAW_PREVIEW_SOURCE_ID = "custom-draw-preview";
const CUSTOM_DRAW_PREVIEW_LINE_LAYER_ID = "custom-draw-preview-line";
const CUSTOM_DRAW_PREVIEW_POINT_LAYER_ID = "custom-draw-preview-point";
const EXPORT_LONG_EDGE_CANDIDATES = [12000, 10000, 8192, 7680] as const;
const TENCENT_EXPORT_TILE_SIZE = 256;
const TENCENT_EXPORT_CHUNK_SIZE = 1800;
const TENCENT_EXPORT_MAX_CHUNKS = 40;
const TENCENT_EXPORT_MAX_ZOOM = 18;
const TENCENT_EXPORT_MIN_WAIT_MS = 1100;
const TENCENT_EXPORT_CHUNK_ATTEMPTS = 5;

const SEARCH_PLACEMENT_CONFIG: Record<SearchPlacementCategory, SearchPlacementConfig> = {
  target: {
    category: "target",
    preset: "point",
    titleMode: "query",
  },
  own_unit: {
    category: "own_unit",
    preset: "point",
    titleMode: "query",
  },
  support_unit: {
    category: "support_unit",
    preset: "point",
    titleMode: "query",
  },
  dock: {
    category: "dock",
    preset: "point",
    titleMode: "query",
  },
  number_label: {
    category: "number_label",
    preset: "text_note",
    titleMode: "number",
  },
  text_note: {
    category: "text_note",
    preset: "text_note",
    titleMode: "query",
  },
};

type WorkspaceBackupPayload = {
  kind: "operational-map-workspace-backup";
  schemaVersion: 1;
  appVersion: "v9";
  exportedAt: string;
  workspace: PersistedWorkspace;
};

function createAttachmentId(): string {
  return `attachment_${createFeatureId()}`;
}

function buildUndoSnapshot(): UndoSnapshot {
  const state = useWorkbenchStore.getState();
  return {
    featureCollection: state.featureCollection,
    tasks: state.tasks,
    visibleLayerIds: [...state.visibleLayerIds],
    activeEditLayerId: state.activeEditLayerId,
    selectedFeatureIds: [...state.selectedFeatureIds],
    primarySelectedFeatureId: state.primarySelectedFeatureId,
  };
}

function downloadDataUrl(dataUrl: string, fileName: string): void {
  const anchor = document.createElement("a");
  anchor.href = dataUrl;
  anchor.download = fileName;
  anchor.click();
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  try {
    downloadDataUrl(url, fileName);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
        return;
      }
      reject(new Error("当前浏览器无法生成最高画质 PNG。"));
    }, "image/png");
  });
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "未知大小";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function downloadTextFile(text: string, fileName: string, mimeType = "application/json"): void {
  const blob = new Blob([text], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  try {
    downloadDataUrl(url, fileName);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("文件读取失败。"));
    reader.readAsText(file);
  });
}

function isFeatureCollectionPayload(value: unknown): value is GeoJSON.FeatureCollection {
  return Boolean(
    value &&
      typeof value === "object" &&
      (value as GeoJSON.FeatureCollection).type === "FeatureCollection" &&
      Array.isArray((value as GeoJSON.FeatureCollection).features),
  );
}

function isWorkspaceBackupPayload(value: unknown): value is WorkspaceBackupPayload {
  return Boolean(
    value &&
      typeof value === "object" &&
      (value as WorkspaceBackupPayload).kind === "operational-map-workspace-backup" &&
      (value as WorkspaceBackupPayload).workspace,
  );
}

function getExportTimestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function mergeLegendItems(
  currentItems: LegendItemConfig[],
  importedItems?: LegendItemConfig[],
): LegendItemConfig[] {
  if (!Array.isArray(importedItems) || importedItems.length === 0) return currentItems;
  const seen = new Set(currentItems.map((item) => item.id));
  const labels = new Set(currentItems.map((item) => item.label.trim()));
  const merged = [...currentItems];
  importedItems.forEach((item) => {
    if (!item?.id || seen.has(item.id) || labels.has(item.label.trim())) return;
    seen.add(item.id);
    labels.add(item.label.trim());
    merged.push(item);
  });
  return merged;
}

function ensureFeaturePropertiesForImport(
  rawFeature: GeoJSON.Feature<
    | GeoJSON.Point
    | GeoJSON.LineString
    | GeoJSON.MultiLineString
    | GeoJSON.Polygon
    | GeoJSON.MultiPolygon
  >,
  context: { scope: "base" | "task"; taskId: string | null },
  idSuffix = "",
): BusinessFeature {
  const rawProperties = (rawFeature.properties ?? {}) as Record<string, unknown>;
  const category = normalizeCategory(rawProperties.category);
  const preset =
    rawFeature.geometry.type === "Point"
      ? category === "text_note" || category === "number_label"
        ? "text_note"
        : "point"
      : rawFeature.geometry.type === "LineString" || rawFeature.geometry.type === "MultiLineString"
        ? category === "flow_arrow"
          ? "arrow_line"
          : "measure_line"
        : category === "measure_area"
          ? "measure_area"
          : "polygon";
  const defaults = createDefaultFeatureProperties(
    category,
    preset,
    context.scope,
    context.taskId,
  );
  const id = String(
    rawProperties.id ??
      rawFeature.id ??
      `${defaults.id}${idSuffix ? `_${idSuffix}` : ""}`,
  );

  return normalizeFeature(
    {
      type: "Feature",
      id,
      geometry: rawFeature.geometry,
      properties: {
        ...defaults,
        ...rawProperties,
        id,
        title: String(rawProperties.title ?? rawProperties.name ?? defaults.title),
        desc: String(rawProperties.desc ?? rawProperties.description ?? defaults.desc),
        category,
        scope: rawProperties.scope === "task" || context.scope === "task" ? "task" : "base",
        taskId:
          rawProperties.scope === "task"
            ? String(rawProperties.taskId ?? context.taskId ?? "")
            : context.taskId,
        style: {
          ...defaults.style,
          ...((rawProperties.style as Record<string, unknown> | undefined) ?? {}),
        },
      },
    } as BusinessFeature,
    category,
  );
}

function normalizeImportedGeoJsonFeatures(
  payload: GeoJSON.FeatureCollection,
  context: { scope: "base" | "task"; taskId: string | null },
): BusinessFeature[] {
  const features: BusinessFeature[] = [];
  payload.features.forEach((feature, featureIndex) => {
    if (!feature.geometry) return;
    if (
      feature.geometry.type === "Point" ||
      feature.geometry.type === "LineString" ||
      feature.geometry.type === "MultiLineString" ||
      feature.geometry.type === "Polygon" ||
      feature.geometry.type === "MultiPolygon"
    ) {
      features.push(
        ensureFeaturePropertiesForImport(
          feature as GeoJSON.Feature<
            | GeoJSON.Point
            | GeoJSON.LineString
            | GeoJSON.MultiLineString
            | GeoJSON.Polygon
            | GeoJSON.MultiPolygon
          >,
          context,
          String(featureIndex + 1),
        ),
      );
      return;
    }
  });
  return features;
}

function mergeFeatureCollections(
  currentCollection: BusinessFeatureCollection,
  importedFeatures: BusinessFeature[],
): BusinessFeatureCollection {
  const byId = new Map(currentCollection.features.map((feature) => [feature.properties.id, feature]));
  importedFeatures.forEach((feature) => {
    byId.set(feature.properties.id, feature);
  });
  return {
    type: "FeatureCollection",
    features: [...byId.values()],
  };
}

function mergeTasks(currentTasks: TaskLayer[], importedTasks?: TaskLayer[]): TaskLayer[] {
  if (!Array.isArray(importedTasks) || importedTasks.length === 0) return currentTasks;
  const byId = new Map(currentTasks.map((task) => [task.id, task]));
  importedTasks.forEach((task) => {
    if (!task?.id || !task.name) return;
    byId.set(task.id, task);
  });
  return [...byId.values()];
}

function getExportDimensions(
  viewport: HTMLElement,
  longEdge: number,
): { width: number; height: number; longEdge: number } {
  const aspectRatio = viewport.clientWidth / Math.max(viewport.clientHeight, 1);
  const width =
    aspectRatio >= 1
      ? longEdge
      : Math.max(1, Math.round(longEdge * aspectRatio));
  const height =
    aspectRatio >= 1
      ? Math.max(1, Math.round(longEdge / Math.max(aspectRatio, 0.0001)))
      : longEdge;
  return { width, height, longEdge };
}

function getViewportSnapshot(
  viewport: HTMLElement,
  bridge: MapBridge,
  longEdge: number,
): MapViewportSnapshot {
  const rect = viewport.getBoundingClientRect();
  const cssWidth = Math.max(1, Math.round(rect.width || viewport.clientWidth));
  const cssHeight = Math.max(1, Math.round(rect.height || viewport.clientHeight));
  const { width: exportWidth, height: exportHeight } = getExportDimensions(viewport, longEdge);
  return {
    cssWidth,
    cssHeight,
    exportWidth,
    exportHeight,
    longEdge,
    pixelRatio: Math.max(exportWidth / cssWidth, exportHeight / cssHeight),
    center: bridge.getCenter(),
    zoom: bridge.getZoom(),
    bounds: bridge.getBounds(),
    basemapId: useWorkbenchStore.getState().activeBasemapId,
  };
}

function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("无法生成导出图像。"));
    image.src = url;
  });
}

async function renderElementToCanvas(
  element: HTMLElement,
  width: number,
  height: number,
): Promise<HTMLCanvasElement> {
  const dataUrl = await toPng(element, {
    cacheBust: true,
    pixelRatio: 1,
    backgroundColor: "transparent",
  });
  return renderElementToCanvasFromDataUrl(dataUrl, width, height);
}

async function renderViewportToCanvas(
  viewport: HTMLElement,
  snapshot: MapViewportSnapshot,
): Promise<HTMLCanvasElement> {
  const dataUrl = await toPng(viewport, {
    backgroundColor: "transparent",
    cacheBust: true,
    pixelRatio: 1,
    skipFonts: true,
    filter: (node) => {
      if (!(node instanceof Element)) return true;
      if (node !== viewport && node.closest("[data-capture-hidden='true']")) return false;
      return true;
    },
  });

  return renderElementToCanvasFromDataUrl(dataUrl, snapshot.exportWidth, snapshot.exportHeight);
}

async function renderElementToCanvasFromDataUrl(
  dataUrl: string,
  width: number,
  height: number,
): Promise<HTMLCanvasElement> {
  const image = await loadImageFromUrl(dataUrl);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("无法生成导出图像。");
  }
  context.drawImage(image, 0, 0, width, height);
  return canvas;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function lngLatToWorldPixel(
  lngLat: [number, number],
  zoom: number,
  tileSize = TENCENT_EXPORT_TILE_SIZE,
): { x: number; y: number } {
  const sinLat = Math.sin((clamp(lngLat[1], -85.05112878, 85.05112878) * Math.PI) / 180);
  const scale = tileSize * 2 ** zoom;
  return {
    x: ((lngLat[0] + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale,
  };
}

function worldPixelToLngLat(
  point: { x: number; y: number },
  zoom: number,
  tileSize = TENCENT_EXPORT_TILE_SIZE,
): [number, number] {
  const scale = tileSize * 2 ** zoom;
  const lng = (point.x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * point.y) / scale;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
  return [lng, lat];
}

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function getProjectedPoint(
  bridge: MapBridge,
  snapshot: MapViewportSnapshot,
  lngLat: [number, number],
): { x: number; y: number } {
  const point = bridge.project(lngLat);
  return {
    x: point.x * snapshot.pixelRatio,
    y: point.y * snapshot.pixelRatio,
  };
}

function drawFeaturePath(
  context: CanvasRenderingContext2D,
  bridge: MapBridge,
  snapshot: MapViewportSnapshot,
  coordinates: [number, number][],
): void {
  coordinates.forEach((coordinate, index) => {
    const point = getProjectedPoint(bridge, snapshot, coordinate);
    if (index === 0) {
      context.moveTo(point.x, point.y);
    } else {
      context.lineTo(point.x, point.y);
    }
  });
}

function drawProjectedLayerCollection(
  context: CanvasRenderingContext2D,
  bridge: MapBridge,
  snapshot: MapViewportSnapshot,
  collection: DisplayLayerCollection,
): void {
  collection.features.forEach((feature) => {
    context.save();
    context.beginPath();
    if (feature.geometry.type === "Polygon") {
      feature.geometry.coordinates.forEach((ring) => {
        drawFeaturePath(context, bridge, snapshot, ring as [number, number][]);
        context.closePath();
      });
      if (feature.properties.renderOpacity > 0) {
        context.globalAlpha = feature.properties.renderOpacity;
        context.fillStyle = feature.properties.renderFillColor;
        context.fill("evenodd");
      }
      context.globalAlpha = 1;
    } else {
      drawFeaturePath(context, bridge, snapshot, feature.geometry.coordinates as [number, number][]);
    }

    const lineWidth = Math.max(0, feature.properties.renderLineWidth * snapshot.pixelRatio);
    if (lineWidth > 0) {
      const forceSolidLine =
        feature.properties.id === JURISDICTION_COASTLINE_FEATURE_ID ||
        feature.properties.parentId === JURISDICTION_COASTLINE_FEATURE_ID;
      context.lineWidth = lineWidth;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.strokeStyle = feature.properties.renderColor;
      if (!forceSolidLine && feature.properties.renderLineDashStyle === "dashed") {
        const dash = feature.properties.style.lineDash?.length
          ? feature.properties.style.lineDash
          : [3, 4];
        context.setLineDash(dash.map((value) => value * snapshot.pixelRatio));
      } else {
        context.setLineDash([]);
      }
      context.stroke();
    }
    context.restore();
  });
}

function resolveLabelAnchor(anchor?: DisplayPointFeature["properties"]["labelAnchor"]): {
  horizontal: "left" | "center" | "right";
  vertical: "top" | "middle" | "bottom";
} {
  switch (anchor) {
    case "left":
      return { horizontal: "left", vertical: "middle" };
    case "right":
      return { horizontal: "right", vertical: "middle" };
    case "top":
      return { horizontal: "center", vertical: "top" };
    case "bottom":
      return { horizontal: "center", vertical: "bottom" };
    default:
      return { horizontal: "center", vertical: "middle" };
  }
}

function drawTextLabel(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  options: {
    scale: number;
    fontSize: number;
    color: string;
    haloColor?: string;
    haloWidth?: number;
    anchor?: DisplayPointFeature["properties"]["labelAnchor"];
    backgroundColor?: string;
    borderColor?: string;
    padding?: number;
    fontWeight?: number;
  },
): void {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length === 0) return;

  const fontSize = Math.max(10, options.fontSize) * options.scale;
  const lineHeight = fontSize * 1.22;
  const padding = (options.padding ?? 4) * options.scale;
  context.save();
  context.font = `${options.fontWeight ?? 700} ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const textWidth = Math.max(...lines.map((line) => context.measureText(line).width));
  const boxWidth = textWidth + padding * 2;
  const boxHeight = lineHeight * lines.length + padding * 2;
  const anchor = resolveLabelAnchor(options.anchor);
  let boxX = x - boxWidth / 2;
  let boxY = y - boxHeight / 2;
  if (anchor.horizontal === "left") boxX = x;
  if (anchor.horizontal === "right") boxX = x - boxWidth;
  if (anchor.vertical === "top") boxY = y;
  if (anchor.vertical === "bottom") boxY = y - boxHeight;

  if (options.backgroundColor) {
    context.fillStyle = options.backgroundColor;
    context.fillRect(boxX, boxY, boxWidth, boxHeight);
  }
  if (options.borderColor) {
    context.lineWidth = Math.max(1, options.scale);
    context.strokeStyle = options.borderColor;
    context.strokeRect(boxX, boxY, boxWidth, boxHeight);
  }

  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = options.color;
  const haloWidth = Math.max(0, options.haloWidth ?? 0) * options.scale;
  if (haloWidth > 0 && options.haloColor) {
    context.lineWidth = haloWidth;
    context.lineJoin = "round";
    context.strokeStyle = options.haloColor;
  }
  lines.forEach((line, index) => {
    const lineY = boxY + padding + lineHeight * index + lineHeight / 2;
    if (haloWidth > 0 && options.haloColor) {
      context.strokeText(line, boxX + boxWidth / 2, lineY);
    }
    context.fillText(line, boxX + boxWidth / 2, lineY);
  });
  context.restore();
}

function drawArrowHead(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rotation = 0,
  color = "#f97316",
  stroke = "#fff7ed",
): void {
  context.save();
  context.translate(x, y);
  context.rotate((rotation * Math.PI) / 180);
  context.beginPath();
  context.moveTo(size * 0.42, 0);
  context.lineTo(-size * 0.34, -size * 0.3);
  context.lineTo(-size * 0.16, 0);
  context.lineTo(-size * 0.34, size * 0.3);
  context.closePath();
  context.fillStyle = color;
  context.strokeStyle = stroke;
  context.lineWidth = Math.max(1.5, size * 0.07);
  context.fill();
  context.stroke();
  context.restore();
}

async function renderProjectedPointCollection(
  context: CanvasRenderingContext2D,
  bridge: MapBridge,
  snapshot: MapViewportSnapshot,
  collection: DisplayPointCollection,
): Promise<void> {
  const imageCache = new Map<string, HTMLImageElement>();
  const sortedFeatures = [...collection.features].sort(
    (left, right) => left.properties.renderPriority - right.properties.renderPriority,
  );

  for (const feature of sortedFeatures) {
    const point = getProjectedPoint(
      bridge,
      snapshot,
      feature.geometry.coordinates as [number, number],
    );
    const scale = snapshot.pixelRatio;

    if (feature.properties.kind === "arrow_head") {
      drawArrowHead(
        context,
        point.x,
        point.y,
        34 * (feature.properties.iconScale ?? 1) * scale,
        feature.properties.rotation ?? 0,
        feature.properties.haloColor,
        feature.properties.selected ? "#ffffff" : "#fff7ed",
      );
    } else if (
      feature.properties.kind !== "text_note" &&
      feature.properties.kind !== "number_label" &&
      feature.properties.kind !== "arrow_label" &&
      (feature.properties.iconScale ?? 1) > 0.05
    ) {
      const iconSize = Math.max(18, Math.round(30 * (feature.properties.iconScale ?? 1)));
      const cacheKey = `${feature.properties.category}:${iconSize}:${feature.properties.selected ? "1" : "0"}`;
      let image = imageCache.get(cacheKey);
      if (!image) {
        image = await loadImageFromUrl(
          svgToDataUrl(
            renderCategoryIconSvg(
              feature.properties.category,
              iconSize,
              feature.properties.selected,
              "map",
            ),
          ),
        );
        imageCache.set(cacheKey, image);
      }
      const drawSize = iconSize * scale;
      context.drawImage(image, point.x - drawSize / 2, point.y - drawSize / 2, drawSize, drawSize);
    }

    if (feature.properties.showLabel && feature.properties.labelText.trim()) {
      const offsetX = (feature.properties.labelOffsetX ?? 0) * 16 * scale;
      const offsetY = (feature.properties.labelOffsetY ?? 0) * 16 * scale;
      const isNumber = feature.properties.kind === "number_label";
      const isText = feature.properties.kind === "text_note" || isNumber || feature.properties.kind === "arrow_label";
      drawTextLabel(context, feature.properties.labelText, point.x + offsetX, point.y + offsetY, {
        scale,
        fontSize: Math.max(
          12,
          Math.round(feature.properties.textSize ?? (isNumber ? NUMBER_LABEL_TEXT_SIZE : 14)),
        ),
        color: feature.properties.textColor ?? (isNumber ? NUMBER_LABEL_TEXT_COLOR : "#f8fafc"),
        haloColor:
          feature.properties.textHaloColor ??
          (isNumber ? NUMBER_LABEL_TEXT_HALO_COLOR : "rgba(2,6,23,0.88)"),
        haloWidth:
          feature.properties.textHaloWidth ??
          (isNumber ? NUMBER_LABEL_TEXT_HALO_WIDTH : 3),
        anchor: feature.properties.labelAnchor,
        backgroundColor: isText
          ? isNumber
            ? undefined
            : "rgba(2, 6, 23, 0.74)"
          : undefined,
        borderColor: isText && !isNumber ? "rgba(255,255,255,0.14)" : undefined,
        padding: isNumber ? 5 : 4,
        fontWeight: isNumber ? 800 : 700,
      });
    }
  }
}

function drawMeasurementLabels(
  context: CanvasRenderingContext2D,
  bridge: MapBridge,
  snapshot: MapViewportSnapshot,
  collection: MeasurementLabelCollection,
): void {
  collection.features.forEach((feature) => {
    const point = getProjectedPoint(
      bridge,
      snapshot,
      feature.geometry.coordinates as [number, number],
    );
    drawTextLabel(context, feature.properties.labelText, point.x, point.y - 12 * snapshot.pixelRatio, {
      scale: snapshot.pixelRatio,
      fontSize: 12,
      color: "#f8fafc",
      backgroundColor: "rgba(9, 15, 18, 0.82)",
      padding: 6,
      anchor: "bottom",
      fontWeight: 700,
    });
  });
}

function drawAreaLabels(
  context: CanvasRenderingContext2D,
  bridge: MapBridge,
  snapshot: MapViewportSnapshot,
  collection: AreaLabelCollection,
): void {
  collection.features.forEach((feature) => {
    const point = getProjectedPoint(
      bridge,
      snapshot,
      feature.geometry.coordinates as [number, number],
    );
    const placement = feature.properties.placement;
    const offsetX = placement === "right" ? 14 * snapshot.pixelRatio : 0;
    const offsetY = placement === "below" ? 16 * snapshot.pixelRatio : 6 * snapshot.pixelRatio;
    drawTextLabel(context, feature.properties.labelText, point.x + offsetX, point.y + offsetY, {
      scale: snapshot.pixelRatio,
      fontSize: 12,
      color: "#e5eef2",
      backgroundColor: "rgba(9, 15, 18, 0.76)",
      padding: 4,
      anchor: placement === "right" ? "left" : placement === "below" ? "top" : "center",
      fontWeight: 700,
    });
  });
}

async function renderProjectedAnnotationCanvas({
  bridge,
  snapshot,
  displayCollection,
  pointCollection,
  measurementCollection,
  areaLabelCollection,
}: {
  bridge: MapBridge;
  snapshot: MapViewportSnapshot;
  displayCollection: DisplayLayerCollection;
  pointCollection: DisplayPointCollection;
  measurementCollection: MeasurementLabelCollection;
  areaLabelCollection: AreaLabelCollection;
}): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = snapshot.exportWidth;
  canvas.height = snapshot.exportHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("无法生成高分辨率标注层。");
  }
  context.clearRect(0, 0, canvas.width, canvas.height);
  drawProjectedLayerCollection(context, bridge, snapshot, displayCollection);
  await renderProjectedPointCollection(context, bridge, snapshot, pointCollection);
  drawMeasurementLabels(context, bridge, snapshot, measurementCollection);
  drawAreaLabels(context, bridge, snapshot, areaLabelCollection);
  return canvas;
}

function isTencentChunkReady(canvas: HTMLCanvasElement): boolean {
  if (canvas.width <= 0 || canvas.height <= 0) return false;
  if (canvasHasBlankWhitePatch(canvas)) return false;
  const probe = document.createElement("canvas");
  probe.width = 96;
  probe.height = 96;
  const context = probe.getContext("2d", { willReadFrequently: true });
  if (!context) return true;
  try {
    context.drawImage(canvas, 0, 0, probe.width, probe.height);
    const data = context.getImageData(0, 0, probe.width, probe.height).data;
    let nonWhite = 0;
    for (let index = 0; index < data.length; index += 4) {
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const alpha = data[index + 3];
      if (alpha > 16 && (red < 242 || green < 242 || blue < 242 || Math.abs(red - green) > 4 || Math.abs(green - blue) > 4)) {
        nonWhite += 1;
      }
    }
    return nonWhite / (probe.width * probe.height) > 0.035;
  } catch {
    return true;
  }
}

async function renderTencentHighResolutionBasemapCanvas(
  snapshot: MapViewportSnapshot,
): Promise<{ canvas: HTMLCanvasElement; targetZoom: number; chunkCount: number }> {
  const exportScale = Math.max(snapshot.pixelRatio, 1);
  const targetZoom = clamp(
    Math.round(snapshot.zoom + Math.log2(exportScale)),
    Math.ceil(snapshot.zoom),
    TENCENT_EXPORT_MAX_ZOOM,
  );
  const sourceScale = 2 ** (targetZoom - snapshot.zoom);
  const sourceCssScale = sourceScale / exportScale;
  const columns = Math.ceil(snapshot.exportWidth / TENCENT_EXPORT_CHUNK_SIZE);
  const rows = Math.ceil(snapshot.exportHeight / TENCENT_EXPORT_CHUNK_SIZE);
  const chunkCount = columns * rows;
  if (chunkCount > TENCENT_EXPORT_MAX_CHUNKS) {
    throw new Error(`腾讯高清底图需要 ${chunkCount} 个分块，超过上限 ${TENCENT_EXPORT_MAX_CHUNKS}。`);
  }

  const canvas = document.createElement("canvas");
  canvas.width = snapshot.exportWidth;
  canvas.height = snapshot.exportHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("无法生成腾讯高清底图画布。");
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.clearRect(0, 0, canvas.width, canvas.height);

  const exportHost = document.createElement("div");
  exportHost.setAttribute("data-capture-hidden", "true");
  exportHost.style.position = "fixed";
  exportHost.style.left = "-20000px";
  exportHost.style.top = "0";
  exportHost.style.width = "1px";
  exportHost.style.height = "1px";
  exportHost.style.opacity = "1";
  exportHost.style.pointerEvents = "none";
  exportHost.style.zIndex = "-1";
  document.body.appendChild(exportHost);

  const exportBridge = createMap(exportHost, snapshot.basemapId, {
    interactive: false,
    initialCenter: snapshot.center,
    initialZoom: targetZoom,
    showCommittedOverlay: false,
    disableNativeCommittedRenderer: true,
  });

  try {
    await exportBridge.ready;
    exportBridge.setBasemap(snapshot.basemapId);
    const centerGcj = wgs84ToGcj02(snapshot.center[0], snapshot.center[1]);
    const centerPixel = lngLatToWorldPixel(centerGcj, snapshot.zoom);

    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const destX = column * TENCENT_EXPORT_CHUNK_SIZE;
        const destY = row * TENCENT_EXPORT_CHUNK_SIZE;
        const destWidth = Math.min(TENCENT_EXPORT_CHUNK_SIZE, snapshot.exportWidth - destX);
        const destHeight = Math.min(TENCENT_EXPORT_CHUNK_SIZE, snapshot.exportHeight - destY);
        const sourceCssWidth = Math.max(256, Math.ceil(destWidth * sourceCssScale));
        const sourceCssHeight = Math.max(256, Math.ceil(destHeight * sourceCssScale));

        exportHost.style.width = `${sourceCssWidth}px`;
        exportHost.style.height = `${sourceCssHeight}px`;
        exportBridge.resize();

        const liveCssX = (destX + destWidth / 2) / exportScale;
        const liveCssY = (destY + destHeight / 2) / exportScale;
        const chunkCenterGcj = worldPixelToLngLat(
          {
            x: centerPixel.x + liveCssX - snapshot.cssWidth / 2,
            y: centerPixel.y + liveCssY - snapshot.cssHeight / 2,
          },
          snapshot.zoom,
        );
        const chunkCenterWgs = gcj02ToWgs84(chunkCenterGcj[0], chunkCenterGcj[1]);
        exportBridge.jumpTo(chunkCenterWgs, targetZoom);
        exportBridge.resize();
        let chunkCanvas: HTMLCanvasElement | null = null;
        for (let attempt = 0; attempt < TENCENT_EXPORT_CHUNK_ATTEMPTS; attempt += 1) {
          exportBridge.map.triggerRepaint();
          await new Promise((resolve) =>
            window.setTimeout(resolve, TENCENT_EXPORT_MIN_WAIT_MS + attempt * 700),
          );
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          const candidate = exportBridge.getBasemapCanvas();
          if (candidate && isTencentChunkReady(candidate)) {
            chunkCanvas = candidate;
            break;
          }
        }
        if (!chunkCanvas || chunkCanvas.width <= 0 || chunkCanvas.height <= 0) {
          throw new Error("腾讯高清底图分块尚未渲染完成。");
        }
        context.drawImage(
          chunkCanvas,
          0,
          0,
          chunkCanvas.width,
          chunkCanvas.height,
          destX,
          destY,
          destWidth,
          destHeight,
        );
      }
    }

    if (canvasHasBlankWhitePatch(canvas)) {
      throw new Error("腾讯高清底图分块存在白色空白块。");
    }

    return { canvas, targetZoom, chunkCount };
  } finally {
    exportBridge.destroy();
    exportHost.remove();
  }
}

function buildStatusLabel(tool: MapToolKey): string {
  if (tool === "select") return "选择模式已启用。";
  if (tool === "box_select") return "框选模式已启用，拖拽可批量选择对象。";
  if (tool === "point") return "点标注工具已启用，点击地图放置点。";
  if (tool === "number_label") return "数字标注工具已启用，点击地图放置编号。";
  if (tool === "line") return "线标注工具已启用，点击地图绘制线段。";
  if (tool === "polygon") return "面标注工具已启用，点击地图绘制区域。";
  if (tool === "circle") return "圆形范围工具已启用，点击地图绘制圆形。";
  if (tool === "rectangle") return "矩形范围工具已启用，点击地图绘制矩形。";
  if (tool === "arrow_straight_single" || tool === "arrow_straight_double") {
    return "箭头绘制已启用，依次点击起点和终点。";
  }
  if (tool === "arrow_curve_single" || tool === "arrow_curve_double") {
    return "曲线箭头绘制已启用，依次点击起点、终点和弯曲方向。";
  }
  if (tool === "text_note") return "文本说明工具已启用，点击地图放置说明。";
  if (tool === "measure_distance") return "测距工具已启用，点击地图开始测距。";
  if (tool === "measure_area") return "测面积工具已启用，点击地图开始测量。";
  return "标绘工具已切换。";
}

function getDefaultViewState() {
  const state = useWorkbenchStore.getState();
  return {
    activeBasemapId: state.activeBasemapId,
    showDetailCards: state.showDetailCards,
    filters: state.filters,
    selectedFeatureIds: state.selectedFeatureIds,
    primarySelectedFeatureId: state.primarySelectedFeatureId,
    visibleLayerIds: state.visibleLayerIds,
  };
}

function getViewportNumberLegendCollection(
  state: ReturnType<typeof useWorkbenchStore.getState>,
): BusinessFeatureCollection {
  return {
    type: "FeatureCollection",
    features: state.featureCollection.features.filter(
      (feature) =>
        feature.properties.category === "number_label" &&
        isFeatureVisibleInWorkbench(feature, state.visibleLayerIds) &&
        state.filters.number_label !== false &&
        featureIntersectsViewport(feature, state.viewportBounds),
    ),
  };
}

function getScopedLayerContext(): { scope: "base" | "task"; taskId: string | null } {
  const state = useWorkbenchStore.getState();
  if (state.activeEditLayerId === baseLayerId) {
    return { scope: "base", taskId: null };
  }
  return { scope: "task", taskId: state.activeEditLayerId };
}

function ensureAutoNumberTitle(feature: BusinessFeature): BusinessFeature {
  if (feature.properties.category !== "number_label") return feature;
  const title = feature.properties.title.trim();
  if (title !== getCategoryLabel("number_label")) return feature;
  const layerId =
    feature.properties.scope === "task"
      ? feature.properties.taskId ?? "__orphan__"
      : baseLayerId;
  return normalizeFeature({
    ...feature,
    properties: {
      ...feature.properties,
      title: getNextNumberLabel(useWorkbenchStore.getState().featureCollection, layerId),
    },
  });
}

function isLockedManagedFeature(feature: BusinessFeature | null | undefined): boolean {
  if (!feature) return false;
  if (isManagedDemoFeature(feature)) return true;
  return isJurisdictionBoundaryFeature(feature) && useWorkbenchStore.getState().boundaryEditorSettings.locked;
}

function isEditableOverlayFeature(feature: BusinessFeature | null | undefined): boolean {
  if (!feature || isLockedManagedFeature(feature)) return false;

  if (isJurisdictionBoundaryFeature(feature)) {
    return getBoundarySegments(feature).length > 0;
  }

  if (feature.geometry.type === "Point") {
    return (
      feature.properties.category === "number_label" ||
      feature.properties.category === "text_note"
    );
  }

  if (feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon") {
    return (
      feature.properties.style.preset === "polygon" ||
      feature.properties.style.preset === "rectangle" ||
      feature.properties.style.preset === "circle"
    );
  }

  if (feature.geometry.type === "LineString" || feature.geometry.type === "MultiLineString") {
    return (
      feature.properties.category === "flow_arrow" ||
      feature.properties.category === "measure_distance"
    );
  }

  return false;
}

function requiresEditOverlayForTool(tool: MapToolKey): boolean {
  return (
    tool === "box_select" ||
    tool === "line" ||
    tool === "polygon" ||
    tool === "circle" ||
    tool === "rectangle" ||
    tool === "measure_distance" ||
    tool === "measure_area"
  );
}

function shouldActivateEditOverlay(state: ReturnType<typeof useWorkbenchStore.getState>): boolean {
  if (requiresEditOverlayForTool(state.activeTool)) return true;
  if (state.activeTool !== "select") return false;
  if (state.selectedFeatureIds.length !== 1) return false;
  const feature = getFeatureById(state.featureCollection, state.selectedFeatureIds[0]);
  return isEditableOverlayFeature(feature);
}

function normalizeSelectionIds(ids: string[]): string[] {
  if (ids.length === 0) return [];
  const state = useWorkbenchStore.getState();
  const available = new Set(
    state.featureCollection.features
      .filter(
        (feature) =>
          isFeatureVisibleInWorkbench(feature, state.visibleLayerIds) &&
          (feature.properties.category === "measure_area" ||
          feature.properties.category === "measure_distance"
            ? true
            : state.filters[feature.properties.category] !== false),
      )
      .map((feature) => feature.properties.id),
  );
  return Array.from(new Set(ids.filter((id) => available.has(id))));
}

function transformFeatureGeometry(
  geometry: BusinessFeature["geometry"],
  transform: (lngLat: [number, number]) => [number, number],
): BusinessFeature["geometry"] {
  if (geometry.type === "Point") {
    return {
      ...geometry,
      coordinates: transform(geometry.coordinates as [number, number]),
    };
  }

  if (geometry.type === "LineString") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((coordinates) => transform(coordinates as [number, number])),
    };
  }

  if (geometry.type === "Polygon") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((ring) =>
        ring.map((coordinates) => transform(coordinates as [number, number])),
      ),
    };
  }

  if (geometry.type === "MultiLineString") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((line) =>
        line.map((coordinates) => transform(coordinates as [number, number])),
      ),
    };
  }

  if (geometry.type === "MultiPolygon") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((polygon) =>
        polygon.map((ring) =>
          ring.map((coordinates) => transform(coordinates as [number, number])),
        ),
      ),
    };
  }

  return geometry;
}

function transformBusinessFeature(
  feature: BusinessFeature,
  transform: (lngLat: [number, number]) => [number, number],
): BusinessFeature {
  return {
    ...feature,
    geometry: transformFeatureGeometry(feature.geometry, transform),
    properties: {
      ...feature.properties,
      numberLabelPosition: feature.properties.numberLabelPosition
        ? transform(feature.properties.numberLabelPosition)
        : undefined,
    },
  };
}

function toStoreFeature(feature: BusinessFeature): BusinessFeature {
  return normalizeFeature(transformBusinessFeature(feature, (lngLat) => gcj02ToWgs84(lngLat[0], lngLat[1])));
}

function toOverlayFeature(feature: BusinessFeature): BusinessFeature {
  return normalizeFeature(transformBusinessFeature(feature, (lngLat) => wgs84ToGcj02(lngLat[0], lngLat[1])));
}

function transformPreviewGeometry(
  geometry: GeoJSON.Geometry,
  transform: (lngLat: [number, number]) => [number, number],
): GeoJSON.Geometry {
  if (geometry.type === "Point") {
    return {
      ...geometry,
      coordinates: transform(geometry.coordinates as [number, number]),
    };
  }

  if (geometry.type === "LineString") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((coordinates) => transform(coordinates as [number, number])),
    };
  }

  if (geometry.type === "Polygon") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((ring) =>
        ring.map((coordinates) => transform(coordinates as [number, number])),
      ),
    };
  }

  if (geometry.type === "MultiLineString") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((line) =>
        line.map((coordinates) => transform(coordinates as [number, number])),
      ),
    };
  }

  if (geometry.type === "MultiPolygon") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((polygon) =>
        polygon.map((ring) =>
          ring.map((coordinates) => transform(coordinates as [number, number])),
        ),
      ),
    };
  }

  return geometry;
}

function transformPreviewFeature(
  feature: GeoJSON.Feature<GeoJSON.Geometry>,
  transform: (lngLat: [number, number]) => [number, number],
): GeoJSON.Feature<GeoJSON.Geometry> {
  return {
    ...feature,
    geometry: transformPreviewGeometry(feature.geometry, transform),
  };
}

export function useWorkbenchController() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapViewportRef = useRef<HTMLElement | null>(null);
  const mapBridgeRef = useRef<MapBridge | null>(null);
  const geomanRef = useRef<GeomanController | null>(null);
  const suppressGeomanSelectionEvents = useRef(false);
  const geomanSelectionSyncVersion = useRef(0);
  const geomanSelectionSyncTask = useRef<Promise<void>>(Promise.resolve());
  const customDrawStateRef = useRef<{
    tool: MapToolKey | null;
    anchorPoints: [number, number][];
    previewPoint: [number, number] | null;
  }>({
    tool: null,
    anchorPoints: [],
    previewPoint: null,
  });
  const [mapReady, setMapReady] = useState(false);
  const [mapView, setMapView] = useState<MapViewportHandle | null>(null);
  const [previewFeature, setPreviewFeature] = useState<BusinessFeature | null>(null);
  const [isMapFullscreen, setIsMapFullscreen] = useState(false);
  const [isCapturingScreenshot, setIsCapturingScreenshot] = useState(false);

  const initialized = useWorkbenchStore((state) => state.initialized);
  const featureCollection = useWorkbenchStore((state) => state.featureCollection);
  const tasks = useWorkbenchStore((state) => state.tasks);
  const activeBasemapId = useWorkbenchStore((state) => state.activeBasemapId);
  const visibleLayerIds = useWorkbenchStore((state) => state.visibleLayerIds);
  const activeEditLayerId = useWorkbenchStore((state) => state.activeEditLayerId);
  const activeTool = useWorkbenchStore((state) => state.activeTool);
  const toolConfig = useWorkbenchStore((state) => state.toolConfig);
  const workbenchMode = useWorkbenchStore((state) => state.workbenchMode);
  const thematicSettings = useWorkbenchStore((state) => state.thematicSettings);
  const legendItems = useWorkbenchStore((state) => state.legendItems);
  const boundaryEditorSettings = useWorkbenchStore((state) => state.boundaryEditorSettings);
  const selectedFeatureIds = useWorkbenchStore((state) => state.selectedFeatureIds);
  const primarySelectedFeatureId = useWorkbenchStore((state) => state.primarySelectedFeatureId);
  const showDetailCards = useWorkbenchStore((state) => state.showDetailCards);
  const isLeftRailExpanded = useWorkbenchStore((state) => state.isLeftRailExpanded);
  const filters = useWorkbenchStore((state) => state.filters);
  const viewportBounds = useWorkbenchStore((state) => state.viewportBounds);

  function setStatusMessage(message: string): void {
    useWorkbenchStore.getState().setStatusMessage(message);
  }

  function pushUndoSnapshot(): void {
    useWorkbenchStore.getState().pushUndoSnapshot(buildUndoSnapshot());
  }

  function exportWorkspaceBackup(): void {
    const state = useWorkbenchStore.getState();
    const payload: WorkspaceBackupPayload = {
      kind: "operational-map-workspace-backup",
      schemaVersion: 1,
      appVersion: "v9",
      exportedAt: new Date().toISOString(),
      workspace: {
        featureCollection: state.featureCollection,
        tasks: state.tasks,
        activeTaskId: state.activeEditLayerId === baseLayerId ? null : state.activeEditLayerId,
        visibleLayerIds: state.visibleLayerIds,
        activeEditLayerId: state.activeEditLayerId,
        thematicSettings: state.thematicSettings,
        legendItems: state.legendItems,
        boundaryEditorSettings: state.boundaryEditorSettings,
      },
    };
    downloadTextFile(
      JSON.stringify(payload, null, 2),
      `operational-map-workspace-backup-${getExportTimestamp()}.json`,
    );
    setStatusMessage("已导出工作台备份。");
  }

  function exportFeatureCollectionGeoJson(): void {
    const state = useWorkbenchStore.getState();
    downloadTextFile(
      JSON.stringify(state.featureCollection, null, 2),
      `operational-map-markings-${getExportTimestamp()}.geojson`,
      "application/geo+json",
    );
    setStatusMessage("已导出 GeoJSON 标注文件。");
  }

  function importWorkspaceBackup(payload: WorkspaceBackupPayload): number {
    const current = useWorkbenchStore.getState();
    const incomingWorkspace = payload.workspace;
    const importedCollection = normalizeFeatureCollection(incomingWorkspace.featureCollection);
    const nextCollection = mergeFeatureCollections(
      current.featureCollection,
      importedCollection.features,
    );
    const nextTasks = mergeTasks(current.tasks, incomingWorkspace.tasks);
    const nextVisibleLayerIds = Array.from(
      new Set([
        ...current.visibleLayerIds,
        ...(incomingWorkspace.visibleLayerIds ?? []),
      ]),
    );
    const importedActiveLayer = incomingWorkspace.activeEditLayerId ?? incomingWorkspace.activeTaskId;

    pushUndoSnapshot();
    useWorkbenchStore.setState({
      featureCollection: nextCollection,
      tasks: nextTasks,
      visibleLayerIds: nextVisibleLayerIds.length > 0 ? nextVisibleLayerIds : [baseLayerId],
      activeEditLayerId:
        importedActiveLayer && nextVisibleLayerIds.includes(importedActiveLayer)
          ? importedActiveLayer
          : current.activeEditLayerId,
      thematicSettings: incomingWorkspace.thematicSettings ?? current.thematicSettings,
      legendItems: mergeLegendItems(current.legendItems, incomingWorkspace.legendItems),
      boundaryEditorSettings: incomingWorkspace.boundaryEditorSettings ?? current.boundaryEditorSettings,
      selectedFeatureIds: importedCollection.features.map((feature) => feature.properties.id),
      primarySelectedFeatureId: importedCollection.features[0]?.properties.id ?? null,
      statusMessage: `已导入备份，合并 ${importedCollection.features.length} 个对象。`,
    });
    return importedCollection.features.length;
  }

  function importGeoJsonFeatureCollection(payload: GeoJSON.FeatureCollection): number {
    const context = getScopedLayerContext();
    const importedFeatures = normalizeImportedGeoJsonFeatures(payload, context);
    if (importedFeatures.length === 0) {
      throw new Error("GeoJSON 中没有可导入的点、线或面对象。");
    }
    const current = useWorkbenchStore.getState();
    const nextCollection = mergeFeatureCollections(current.featureCollection, importedFeatures);
    pushUndoSnapshot();
    useWorkbenchStore.setState({
      featureCollection: nextCollection,
      selectedFeatureIds: importedFeatures.map((feature) => feature.properties.id),
      primarySelectedFeatureId: importedFeatures[0]?.properties.id ?? null,
      statusMessage: `已导入 GeoJSON，合并 ${importedFeatures.length} 个对象。`,
    });
    return importedFeatures.length;
  }

  async function importWorkspaceFile(file: File): Promise<void> {
    try {
      const text = await readFileAsText(file);
      const parsed = JSON.parse(text) as unknown;
      let importedCount = 0;
      if (isWorkspaceBackupPayload(parsed)) {
        importedCount = importWorkspaceBackup(parsed);
      } else if (isFeatureCollectionPayload(parsed)) {
        importedCount = importGeoJsonFeatureCollection(parsed);
      } else {
        throw new Error("导入文件必须是工作台备份 JSON 或 GeoJSON FeatureCollection。");
      }
      await syncPolygonEditSelection(
        useWorkbenchStore.getState().selectedFeatureIds.slice(0, importedCount),
      );
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "导入文件失败。");
    }
  }

  function waitForFrames(frameCount = 2): Promise<void> {
    return new Promise((resolve) => {
      const step = (remaining: number) => {
        if (remaining <= 0) {
          resolve();
          return;
        }
        requestAnimationFrame(() => step(remaining - 1));
      };
      step(frameCount);
    });
  }

  function waitForTimeout(timeoutMs: number): Promise<void> {
    return new Promise((resolve) => {
      window.setTimeout(resolve, timeoutMs);
    });
  }

  function clearCustomDrawState(): void {
    customDrawStateRef.current = {
      tool: null,
      anchorPoints: [],
      previewPoint: null,
    };
    setCustomDrawPreview([]);
  }

  function getActiveFeatureCollection(): BusinessFeatureCollection {
    if (!previewFeature) return featureCollection;
    return upsertFeature(featureCollection, previewFeature);
  }

  function setCustomDrawPreview(features: Array<GeoJSON.Feature<GeoJSON.Geometry>>): void {
    const map = mapBridgeRef.current?.map;
    const source = map?.getSource(CUSTOM_DRAW_PREVIEW_SOURCE_ID) as
      | maplibregl.GeoJSONSource
      | undefined;
    source?.setData({
      type: "FeatureCollection",
      features: features.map((feature) =>
        transformPreviewFeature(feature, (lngLat) => wgs84ToGcj02(lngLat[0], lngLat[1])),
      ),
    });
  }

  async function renderHighResolutionMapLayers(
    viewport: HTMLElement,
    bridge: MapBridge,
    snapshot: MapViewportSnapshot,
  ): Promise<LayerRenderResult | CompositeRenderResult> {
    const warnings: string[] = [];
    try {
      const basemapResult = await renderTencentHighResolutionBasemapCanvas(snapshot);
      const effectiveCollection = getActiveFeatureCollection();
      const viewState = getDefaultViewState();
      const displayCollection = buildDisplayLayerCollection(effectiveCollection, viewState);
      const pointCollection = buildPointDisplayCollection(effectiveCollection, viewState);
      const measurementCollection = buildMeasurementLabelCollection(effectiveCollection, viewState);
      const areaLabelCollection = buildAreaLabelCollection(effectiveCollection, viewState);
      const overlayCanvas = await renderProjectedAnnotationCanvas({
        bridge,
        snapshot,
        displayCollection,
        pointCollection,
        measurementCollection,
        areaLabelCollection,
      });
      warnings.push(
        `腾讯高清底图（分块渲染）已启用，按全屏当前视野生成底图（z${basemapResult.targetZoom}，${basemapResult.chunkCount} 个分块）。`,
      );
      return {
        kind: "layers",
        basemapCanvas: basemapResult.canvas,
        overlayCanvas,
        warnings,
        sourceLabel: "腾讯高清底图（分块渲染）",
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : "未知原因";
      warnings.push(
        `腾讯高清底图不可用，已改用当前屏幕真实视野导出；位置按全屏后的当前页面保持一致。原因：${reason}`,
      );
    }

    return {
      kind: "composite",
      canvas: await renderViewportToCanvas(viewport, snapshot),
      warnings,
      sourceLabel: "当前屏幕底图",
    };
  }

  function ensureCustomDrawPreviewLayers(): void {
    const map = mapBridgeRef.current?.map;
    if (!map) return;

    if (!map.getSource(CUSTOM_DRAW_PREVIEW_SOURCE_ID)) {
      map.addSource(CUSTOM_DRAW_PREVIEW_SOURCE_ID, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
    }

    if (!map.getLayer(CUSTOM_DRAW_PREVIEW_LINE_LAYER_ID)) {
      map.addLayer({
        id: CUSTOM_DRAW_PREVIEW_LINE_LAYER_ID,
        type: "line",
        source: CUSTOM_DRAW_PREVIEW_SOURCE_ID,
        filter: ["==", ["geometry-type"], "LineString"],
        paint: {
          "line-color": "#f97316",
          "line-width": 3,
          "line-dasharray": [1.2, 1.1],
          "line-opacity": 0.92,
        },
      });
    }

    if (!map.getLayer(CUSTOM_DRAW_PREVIEW_POINT_LAYER_ID)) {
      map.addLayer({
        id: CUSTOM_DRAW_PREVIEW_POINT_LAYER_ID,
        type: "circle",
        source: CUSTOM_DRAW_PREVIEW_SOURCE_ID,
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": 5,
          "circle-color": "#facc15",
          "circle-stroke-width": 1.5,
          "circle-stroke-color": "#091013",
        },
      });
    }
  }

  function buildArrowPreviewCoordinates(): [number, number][] {
    const current = customDrawStateRef.current;
    if (!current.tool || !isArrowTool(current.tool)) return [];

    if (
      (current.tool === "arrow_straight_single" || current.tool === "arrow_straight_double") &&
      current.anchorPoints.length === 1 &&
      current.previewPoint
    ) {
      return [current.anchorPoints[0], current.previewPoint];
    }

    if (
      (current.tool === "arrow_curve_single" || current.tool === "arrow_curve_double") &&
      current.anchorPoints.length === 2 &&
      current.previewPoint
    ) {
      return buildQuadraticCurveCoordinates(
        current.anchorPoints[0],
        current.anchorPoints[1],
        current.previewPoint,
      );
    }

    return [];
  }

  function refreshCustomDrawPreview(): void {
    const current = customDrawStateRef.current;
    if (!current.tool) {
      setCustomDrawPreview([]);
      return;
    }

    if (current.tool === "text_note" || current.tool === "number_label") {
      setCustomDrawPreview(
        current.previewPoint
          ? [
              {
                type: "Feature",
                geometry: { type: "Point", coordinates: current.previewPoint },
                properties: {},
              },
            ]
          : [],
      );
      return;
    }

    const points: Array<GeoJSON.Feature<GeoJSON.Geometry>> = current.anchorPoints.map(
      (coordinates) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates },
        properties: {},
      }),
    );
    if (current.previewPoint) {
      points.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: current.previewPoint },
        properties: {},
      });
    }

    const lineCoords = buildArrowPreviewCoordinates();
    if (lineCoords.length >= 2) {
      points.unshift({
        type: "Feature",
        geometry: { type: "LineString", coordinates: lineCoords },
        properties: {},
      });
    }

    setCustomDrawPreview(points);
  }

  async function commitFeatureMutation(
    feature: BusinessFeature,
    statusMessage?: string,
    captureUndo = true,
  ): Promise<void> {
    const nextFeature = applyDemoFeatureMetadata(feature);
    if (captureUndo) pushUndoSnapshot();
    useWorkbenchStore.setState((state) => {
      const nextCollection = upsertFeature(state.featureCollection, nextFeature);
      return {
        featureCollection: nextCollection,
        legendItems: syncNumberLegendItemsWithFeatures(state.legendItems, nextCollection),
        selectedFeatureIds: [nextFeature.properties.id],
        primarySelectedFeatureId: nextFeature.properties.id,
        statusMessage: statusMessage ?? `已更新：${nextFeature.properties.title}`,
      };
    });
    await syncPolygonEditSelection([nextFeature.properties.id]);
  }

  async function commitBoundarySegmentMutation(segmentFeature: BusinessFeature): Promise<void> {
    const parsed = parseBoundarySegmentEditId(segmentFeature.properties.id);
    if (!parsed || segmentFeature.geometry.type !== "LineString") return;

    const state = useWorkbenchStore.getState();
    const parent = getFeatureById(state.featureCollection, parsed.parentId);
    if (!parent || !isJurisdictionBoundaryFeature(parent) || isLockedManagedFeature(parent)) return;

    pushUndoSnapshot();
    let updatedParent = replaceBoundarySegment(
      parent,
      parsed.segmentId,
      segmentFeature.geometry.coordinates as [number, number][],
    );
    if (updatedParent.properties.id === JURISDICTION_COASTLINE_FEATURE_ID) {
      updatedParent = normalizeFeature({
        ...updatedParent,
        geometry: buildCoastlineGeometryFromSegments(getBoundarySegments(updatedParent)),
      });
    }

    let nextCollection = upsertFeature(state.featureCollection, applyDemoFeatureMetadata(updatedParent));
    const areaFeature = getFeatureById(nextCollection, JURISDICTION_AREA_FEATURE_ID);
    const coastlineFeature = getFeatureById(nextCollection, JURISDICTION_COASTLINE_FEATURE_ID);
    if (areaFeature && coastlineFeature) {
      const rebuiltCoastline = applyDemoFeatureMetadata(
        normalizeFeature({
          ...coastlineFeature,
          geometry: buildCoastlineGeometryFromSegments(getBoundarySegments(coastlineFeature)),
        }),
      );
      nextCollection = upsertFeature(nextCollection, rebuiltCoastline);
      const rebuiltArea = applyDemoFeatureMetadata(
        normalizeFeature({
          ...areaFeature,
          geometry: buildJurisdictionAreaGeometryFromSegments({
            landSegments: getBoundarySegments(areaFeature),
            coastlineSegments: getBoundarySegments(rebuiltCoastline),
            fallbackGeometry: areaFeature.geometry,
          }),
        }),
      );
      nextCollection = upsertFeature(nextCollection, rebuiltArea);
    }

    useWorkbenchStore.setState({
      featureCollection: nextCollection,
      selectedFeatureIds: [parent.properties.id],
      primarySelectedFeatureId: parent.properties.id,
      statusMessage: `已更新边界分段：${segmentFeature.properties.title}`,
    });
  }

  async function removeFeatureIds(
    ids: string[],
    statusMessage?: string,
    captureUndo = true,
  ): Promise<void> {
    const current = useWorkbenchStore.getState();
    const targets = getFeaturesByIds(current.featureCollection, ids);
    const removableTargets = targets.filter((feature) => !isLockedManagedFeature(feature));
    if (targets.length > 0 && removableTargets.length !== targets.length) {
      setStatusMessage("示例区域与路线长度为固定任务，不能删除。");
    }
    if (removableTargets.length === 0) return;
    if (targets.length === 0) return;
    if (captureUndo) pushUndoSnapshot();

    const removableIds = removableTargets.map((feature) => feature.properties.id);
    const nextSelectedIds = current.selectedFeatureIds.filter((id) => !removableIds.includes(id));
    useWorkbenchStore.setState({
      featureCollection: removeFeatures(current.featureCollection, removableIds),
      selectedFeatureIds: nextSelectedIds,
      primarySelectedFeatureId: nextSelectedIds[0] ?? null,
      statusMessage:
        statusMessage ??
        (removableTargets.length === 1
          ? `已删除：${removableTargets[0].properties.title}`
          : `已删除 ${removableTargets.length} 个对象。`),
    });

    const geoman = geomanRef.current;
    if (geoman) {
      await geoman.deleteFeatures(removableIds);
    }
    if (nextSelectedIds.length === 0) {
      mapBridgeRef.current?.ensureDragPanEnabled();
    }
    await syncPolygonEditSelection(nextSelectedIds);
  }

  function buildScopedProperties(
    category: FeatureCategory,
    preset: FeaturePreset,
  ): BusinessFeature["properties"] {
    const state = useWorkbenchStore.getState();
    const scope = getScopedLayerContext();
    const properties = createDefaultFeatureProperties(category, preset, scope.scope, scope.taskId);
    if (category === "flow_arrow") {
      properties.style.color = state.toolConfig.lineColor;
      properties.style.strokeColor = state.toolConfig.lineColor;
      properties.style.lineWidth = state.toolConfig.lineWidth;
    }
    return properties;
  }

  async function syncPolygonEditSelection(ids: string[]): Promise<void> {
    const geoman = geomanRef.current;
    const bridge = mapBridgeRef.current;
    if (!geoman || !bridge) return;

    const requestVersion = ++geomanSelectionSyncVersion.current;
    geomanSelectionSyncTask.current = geomanSelectionSyncTask.current.then(async () => {
      const currentGeoman = geomanRef.current;
      if (!currentGeoman) return;
      suppressGeomanSelectionEvents.current = true;

      try {
        await currentGeoman.stopPolygonEditSession();
        if (requestVersion !== geomanSelectionSyncVersion.current) return;

        bridge.clearAreaEditOverlay();

        const state = useWorkbenchStore.getState();
        if (state.activeTool !== "select") return;
        if (ids.length !== 1) return;

        const feature = getFeatureById(state.featureCollection, ids[0]);
        if (!feature) return;
        if (isLockedManagedFeature(feature)) return;
        if (
          feature.properties.category === "number_label" &&
          (feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon")
        ) {
          bridge.setPointDragTarget(feature);
        }

        if (isJurisdictionBoundaryFeature(feature)) {
          const segment = selectBoundarySegment(
            feature,
            state.boundaryEditorSettings.activeSegmentId,
          );
          if (!segment) return;
          await currentGeoman.startPolygonEditSession(
            bridge.toEditFeature(createBoundarySegmentEditFeature(feature, segment)),
          );
          return;
        }

        if (
          feature.geometry.type === "Point" &&
          (feature.properties.category === "number_label" ||
            feature.properties.category === "text_note")
        ) {
          bridge.setPointDragTarget(feature);
          return;
        }

        if (
          (feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon") &&
          feature.properties.style.preset === "polygon"
        ) {
          await currentGeoman.startPolygonEditSession(bridge.toEditFeature(feature));
          return;
        }

        if (feature.geometry.type === "LineString" || feature.geometry.type === "MultiLineString") {
          await currentGeoman.startPolygonEditSession(bridge.toEditFeature(feature));
          return;
        }

        if (
          feature.geometry.type === "Polygon" &&
          (feature.properties.style.preset === "rectangle" ||
            feature.properties.style.preset === "circle")
        ) {
          bridge.setCustomAreaTarget(feature);
          if (feature.properties.category === "number_label") {
            bridge.setPointDragTarget(feature);
          }
        }
      } finally {
        if (requestVersion === geomanSelectionSyncVersion.current) {
          queueMicrotask(() => {
            if (requestVersion === geomanSelectionSyncVersion.current) {
              suppressGeomanSelectionEvents.current = false;
            }
          });
        }
      }
    });

    await geomanSelectionSyncTask.current;
  }

  async function applySelection(ids: string[], statusMessage?: string): Promise<void> {
    const normalized = normalizeSelectionIds(ids);
    useWorkbenchStore.setState({
      selectedFeatureIds: normalized,
      primarySelectedFeatureId: normalized[0] ?? null,
      ...(statusMessage ? { statusMessage } : {}),
    });
    if (normalized.length === 0 && useWorkbenchStore.getState().activeTool === "select") {
      mapBridgeRef.current?.ensureDragPanEnabled();
    }
    await syncPolygonEditSelection(normalized);
  }

  function focusFeatureOnMap(feature: BusinessFeature): void {
    const bridge = mapBridgeRef.current;
    if (!bridge) return;
    const point = featureLngLat(feature);
    if (feature.geometry.type === "Point" && point) {
      bridge.flyTo(point, 13.6);
      return;
    }

    bridge.fitToCollection({
      type: "FeatureCollection",
      features: [feature],
    });
  }

  async function activateTool(tool: MapToolKey): Promise<void> {
    clearCustomDrawState();
    setPreviewFeature(null);
    useWorkbenchStore.setState((state) => ({
      activeTool: tool,
      toolConfig:
        tool === "point" && state.toolConfig.category === "number_label"
          ? { ...state.toolConfig, category: "target" }
          : state.toolConfig,
      ...(tool === "select" || tool === "box_select"
        ? {}
        : {
            selectedFeatureIds: [],
            primarySelectedFeatureId: null,
          }),
      statusMessage: buildStatusLabel(tool),
    }));

    if (tool !== "select") {
      await syncPolygonEditSelection([]);
      return;
    }

    mapBridgeRef.current?.ensureDragPanEnabled();
    await syncPolygonEditSelection(useWorkbenchStore.getState().selectedFeatureIds);
  }

  async function focusFeature(id: string, flyTo = true): Promise<void> {
    const state = useWorkbenchStore.getState();
    const feature = getFeatureById(state.featureCollection, id);
    if (!feature) return;
    if (state.activeTool !== "select") {
      await activateTool("select");
    }
    await applySelection([id], flyTo ? "已定位并选中对象。" : "已选中对象。");
    if (flyTo) focusFeatureOnMap(feature);
  }

  async function deleteSelected(): Promise<void> {
    const ids = useWorkbenchStore.getState().selectedFeatureIds;
    if (ids.length === 0) return;
    const features = getFeaturesByIds(useWorkbenchStore.getState().featureCollection, ids);
    if (features.some((feature) => isLockedManagedFeature(feature))) {
      setStatusMessage("示例区域与路线长度为固定任务，不能删除。");
      return;
    }
    const confirmed =
      window.confirm(ids.length === 1 ? "确认删除当前对象？" : `确认删除已选中的 ${ids.length} 个对象？`);
    if (!confirmed) return;
    await removeFeatureIds(ids);
  }

  async function saveFeature(id: string, values: SaveFeaturePayload): Promise<void> {
    const current = getFeatureById(useWorkbenchStore.getState().featureCollection, id);
    if (!current) return;
    if (isLockedManagedFeature(current)) {
      setStatusMessage("示例区域与路线长度为固定任务，不能编辑。");
      return;
    }
    const rewritten = rewriteFeatureProperties(current, values.title, values.desc, values.category);
    const next = normalizeFeature({
      ...rewritten,
      properties: {
        ...rewritten.properties,
        style: {
          ...rewritten.properties.style,
          ...values.stylePatch,
        },
      },
    });
    await commitFeatureMutation(next, `已保存：${next.properties.title}`);
  }

  async function uploadAttachments(featureId: string, files: File[]): Promise<void> {
    const current = getFeatureById(useWorkbenchStore.getState().featureCollection, featureId);
    if (!current) return;
    if (isLockedManagedFeature(current)) {
      setStatusMessage("固定任务暂不支持附件编辑。");
      return;
    }
    const attachmentIds = [...(current.properties.attachmentIds ?? [])];

    for (const file of files) {
      if (file.size > maxAttachmentSize) {
        setStatusMessage(`文件过大，已跳过：${file.name}`);
        continue;
      }
      const attachment: AttachmentRecord = {
        id: createAttachmentId(),
        featureId,
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        blob: file,
        createdAt: new Date().toISOString(),
      };
      await putAttachment(attachment);
      attachmentIds.push(attachment.id);
    }

    const next = normalizeFeature({
      ...current,
      properties: {
        ...current.properties,
        attachmentIds,
        updatedAt: new Date().toISOString(),
      },
    });
    await commitFeatureMutation(next, `附件已更新：${next.properties.title}`);
  }

  async function removeAttachment(featureId: string, attachmentId: string): Promise<void> {
    const current = getFeatureById(useWorkbenchStore.getState().featureCollection, featureId);
    if (!current) return;
    if (isLockedManagedFeature(current)) {
      setStatusMessage("固定任务暂不支持附件编辑。");
      return;
    }
    await deleteStoredAttachment(attachmentId);
    const next = normalizeFeature({
      ...current,
      properties: {
        ...current.properties,
        attachmentIds: (current.properties.attachmentIds ?? []).filter((id) => id !== attachmentId),
        updatedAt: new Date().toISOString(),
      },
    });
    await commitFeatureMutation(next, `已删除附件：${next.properties.title}`);
  }

  function coordinateFallback(lngLat: [number, number]): SearchResultItem {
    const title = `坐标 ${lngLat[0].toFixed(6)}, ${lngLat[1].toFixed(6)}`;
    return {
      id: `coord_${lngLat[0].toFixed(6)}_${lngLat[1].toFixed(6)}`,
      title,
      subtitle: "腾讯逆地理编码未返回地址，仍可按坐标定位。",
      label: title,
      lngLat,
      kind: "coordinate",
      source: "manual",
      needsConfirm: false,
    };
  }

  async function search(query: string): Promise<SearchResultItem[]> {
    const parsed = parseLngLatInput(query);
    if (parsed) {
      try {
        return [await reverseGeocodeFromWgs84(parsed)];
      } catch {
        return [coordinateFallback(parsed)];
      }
    }
    return searchLocationCandidates(query);
  }

  async function selectSearchResult(
    item: SearchResultItem,
    category: SearchPlacementCategory,
  ): Promise<void> {
    const state = useWorkbenchStore.getState();
    const placement = SEARCH_PLACEMENT_CONFIG[category];
    const scope = getScopedLayerContext();
    const properties = createDefaultFeatureProperties(
      placement.category,
      placement.preset,
      scope.scope,
      scope.taskId,
    );
    properties.title =
      placement.titleMode === "number"
        ? getNextNumberLabel(
            state.featureCollection,
            scope.scope === "task" ? scope.taskId : baseLayerId,
          )
        : item.title;
    properties.desc = item.subtitle || item.address || item.title;

    mapBridgeRef.current?.flyTo(item.lngLat, item.kind === "district" ? 11.8 : 13.4);

    const feature = normalizeFeature({
      type: "Feature",
      id: properties.id,
      geometry: { type: "Point", coordinates: item.lngLat },
      properties,
    });

    await commitFeatureMutation(
      feature,
      item.needsConfirm
        ? `已定位到候选结果：${item.title}，请注意结果可信度较低。`
        : "已根据搜索结果新增点位。",
    );
    await activateTool("select");
  }

  async function createTask(): Promise<void> {
    const state = useWorkbenchStore.getState();
    const suggestedName = `任务 ${state.tasks.length + 1}`;
    const nextName = window.prompt("输入任务名称", suggestedName)?.trim();
    if (!nextName) return;
    pushUndoSnapshot();

    const now = new Date().toISOString();
    const task: TaskLayer = {
      id: createTaskId(),
      name: nextName,
      createdAt: now,
      updatedAt: now,
    };

    useWorkbenchStore.setState((current) => ({
      tasks: [...current.tasks, task],
      visibleLayerIds: [task.id],
      activeEditLayerId: task.id,
      selectedFeatureIds: [],
      primarySelectedFeatureId: null,
      statusMessage: `已创建任务：${task.name}`,
    }));
    await syncPolygonEditSelection([]);
  }

  async function renameTask(taskId: string): Promise<void> {
    const currentTask = useWorkbenchStore.getState().tasks.find((task) => task.id === taskId);
    if (!currentTask) return;
    const nextName = window.prompt("重命名任务", currentTask.name)?.trim();
    if (!nextName || nextName === currentTask.name) return;
    pushUndoSnapshot();

    const updatedAt = new Date().toISOString();
    useWorkbenchStore.setState((state) => ({
      tasks: state.tasks.map((task) =>
        task.id === taskId ? { ...task, name: nextName, updatedAt } : task,
      ),
      statusMessage: `已重命名任务：${nextName}`,
    }));
  }

  async function deleteTask(taskId: string): Promise<void> {
    const state = useWorkbenchStore.getState();
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) return;
    if (task.name === TARGETED_V7_TASK_NAME) {
      setStatusMessage("示例区域与路线长度为固定任务，不能删除。");
      return;
    }
    const confirmed = window.confirm(`确认删除任务“${task.name}”？该任务下的对象会一并删除。`);
    if (!confirmed) return;
    pushUndoSnapshot();

    const removedIds = state.featureCollection.features
      .filter((feature) => resolveFeatureLayerId(feature) === taskId)
      .map((feature) => feature.properties.id);

    await removeFeatureIds(removedIds, `已删除任务：${task.name}`, false);
    useWorkbenchStore.setState((current) => {
      const nextVisible = current.visibleLayerIds.filter((id) => id !== taskId);
      const fallback = nextVisible.find((id) => id !== baseLayerId) ?? (nextVisible[0] ?? baseLayerId);
      return {
        tasks: current.tasks.filter((item) => item.id !== taskId),
        visibleLayerIds: nextVisible.length > 0 ? nextVisible : [baseLayerId],
        activeEditLayerId:
          current.activeEditLayerId === taskId ? fallback : current.activeEditLayerId,
        statusMessage: `已删除任务：${task.name}`,
      };
    });
  }

  function setLayerVisibility(layerId: string, visible: boolean): void {
    useWorkbenchStore.setState((state) => {
      const current = new Set(state.visibleLayerIds);
      if (visible) current.add(layerId);
      else current.delete(layerId);

      const nextVisible = current.size > 0 ? [...current] : [baseLayerId];
      const fallback = nextVisible.find((id) => id !== baseLayerId) ?? nextVisible[0] ?? baseLayerId;
      return {
        visibleLayerIds: nextVisible,
        activeEditLayerId: nextVisible.includes(state.activeEditLayerId)
          ? state.activeEditLayerId
          : fallback,
        statusMessage: visible
          ? `已显示 ${getTaskLabel(state.tasks, layerId)}。`
          : `已隐藏 ${getTaskLabel(state.tasks, layerId)}。`,
      };
    });
  }

  function setActiveEditLayer(layerId: string): void {
    useWorkbenchStore.setState((state) => ({
      activeEditLayerId: layerId,
      visibleLayerIds: state.visibleLayerIds.includes(layerId)
        ? state.visibleLayerIds
        : [...state.visibleLayerIds, layerId],
      statusMessage: `当前编辑图层：${getTaskLabel(state.tasks, layerId)}`,
    }));
  }

  function updateDetailCardOffset(featureId: string, offset: { x: number; y: number }): void {
    useWorkbenchStore.setState((state) => {
      const current = getFeatureById(state.featureCollection, featureId);
      if (!current) return {};
      return {
        featureCollection: upsertFeature(
          state.featureCollection,
          normalizeFeature({
            ...current,
            properties: {
              ...current.properties,
              detailCardOffset: {
                x: Math.round(offset.x),
                y: Math.round(offset.y),
              },
            },
          }),
        ),
      };
    });
  }

  async function setCategoryFilter(category: FeatureCategory, visible: boolean): Promise<void> {
    const state = useWorkbenchStore.getState();
    state.setCategoryFilter(category, visible);

    const nextSelectedIds = visible
      ? state.selectedFeatureIds
      : state.selectedFeatureIds.filter((id) => {
          const feature = getFeatureById(useWorkbenchStore.getState().featureCollection, id);
          return feature?.properties.category !== category;
        });

    useWorkbenchStore.setState({
      selectedFeatureIds: nextSelectedIds,
      primarySelectedFeatureId: nextSelectedIds[0] ?? null,
      statusMessage: `已${visible ? "显示" : "隐藏"} ${getCategoryLabel(category)}。`,
    });

    if (nextSelectedIds.length === 0) {
      mapBridgeRef.current?.ensureDragPanEnabled();
    }
    await syncPolygonEditSelection(nextSelectedIds);
  }

  async function setAllCategoryFilters(visible: boolean): Promise<void> {
    useWorkbenchStore.getState().setAllCategoryFilters(visible);
    const nextSelectedIds = visible ? useWorkbenchStore.getState().selectedFeatureIds : [];
    useWorkbenchStore.setState({
      selectedFeatureIds: nextSelectedIds,
      primarySelectedFeatureId: nextSelectedIds[0] ?? null,
      statusMessage: visible ? "已显示全部类别。" : "已隐藏全部类别。",
    });
    if (nextSelectedIds.length === 0) {
      mapBridgeRef.current?.ensureDragPanEnabled();
    }
    await syncPolygonEditSelection(nextSelectedIds);
  }

  async function toggleMapFullscreen(): Promise<void> {
    const viewport = mapViewportRef.current;
    if (!viewport) {
      setStatusMessage("当前没有可进入全屏的地图区域。");
      return;
    }

    try {
      if (document.fullscreenElement === viewport) {
        await document.exitFullscreen();
        return;
      }

      if (!viewport.requestFullscreen) {
        setStatusMessage("当前浏览器不支持地图区域全屏。");
        return;
      }

      await viewport.requestFullscreen();
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "切换全屏失败。");
    }
  }

  async function ensureFullscreenExportViewport(): Promise<void> {
    const viewport = mapViewportRef.current;
    const bridge = mapBridgeRef.current;
    if (!viewport || !bridge) {
      throw new Error("地图尚未就绪，无法导出。");
    }

    const center = bridge.getCenter();
    const zoom = bridge.getZoom();
    if (document.fullscreenElement !== viewport) {
      if (!viewport.requestFullscreen) {
        setStatusMessage("当前浏览器不支持地图区域全屏，继续导出当前地图区域。");
      } else {
        try {
          await viewport.requestFullscreen();
          await waitForFrames(3);
          bridge.resize();
          bridge.flyTo(center, zoom);
          await waitForTimeout(760);
        } catch {
          setStatusMessage("未能进入全屏，继续导出当前地图区域。");
        }
      }
    }

    bridge.resize();
    bridge.map.triggerRepaint();
    await waitForFrames(4);
    await waitForCaptureAssets(viewport);
    await waitForTimeout(900);
    bridge.resize();
    bridge.map.triggerRepaint();
    await waitForFrames(2);
  }

  async function waitForCaptureAssets(viewport: HTMLElement): Promise<void> {
    const images = Array.from(viewport.querySelectorAll("img")).filter(
      (image) => !image.closest("[data-capture-hidden='true']"),
    );
    await Promise.all(
      images.map(async (image) => {
        if (image.complete && image.naturalWidth > 0) {
          if (typeof image.decode === "function") {
            try {
              await image.decode();
            } catch {
              // ignore decode races for already-loaded assets
            }
          }
          return;
        }
        await new Promise<void>((resolve) => {
          const cleanup = () => {
            image.removeEventListener("load", handleDone);
            image.removeEventListener("error", handleDone);
            resolve();
          };
          const handleDone = () => cleanup();
          image.addEventListener("load", handleDone, { once: true });
          image.addEventListener("error", handleDone, { once: true });
        });
      }),
    );

    const videos = Array.from(viewport.querySelectorAll("video")).filter(
      (video) => !video.closest("[data-capture-hidden='true']"),
    );
    await Promise.all(
      videos.map(
        (video) =>
          new Promise<void>((resolve) => {
            if (video.readyState >= 2) {
              resolve();
              return;
            }
            const cleanup = () => {
              video.removeEventListener("loadeddata", handleDone);
              video.removeEventListener("error", handleDone);
              resolve();
            };
            const handleDone = () => cleanup();
            video.addEventListener("loadeddata", handleDone, { once: true });
            video.addEventListener("error", handleDone, { once: true });
          }),
      ),
    );
  }

  async function captureDomOverlayDataUrl(viewport: HTMLElement, pixelRatio: number): Promise<string> {
    return toPng(viewport, {
      backgroundColor: "transparent",
      cacheBust: true,
      pixelRatio,
      skipFonts: true,
      filter: (node) => {
        if (node instanceof HTMLCanvasElement) return false;
        if (!(node instanceof Element)) return true;
        if (node !== viewport && node.closest("[data-capture-hidden='true']")) return false;
        if (node !== viewport && node.closest(".map-tencent-base, .map-edit-overlay")) return false;
        return true;
      },
    });
  }

  async function renderCaptureCanvas(longEdge: number): Promise<CaptureRenderResult> {
    const viewport = mapViewportRef.current;
    const bridge = mapBridgeRef.current;
    if (!viewport || !bridge) {
      throw new Error("地图尚未就绪，无法导出。");
    }

    viewport.dataset.captureMode = "true";
    try {
      bridge.resize();
      bridge.map.triggerRepaint();
      await waitForFrames(2);
      await waitForCaptureAssets(viewport);
      await waitForFrames(1);
      const snapshot = getViewportSnapshot(viewport, bridge, longEdge);

      let layerResult: LayerRenderResult | CompositeRenderResult | null = null;
      try {
        layerResult = await renderHighResolutionMapLayers(viewport, bridge, snapshot);
      } catch {
        const fallbackCanvas = await renderViewportToCanvas(viewport, snapshot);
        return {
          canvas: fallbackCanvas,
          warnings: [
            "已改用当前屏幕真实视野导出；位置按全屏后的当前页面保持一致，底图清晰度受屏幕底图限制。",
          ],
          sourceLabel: "当前屏幕底图",
          longEdge: snapshot.longEdge,
        };
      }

      if (layerResult.kind === "composite") {
        return {
          canvas: layerResult.canvas,
          warnings: layerResult.warnings,
          sourceLabel: layerResult.sourceLabel,
          longEdge: snapshot.longEdge,
        };
      }

      const { basemapCanvas, overlayCanvas, warnings, sourceLabel } = layerResult;
      const { exportWidth, exportHeight, pixelRatio: overlayPixelRatio } = snapshot;

      const exportCanvas = document.createElement("canvas");
      exportCanvas.width = exportWidth;
      exportCanvas.height = exportHeight;
      const context = exportCanvas.getContext("2d");
      if (!context) {
        throw new Error("无法生成导出画布。");
      }

      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.clearRect(0, 0, exportWidth, exportHeight);
      context.drawImage(
        basemapCanvas,
        0,
        0,
        basemapCanvas.width,
        basemapCanvas.height,
        0,
        0,
        exportWidth,
        exportHeight,
      );
      context.drawImage(
        overlayCanvas,
        0,
        0,
        overlayCanvas.width,
        overlayCanvas.height,
        0,
        0,
        exportWidth,
        exportHeight,
      );

      const overlayLayerUrl = await captureDomOverlayDataUrl(viewport, overlayPixelRatio);
      const overlayImage = await loadImageFromUrl(overlayLayerUrl);
      context.drawImage(overlayImage, 0, 0, exportWidth, exportHeight);

      return {
        canvas: exportCanvas,
        warnings,
        sourceLabel,
        longEdge: snapshot.longEdge,
      };
    } finally {
      delete viewport.dataset.captureMode;
      requestAnimationFrame(() => {
        bridge.resize();
      });
    }
  }

  async function renderBestExport<T>(
    buildPayload: (result: CaptureRenderResult) => Promise<T>,
  ): Promise<{ result: CaptureRenderResult; payload: T; warnings: string[] }> {
    await ensureFullscreenExportViewport();
    const failedEdges: number[] = [];
    let lastError: unknown = null;

    for (const longEdge of EXPORT_LONG_EDGE_CANDIDATES) {
      try {
        const result = await renderCaptureCanvas(longEdge);
        const payload = await buildPayload(result);
        const warnings = [...result.warnings];
        if (failedEdges.length > 0) {
          warnings.unshift(
            `最高画质 ${failedEdges.join("、")}px 生成失败，已自动降级到 ${result.longEdge}px。`,
          );
        }
        return { result, payload, warnings };
      } catch (error) {
        failedEdges.push(longEdge);
        lastError = error;
        await waitForFrames(2);
      }
    }

    throw new Error(
      `最高画质导出失败：最低 7680px 也无法生成。${lastError instanceof Error ? lastError.message : ""}`,
    );
  }

  async function captureMapScreenshot(): Promise<void> {
    const fileName = `operational-map-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
    setIsCapturingScreenshot(true);
    try {
      const { result, payload: blob, warnings } = await renderBestExport((captureResult) =>
        canvasToPngBlob(captureResult.canvas),
      );
      downloadBlob(blob, fileName);
      setStatusMessage(
        `已导出 PNG：${result.canvas.width}×${result.canvas.height}，约 ${formatFileSize(blob.size)}，全屏当前视野，导出来源：${result.sourceLabel}。${warnings[0] ? ` ${warnings[0]}` : ""}`,
      );
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "地图截图失败。");
    } finally {
      setIsCapturingScreenshot(false);
    }
  }

  async function captureMapPdf(): Promise<void> {
    const fileName = `operational-map-${new Date().toISOString().replace(/[:.]/g, "-")}.pdf`;
    setIsCapturingScreenshot(true);
    try {
      const { result, payload: blob, warnings } = await renderBestExport(async (captureResult) => {
        const pdf = new jsPDF({
          orientation: "landscape",
          unit: "pt",
          format: "a4",
        });
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const margin = 20;
        const maxWidth = pageWidth - margin * 2;
        const maxHeight = pageHeight - margin * 2;
        const canvasRatio = captureResult.canvas.width / Math.max(captureResult.canvas.height, 1);
        const pageRatio = maxWidth / Math.max(maxHeight, 1);
        const renderWidth = canvasRatio > pageRatio ? maxWidth : maxHeight * canvasRatio;
        const renderHeight =
          canvasRatio > pageRatio ? maxWidth / Math.max(canvasRatio, 0.0001) : maxHeight;
        const offsetX = (pageWidth - renderWidth) / 2;
        const offsetY = (pageHeight - renderHeight) / 2;
        pdf.addImage(
          captureResult.canvas.toDataURL("image/png"),
          "PNG",
          offsetX,
          offsetY,
          renderWidth,
          renderHeight,
        );
        return pdf.output("blob") as Blob;
      });
      downloadBlob(blob, fileName);
      setStatusMessage(
        `已导出 PDF：来源 ${result.canvas.width}×${result.canvas.height}，约 ${formatFileSize(blob.size)}，全屏当前视野，导出来源：${result.sourceLabel}。${warnings[0] ? ` ${warnings[0]}` : ""}`,
      );
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "PDF 导出失败。");
    } finally {
      setIsCapturingScreenshot(false);
    }
  }

  async function undoLastOperation(): Promise<void> {
    const snapshot = useWorkbenchStore.getState().undoLastOperation();
    if (!snapshot) {
      setStatusMessage("当前没有可撤销的操作。");
      return;
    }
    clearCustomDrawState();
    setPreviewFeature(null);
    mapBridgeRef.current?.ensureDragPanEnabled();
    setStatusMessage("已撤销上一步操作。");
    const state = useWorkbenchStore.getState();
    await syncPolygonEditSelection(state.activeTool === "select" ? state.selectedFeatureIds : []);
  }

  function commitArrowFeature(tool: MapToolKey, coordinates: [number, number][]): Promise<void> {
    if (!isArrowTool(tool) || coordinates.length < 2) return Promise.resolve();
    const properties = buildScopedProperties("flow_arrow", "arrow_line");
    properties.style.arrowKind = getArrowKindForTool(tool) ?? "straight_single";
    properties.style.strokeColor = properties.style.strokeColor ?? properties.style.color;
    properties.style.lineWidth = useWorkbenchStore.getState().toolConfig.lineWidth;
    properties.title =
      tool === "arrow_straight_single"
        ? "单向流向"
        : tool === "arrow_straight_double"
          ? "双向流向"
          : tool === "arrow_curve_single"
            ? "单向曲线流向"
            : "双向曲线流向";

    const feature = normalizeFeature({
      type: "Feature",
      id: properties.id,
      geometry: { type: "LineString", coordinates },
      properties,
    });

    clearCustomDrawState();
    return commitFeatureMutation(feature, `已创建 ${properties.title}`).then(() => activateTool("select"));
  }

  function commitPointFeature(coordinates: [number, number]): Promise<void> {
    const state = useWorkbenchStore.getState();
    const category = state.toolConfig.category === "number_label" ? "target" : state.toolConfig.category;
    const properties = buildScopedProperties(category, "point");
    properties.title = getCategoryLabel(category);
    const feature = normalizeFeature({
      type: "Feature",
      id: properties.id,
      geometry: { type: "Point", coordinates },
      properties,
    });
    return commitFeatureMutation(feature, `已创建${properties.title}`).then(() => activateTool("select"));
  }

  function commitTextNoteFeature(coordinates: [number, number]): Promise<void> {
    const properties = buildScopedProperties("text_note", "text_note");
    properties.title = "文本说明";
    properties.style.textColor = properties.style.textColor ?? "#facc15";
    const feature = normalizeFeature({
      type: "Feature",
      id: properties.id,
      geometry: { type: "Point", coordinates },
      properties,
    });
    clearCustomDrawState();
    return commitFeatureMutation(feature, "已创建文本说明").then(() => activateTool("select"));
  }

  function commitNumberLabelFeature(coordinates: [number, number]): Promise<void> {
    const properties = buildScopedProperties("number_label", "text_note");
    const scope = getScopedLayerContext();
    properties.title = getNextNumberLabel(
      useWorkbenchStore.getState().featureCollection,
      scope.scope === "task" ? scope.taskId : baseLayerId,
    );
    properties.style.textColor = properties.style.textColor ?? NUMBER_LABEL_TEXT_COLOR;
    properties.style.textSize = properties.style.textSize ?? NUMBER_LABEL_TEXT_SIZE;
    properties.style.textHaloColor =
      properties.style.textHaloColor ?? NUMBER_LABEL_TEXT_HALO_COLOR;
    properties.style.textHaloWidth =
      properties.style.textHaloWidth ?? NUMBER_LABEL_TEXT_HALO_WIDTH;
    const feature = normalizeFeature({
      type: "Feature",
      id: properties.id,
      geometry: { type: "Point", coordinates },
      properties,
    });
    clearCustomDrawState();
    return commitFeatureMutation(feature, `已创建数字标注 ${properties.title}`).then(() =>
      activateTool("select"),
    );
  }

  async function handleCustomToolClick(lngLat: [number, number]): Promise<void> {
    const currentTool = useWorkbenchStore.getState().activeTool;
    if (currentTool === "point") {
      await commitPointFeature(lngLat);
      return;
    }

    if (currentTool === "text_note") {
      await commitTextNoteFeature(lngLat);
      return;
    }

    if (currentTool === "number_label") {
      await commitNumberLabelFeature(lngLat);
      return;
    }

    if (!isArrowTool(currentTool)) return;

    const current = customDrawStateRef.current;
    if (currentTool === "arrow_straight_single" || currentTool === "arrow_straight_double") {
      if (current.anchorPoints.length === 0) {
        customDrawStateRef.current = {
          tool: currentTool,
          anchorPoints: [lngLat],
          previewPoint: lngLat,
        };
        refreshCustomDrawPreview();
        setStatusMessage("已记录箭头起点，再次点击终点完成。");
        return;
      }
      await commitArrowFeature(currentTool, [current.anchorPoints[0], lngLat]);
      return;
    }

    if (current.anchorPoints.length === 0) {
      customDrawStateRef.current = {
        tool: currentTool,
        anchorPoints: [lngLat],
        previewPoint: lngLat,
      };
      refreshCustomDrawPreview();
      setStatusMessage("已记录曲线箭头起点，再次点击终点。");
      return;
    }

    if (current.anchorPoints.length === 1) {
      customDrawStateRef.current = {
        tool: currentTool,
        anchorPoints: [current.anchorPoints[0], lngLat],
        previewPoint: lngLat,
      };
      refreshCustomDrawPreview();
      setStatusMessage("已记录终点，移动鼠标并第三次点击确定弯曲方向。");
      return;
    }

    const [start, end] = current.anchorPoints;
    await commitArrowFeature(currentTool, buildQuadraticCurveCoordinates(start, end, lngLat));
  }

  useEffect(() => {
    const handleFullscreenChange = () => {
      const fullscreen = document.fullscreenElement === mapViewportRef.current;
      setIsMapFullscreen(fullscreen);
      requestAnimationFrame(() => {
        mapBridgeRef.current?.resize();
      });
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  useEffect(() => {
    if (!initialized || !mapContainerRef.current || mapBridgeRef.current) return;

    const bridge = createMap(mapContainerRef.current, useWorkbenchStore.getState().activeBasemapId);
    mapBridgeRef.current = bridge;
    setMapView(bridge);

    let mounted = true;
    let releaseViewportSubscription: () => void = () => {};
    let removeMapListeners: () => void = () => {};

    const handleViewportUpdate = () => {
      if (!mounted) return;
      const bounds = bridge.getBounds();
      if (!bounds) return;
      useWorkbenchStore.getState().setViewportBounds(bounds);
    };

    bridge.setFeatureSelectHandler((ids) => {
      if (suppressGeomanSelectionEvents.current) return;
      void applySelection(ids, ids.length > 1 ? `已选中 ${ids.length} 个对象。` : "已选中对象。");
    });
    bridge.setBlankClickHandler(() => {
      if (useWorkbenchStore.getState().activeTool !== "select") return;
      void applySelection([], "已取消选中。");
    });
    bridge.setCoordinateHandler((value) => {
      useWorkbenchStore.getState().setHoverCoordinates(value);
    });
    bridge.setRectangleTransformHandlers({
      onPreview: (feature) => {
        setPreviewFeature(feature);
      },
      onCommit: (feature) => {
        setPreviewFeature(null);
        void commitFeatureMutation(feature, "已更新范围对象。");
        bridge.ensureDragPanEnabled();
      },
      onCancel: () => {
        setPreviewFeature(null);
        bridge.ensureDragPanEnabled();
      },
    });
    bridge.setAreaDragHandlers({
      onPreview: (feature) => {
        setPreviewFeature(feature);
      },
      onCommit: (feature) => {
        setPreviewFeature(null);
        void commitFeatureMutation(feature, "已移动范围对象。");
        bridge.ensureDragPanEnabled();
      },
      onCancel: () => {
        setPreviewFeature(null);
        bridge.ensureDragPanEnabled();
      },
    });
    bridge.setPointDragHandlers({
      onPreview: (feature) => {
        setPreviewFeature(feature);
      },
      onCommit: (feature) => {
        setPreviewFeature(null);
        const message =
          feature.properties.category === "number_label" ? "已移动数字标注。" : "已移动文本说明。";
        void commitFeatureMutation(feature, message);
        bridge.ensureDragPanEnabled();
      },
      onCancel: () => {
        setPreviewFeature(null);
        bridge.ensureDragPanEnabled();
      },
    });

    void bridge.ready
      .then(async () => {
        if (!mounted) return;
        ensureCustomDrawPreviewLayers();
        releaseViewportSubscription = bridge.onViewportChange(handleViewportUpdate);
        handleViewportUpdate();

        bridge.setPrimaryPointerHandlers({
          onMove: (lngLat) => {
            const current = useWorkbenchStore.getState().activeTool;
            if (!isCustomDrawingTool(current)) return;
            customDrawStateRef.current.tool = current;
            customDrawStateRef.current.previewPoint = lngLat;
            refreshCustomDrawPreview();
          },
          onClick: (lngLat) => {
            const current = useWorkbenchStore.getState().activeTool;
            if (current !== "point" && !isCustomDrawingTool(current)) return;
            void handleCustomToolClick(lngLat);
          },
        });

        try {
          const geoman = await createGeomanController({
            map: bridge.map,
            getContext: () => {
              const state = useWorkbenchStore.getState();
              return {
                activeTool: state.activeTool,
                activeCategory: state.toolConfig.category,
                activeFlowColor: state.toolConfig.lineColor,
                activeLineWidth: state.toolConfig.lineWidth,
                boundarySnapEnabled: state.boundaryEditorSettings.snapEnabled,
                boundarySnapDistance: state.boundaryEditorSettings.snapDistance,
                activeTaskId:
                  state.activeEditLayerId === baseLayerId ? null : state.activeEditLayerId,
              };
            },
            onUpsertFeature: (feature) => {
              void (async () => {
                const currentTool = useWorkbenchStore.getState().activeTool;
                const storeFeature = ensureAutoNumberTitle(bridge.fromEditFeature(feature));
                if (parseBoundarySegmentEditId(storeFeature.properties.id)) {
                  await commitBoundarySegmentMutation(storeFeature);
                } else {
                  await commitFeatureMutation(storeFeature, `已更新：${storeFeature.properties.title}`);
                }
                if (currentTool !== "select" && currentTool !== "box_select") {
                  await activateTool("select");
                }
              })();
            },
            onRemoveFeature: (id) => {
              void removeFeatureIds([id]);
            },
            onSelectionChange: (ids) => {
              if (suppressGeomanSelectionEvents.current) return;
              void applySelection(ids);
            },
            onEditSessionStart: () => undefined,
            onEditSessionEnd: () => undefined,
            onDrawingSessionChange: (session) => {
              if (session.active && session.finishHint) {
                setStatusMessage(session.finishHint);
              }
            },
            onStatusMessage: (message) => {
              setStatusMessage(message);
            },
          });

          if (!mounted) {
            geoman.destroy();
            return;
          }

          geomanRef.current = geoman;
          setMapReady(true);
          await geoman.setActiveTool(useWorkbenchStore.getState().activeTool);
          await syncPolygonEditSelection(useWorkbenchStore.getState().selectedFeatureIds);
        } catch (error) {
          if (!mounted) return;
          setStatusMessage(error instanceof Error ? error.message : "标绘控制器初始化失败。");
        }
      })
      .catch((error) => {
        if (!mounted) return;
        setStatusMessage(error instanceof Error ? error.message : "腾讯地图初始化失败。");
      });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        clearCustomDrawState();
        setPreviewFeature(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      mounted = false;
      releaseViewportSubscription();
      removeMapListeners();
      window.removeEventListener("keydown", handleKeyDown);
      clearCustomDrawState();
      setPreviewFeature(null);
      geomanRef.current?.destroy();
      geomanRef.current = null;
      bridge.destroy();
      mapBridgeRef.current = null;
      setMapView(null);
      setMapReady(false);
    };
  }, [initialized]);

  useEffect(() => {
    if (!initialized) return;
    persistWorkbenchState(useWorkbenchStore.getState());
  }, [
    initialized,
    featureCollection,
    visibleLayerIds,
    activeEditLayerId,
    activeBasemapId,
    activeTool,
    toolConfig,
    tasks,
    workbenchMode,
    thematicSettings,
    legendItems,
    showDetailCards,
    isLeftRailExpanded,
    filters,
  ]);

  useEffect(() => {
    if (!mapReady) return;
    mapBridgeRef.current?.setBasemap(activeBasemapId);
  }, [activeBasemapId, mapReady]);

  useEffect(() => {
    const bridge = mapBridgeRef.current;
    if (!bridge || !mapReady) return;
    bridge.setEditOverlayActive(shouldActivateEditOverlay(useWorkbenchStore.getState()));
    const effectiveCollection = getActiveFeatureCollection();
    const viewState = getDefaultViewState();
    bridge.setDisplayData(buildDisplayLayerCollection(effectiveCollection, viewState));
    bridge.setPointData(buildPointDisplayCollection(effectiveCollection, viewState));
    bridge.setMeasurementData(buildMeasurementLabelCollection(effectiveCollection, viewState));
    bridge.setAreaLabelData(buildAreaLabelCollection(effectiveCollection, viewState));
    bridge.setSelectionEnabled(activeTool === "select" || activeTool === "box_select");
    bridge.setBoxSelectionEnabled(activeTool === "box_select");
  }, [
    mapReady,
    activeTool,
    featureCollection,
    visibleLayerIds,
    showDetailCards,
    selectedFeatureIds,
    filters,
    previewFeature,
  ]);

  useEffect(() => {
    if (!initialized || workbenchMode !== "thematic") return;
    const state = useWorkbenchStore.getState();
    useWorkbenchStore.setState({
      legendItems: syncNumberLegendItemsWithFeatures(
        state.legendItems,
        getViewportNumberLegendCollection(state),
      ),
    });
  }, [
    initialized,
    workbenchMode,
    featureCollection,
    visibleLayerIds,
    filters,
    viewportBounds,
  ]);

  useEffect(() => {
    const geoman = geomanRef.current;
    if (!geoman || !mapReady) return;
    void geoman.setActiveTool(activeTool);

    if (!isCustomDrawingTool(activeTool)) {
      clearCustomDrawState();
    }
  }, [activeTool, mapReady]);

  useEffect(() => {
    if (!mapReady) return;
    void syncPolygonEditSelection(selectedFeatureIds);
  }, [
    selectedFeatureIds,
    primarySelectedFeatureId,
    featureCollection,
    boundaryEditorSettings,
    mapReady,
  ]);

  useEffect(() => {
    if (!mapReady) return;
    mapBridgeRef.current?.resize();
  }, [isLeftRailExpanded, mapReady]);

  const detailCardCandidates = buildDetailCardCandidates(
    getActiveFeatureCollection(),
    getDefaultViewState(),
  );

  return {
    basemaps,
    mapContainerRef,
    mapViewportRef,
    mapReady,
    mapView,
    isMapFullscreen,
    isCapturingScreenshot,
    detailCardCandidates,
    activateTool,
    undoLastOperation,
    toggleMapFullscreen,
    captureMapScreenshot,
    captureMapPdf,
    exportWorkspaceBackup,
    exportFeatureCollectionGeoJson,
    importWorkspaceFile,
    focusFeature,
    deleteSelected,
    saveFeature,
    uploadAttachments,
    removeAttachment,
    createTask,
    renameTask,
    deleteTask,
    setLayerVisibility,
    setActiveEditLayer,
    setCategoryFilter,
    setAllCategoryFilters,
    search,
    selectSearchResult,
    updateDetailCardOffset,
    clearAllVisible() {
      const state = useWorkbenchStore.getState();
      const visibleIds = state.featureCollection.features
        .filter(
          (feature) =>
            isFeatureVisibleInWorkbench(feature, state.visibleLayerIds) &&
            !isLockedManagedFeature(feature),
        )
        .map((feature) => feature.properties.id);
      if (visibleIds.length === 0) return;
      const confirmed = window.confirm("确认清空当前可见图层中的全部对象？");
      if (!confirmed) return;
      void removeFeatureIds(visibleIds, "已清空当前可见图层。");
    },
    selectFeatureIds(ids: string[]) {
      void applySelection(ids);
    },
    clearSelection() {
      void applySelection([], "已取消选中。");
    },
    setFeatureCollectionEmpty() {
      clearCustomDrawState();
      setPreviewFeature(null);
      mapBridgeRef.current?.clearAreaEditOverlay();
      void geomanRef.current?.clearAll();
      useWorkbenchStore.setState({
        featureCollection: clearFeatureCollection(),
        selectedFeatureIds: [],
        primarySelectedFeatureId: null,
      });
    },
  };
}
