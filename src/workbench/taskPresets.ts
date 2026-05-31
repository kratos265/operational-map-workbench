import type * as GeoJSON from "geojson";
import type {
  BusinessFeature,
  BoundarySegmentConfig,
  FeatureCategory,
  FeatureStyleConfig,
  LegendItemConfig,
  TaskLayer,
} from "../types";
import { formatNumber } from "../utils/format";
import {
  createDefaultFeatureProperties,
  createTaskId,
  normalizeFeature,
} from "../utils/geojson";
import {
  BOUNDARY_SEGMENT_IDS,
  buildCoastlineGeometryFromSegments,
  buildJurisdictionAreaGeometryFromSegments,
  createBoundarySegment,
} from "./boundarySegments";
import { createLegendItemId } from "./thematic";

export const TARGETED_V7_TASK_NAME = "示例区域与路线长度";
export const JURISDICTION_TASK_NAME = "示例区域边界";
export const JURISDICTION_FEATURE_PREFIX = "feature_jurisdiction_";
export const JURISDICTION_AREA_FEATURE_ID = `${JURISDICTION_FEATURE_PREFIX}land_area`;
export const JURISDICTION_COASTLINE_FEATURE_ID = `${JURISDICTION_FEATURE_PREFIX}coastline_line`;
export const JURISDICTION_LAND_BOUNDARY_FEATURE_ID = `${JURISDICTION_FEATURE_PREFIX}land_boundary`;
export const JURISDICTION_SEA_BOUNDARY_FEATURE_ID = JURISDICTION_COASTLINE_FEATURE_ID;

export const DEMO_AREA_FEATURE_ID = "feature_demo_area_v3";
export const DEMO_ROUTE_FEATURE_ID = "feature_demo_route_v3";

const LEGACY_MANAGED_IDS = new Set([
  DEMO_AREA_FEATURE_ID,
  DEMO_ROUTE_FEATURE_ID,
]);

const LAYER_PATHS = {
  area: "/layers/jurisdiction_area.geojson",
  landBoundary: "/layers/jurisdiction_land_boundary.geojson",
  coastline: "/layers/jurisdiction_coastline.geojson",
} as const;

const AREA_STYLE = {
  preset: "polygon",
  color: "#14b8a6",
  strokeColor: "#22d3ee",
  textColor: "#dcfdfa",
  fillOpacity: 0.04,
  lineWidth: 0,
  textSize: 0,
  pulse: false,
} satisfies Partial<FeatureStyleConfig>;

const COASTLINE_STYLE = {
  preset: "arrow_line",
  color: "#facc15",
  strokeColor: "#facc15",
  textColor: "#fff7ed",
  lineWidth: 2.8,
  lineDash: [],
  arrowKind: "none" as const,
  textSize: 0,
  pulse: false,
} satisfies Partial<FeatureStyleConfig>;

type JurisdictionKind = "area" | "coastline";

async function loadGeoJsonLayer(
  path: string,
): Promise<GeoJSON.FeatureCollection<GeoJSON.Geometry, Record<string, unknown>>> {
  const response = await fetch(path, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`无法加载示例区域 GeoJSON 图层：${path}`);
  }
  const parsed = (await response.json()) as GeoJSON.FeatureCollection<
    GeoJSON.Geometry,
    Record<string, unknown>
  >;
  if (!parsed || parsed.type !== "FeatureCollection" || !Array.isArray(parsed.features)) {
    throw new Error(`示例区域 GeoJSON 图层格式不正确：${path}`);
  }
  return parsed;
}

function createTaskLayer(taskId: string, timestamp: string): TaskLayer {
  return {
    id: taskId,
    name: JURISDICTION_TASK_NAME,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function getJurisdictionKindById(id: string | null | undefined): JurisdictionKind | null {
  if (id === JURISDICTION_AREA_FEATURE_ID) return "area";
  if (id === JURISDICTION_COASTLINE_FEATURE_ID) return "coastline";
  return null;
}

function metricTitle(kind: JurisdictionKind, value: number | undefined): string {
  const amount =
    typeof value === "number"
      ? formatNumber(kind === "area" ? value / 1_000_000 : value / 1_000, 2)
      : "-";
  return kind === "area"
    ? `示例区域 区域面积 ${amount} 平方公里`
    : `示例区域 示例路线 ${amount} 公里`;
}

function pickAreaGeometry(
  collection: GeoJSON.FeatureCollection<GeoJSON.Geometry, Record<string, unknown>>,
): GeoJSON.Polygon | GeoJSON.MultiPolygon {
  const geometries = collection.features
    .map((feature) => feature.geometry)
    .filter((geometry): geometry is GeoJSON.Polygon | GeoJSON.MultiPolygon =>
      Boolean(geometry && (geometry.type === "Polygon" || geometry.type === "MultiPolygon")),
    );
  const polygons = geometries.flatMap((geometry) =>
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates,
  );
  if (polygons.length === 0) {
    throw new Error("示例区域 GeoJSON 中没有 Polygon/MultiPolygon。");
  }
  return polygons.length === 1
    ? { type: "Polygon", coordinates: polygons[0] }
    : { type: "MultiPolygon", coordinates: polygons };
}

function pickLineGeometry(
  collection: GeoJSON.FeatureCollection<GeoJSON.Geometry, Record<string, unknown>>,
): GeoJSON.LineString | GeoJSON.MultiLineString {
  const lines = pickLineCoordinates(collection);
  if (lines.length === 0) {
    throw new Error("示例路线 GeoJSON 中没有 LineString/MultiLineString。");
  }
  return lines.length === 1
    ? { type: "LineString", coordinates: lines[0] }
    : { type: "MultiLineString", coordinates: lines };
}

function pickLineCoordinates(
  collection: GeoJSON.FeatureCollection<GeoJSON.Geometry, Record<string, unknown>>,
): [number, number][][] {
  const lines = collection.features.flatMap((feature) => {
    if (!feature.geometry) return [];
    if (feature.geometry.type === "LineString") return [feature.geometry.coordinates];
    if (feature.geometry.type === "MultiLineString") return feature.geometry.coordinates;
    return [];
  }).filter((coordinates) => coordinates.length >= 2);
  return lines as [number, number][][];
}

function createLandBoundarySegments(
  collection: GeoJSON.FeatureCollection<GeoJSON.Geometry, Record<string, unknown>>,
): BoundarySegmentConfig[] {
  const lines = pickLineCoordinates(collection);
  if (lines.length < 2) {
    throw new Error("示例区域边界 GeoJSON 至少需要示例和示例两段线。");
  }
  return [
    createBoundarySegment(BOUNDARY_SEGMENT_IDS.demoLandA, "示例区域线", "land", lines[0]),
    createBoundarySegment(BOUNDARY_SEGMENT_IDS.demoLandB, "示例区域线", "land", lines[1]),
  ];
}

function createCoastlineSegments(
  collection: GeoJSON.FeatureCollection<GeoJSON.Geometry, Record<string, unknown>>,
): BoundarySegmentConfig[] {
  const lines = pickLineCoordinates(collection);
  if (lines.length < 2) {
    throw new Error("示例路线 GeoJSON 至少需要示例和示例两段线。");
  }
  return [
    createBoundarySegment(BOUNDARY_SEGMENT_IDS.demoRouteB, "示例 B 路线", "coastline", lines[0]),
    createBoundarySegment(BOUNDARY_SEGMENT_IDS.demoRouteA, "示例路线", "coastline", lines[1]),
  ];
}

function createJurisdictionFeature(options: {
  id: string;
  title: string;
  desc: string;
  category: FeatureCategory;
  preset: FeatureStyleConfig["preset"];
  geometry: GeoJSON.Geometry;
  taskId: string;
  stylePatch: Partial<FeatureStyleConfig>;
  boundarySegments?: BoundarySegmentConfig[];
}): BusinessFeature {
  const properties = createDefaultFeatureProperties(
    options.category,
    options.preset,
    "task",
    options.taskId,
  );
  return applyDemoFeatureMetadata(
    normalizeFeature(
      {
        type: "Feature",
        id: options.id,
        geometry: options.geometry,
        properties: {
          ...properties,
          id: options.id,
          title: options.title,
          desc: options.desc,
          category: options.category,
          boundarySegments: options.boundarySegments,
          style: {
            ...properties.style,
            ...options.stylePatch,
          },
        },
      },
      options.category,
    ),
  );
}

function createLegendDefaults(): LegendItemConfig[] {
  return [
    {
      id: createLegendItemId(),
      type: "area",
      featureId: JURISDICTION_AREA_FEATURE_ID,
      category: "measure_area",
      label: "示例区域",
      strokeColor: AREA_STYLE.strokeColor,
      fillColor: AREA_STYLE.color,
      fillOpacity: AREA_STYLE.fillOpacity,
      lineWidth: AREA_STYLE.lineWidth,
    },
    {
      id: createLegendItemId(),
      type: "line",
      featureId: JURISDICTION_COASTLINE_FEATURE_ID,
      category: "flow_arrow",
      label: "示例路线",
      strokeColor: COASTLINE_STYLE.strokeColor,
      lineWidth: COASTLINE_STYLE.lineWidth,
      lineDash: [...(COASTLINE_STYLE.lineDash ?? [])],
    },
  ];
}

export function isJurisdictionBoundaryFeature(featureOrId: BusinessFeature | string): boolean {
  const id =
    typeof featureOrId === "string"
      ? featureOrId
      : featureOrId.properties.id ?? String(featureOrId.id ?? "");
  return id.startsWith(JURISDICTION_FEATURE_PREFIX);
}

export function isManagedDemoFeature(featureOrId: BusinessFeature | string): boolean {
  const id =
    typeof featureOrId === "string"
      ? featureOrId
      : featureOrId.properties.id ?? String(featureOrId.id ?? "");
  return LEGACY_MANAGED_IDS.has(id);
}

export function applyDemoFeatureMetadata(feature: BusinessFeature): BusinessFeature {
  const id = feature.properties.id ?? String(feature.id ?? "");
  const kind = getJurisdictionKindById(id);
  if (!kind) return feature;

  const stableId =
    kind === "area" ? JURISDICTION_AREA_FEATURE_ID : JURISDICTION_COASTLINE_FEATURE_ID;
  const category: FeatureCategory = kind === "area" ? "measure_area" : "flow_arrow";
  const stylePatch = kind === "area" ? AREA_STYLE : COASTLINE_STYLE;
  const normalized = normalizeFeature(
    {
      ...feature,
      id: stableId,
      properties: {
        ...feature.properties,
        id: stableId,
        category,
        style: {
          ...feature.properties.style,
          ...stylePatch,
        },
      },
    },
    category,
  );
  const metricValue =
    kind === "area"
      ? normalized.properties.metrics?.areaM2
      : normalized.properties.metrics?.distanceM;
  const title = metricTitle(kind, metricValue);
  return normalizeFeature(
    {
      ...normalized,
      id: stableId,
      properties: {
        ...normalized.properties,
        id: stableId,
        title,
        desc:
          kind === "area"
            ? "本地 GeoJSON 示例区域底稿。使用虚构坐标生成，可继续编辑校核。"
            : "本地 GeoJSON 路线/示例路线底稿。使用虚构坐标生成，不代表真实地点。",
        category,
        style: {
          ...normalized.properties.style,
          ...stylePatch,
        },
      },
    },
    category,
  );
}

export async function buildJurisdictionBoundaryPreset(): Promise<{
  task: TaskLayer;
  features: BusinessFeature[];
  legendDefaults: LegendItemConfig[];
}> {
  const taskId = createTaskId();
  const timestamp = new Date().toISOString();
  const [areaLayer, coastlineLayer, landBoundaryLayer] = await Promise.all([
    loadGeoJsonLayer(LAYER_PATHS.area),
    loadGeoJsonLayer(LAYER_PATHS.coastline),
    loadGeoJsonLayer(LAYER_PATHS.landBoundary),
  ]);
  const landSegments = createLandBoundarySegments(landBoundaryLayer);
  const coastlineSegments = createCoastlineSegments(coastlineLayer);
  const fallbackAreaGeometry = pickAreaGeometry(areaLayer);
  const areaGeometry = buildJurisdictionAreaGeometryFromSegments({
    landSegments,
    coastlineSegments,
    fallbackGeometry: fallbackAreaGeometry,
  });
  const coastlineGeometry = buildCoastlineGeometryFromSegments(coastlineSegments);

  const features = [
    createJurisdictionFeature({
      id: JURISDICTION_AREA_FEATURE_ID,
      title: "示例区域",
      desc: "本地 GeoJSON 示例区域底稿，可在本地修正后保存。",
      category: "measure_area",
      preset: "polygon",
      geometry: areaGeometry,
      taskId,
      stylePatch: AREA_STYLE,
      boundarySegments: landSegments,
    }),
    createJurisdictionFeature({
      id: JURISDICTION_COASTLINE_FEATURE_ID,
      title: "示例路线",
      desc: "本地 GeoJSON 路线/示例路线底稿，可在本地修正后保存。",
      category: "flow_arrow",
      preset: "arrow_line",
      geometry: coastlineGeometry,
      taskId,
      stylePatch: COASTLINE_STYLE,
      boundarySegments: coastlineSegments,
    }),
  ];

  return {
    task: createTaskLayer(taskId, timestamp),
    features,
    legendDefaults: createLegendDefaults(),
  };
}

export async function buildDemoBoundaryPreset(): Promise<{
  task: TaskLayer;
  features: BusinessFeature[];
  legendDefaults: LegendItemConfig[];
}> {
  return buildJurisdictionBoundaryPreset();
}
