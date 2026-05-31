import { along, area, bbox, centerOfMass, distance, length, transformRotate } from "@turf/turf";
import type {
  Feature,
  FeatureCollection,
  Geometry,
  LineString,
  MultiLineString,
  MultiPolygon,
  Point,
  Polygon,
} from "geojson";
import type {
  ArrowKind,
  BusinessFeature,
  BusinessLineFeature,
  BusinessFeatureCollection,
  BoundarySegmentConfig,
  FeatureCategory,
  FeatureStyleConfig,
  MapFeatureProperties,
} from "../types";
import {
  NUMBER_LABEL_TEXT_COLOR,
  NUMBER_LABEL_TEXT_HALO_COLOR,
  AREA_NUMBER_LABEL_TEXT_HALO_WIDTH,
  AREA_NUMBER_LABEL_TEXT_SIZE,
  NUMBER_LABEL_TEXT_HALO_WIDTH,
  NUMBER_LABEL_TEXT_SIZE,
} from "../config/numberLabelStyle";

const CATEGORY_LABELS: Record<FeatureCategory, string> = {
  target: "目标",
  own_unit: "本单位",
  support_unit: "协作单位",
  dock: "码头",
  risk_high: "高风险地区",
  risk_medium: "中风险地区",
  risk_low: "低风险地区",
  flow_arrow: "流向箭头",
  text_note: "文本说明",
  number_label: "数字标注",
  measure_distance: "测距结果",
  measure_area: "测面积结果",
};

function nowIso(): string {
  return new Date().toISOString();
}

function normalizePolygonRings(coordinates: Polygon["coordinates"]): Polygon["coordinates"] {
  return coordinates.map((ring) => {
    if (ring.length === 0) return ring;
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) return ring;
    return [...ring, [...first] as [number, number]];
  });
}

function normalizeGeometry(geometry: Geometry): Geometry {
  if (geometry.type === "Polygon") {
    return {
      ...geometry,
      coordinates: normalizePolygonRings(geometry.coordinates),
    };
  }

  if (geometry.type === "MultiPolygon") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((polygon) => normalizePolygonRings(polygon)),
    };
  }

  return geometry;
}

function isLineGeometry(geometry: Geometry): geometry is LineString | MultiLineString {
  return geometry.type === "LineString" || geometry.type === "MultiLineString";
}

function isAreaGeometry(geometry: Geometry): geometry is Polygon | MultiPolygon {
  return geometry.type === "Polygon" || geometry.type === "MultiPolygon";
}

function normalizeBoundarySegments(value: unknown): BoundarySegmentConfig[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const segments = value
    .map((item): BoundarySegmentConfig | null => {
      if (!item || typeof item !== "object") return null;
      const candidate = item as Partial<BoundarySegmentConfig>;
      if (typeof candidate.id !== "string" || typeof candidate.label !== "string") return null;
      if (candidate.kind !== "land" && candidate.kind !== "coastline") return null;
      if (!Array.isArray(candidate.coordinates) || candidate.coordinates.length < 2) return null;
      const coordinates = candidate.coordinates
        .map((point) =>
          Array.isArray(point) &&
          typeof point[0] === "number" &&
          typeof point[1] === "number"
            ? ([point[0], point[1]] as [number, number])
            : null,
        )
        .filter((point): point is [number, number] => Boolean(point));
      if (coordinates.length < 2) return null;
      return {
        id: candidate.id,
        label: candidate.label,
        kind: candidate.kind,
        coordinates,
      };
    })
    .filter((segment): segment is BoundarySegmentConfig => Boolean(segment));
  return segments.length > 0 ? segments : undefined;
}

function firstCoordinateFromGeometry(geometry: Geometry): [number, number] | null {
  if (geometry.type === "Point") {
    return [geometry.coordinates[0], geometry.coordinates[1]];
  }
  if (geometry.type === "LineString") {
    const first = geometry.coordinates[0];
    return first ? [first[0], first[1]] : null;
  }
  if (geometry.type === "MultiLineString") {
    const first = geometry.coordinates.find((line) => line.length > 0)?.[0];
    return first ? [first[0], first[1]] : null;
  }
  if (geometry.type === "Polygon") {
    const first = geometry.coordinates[0]?.[0];
    return first ? [first[0], first[1]] : null;
  }
  if (geometry.type === "MultiPolygon") {
    const first = geometry.coordinates.find((polygon) => polygon[0]?.length)?.[0]?.[0];
    return first ? [first[0], first[1]] : null;
  }
  return null;
}

function firstLineStringFeature(feature: BusinessFeature): Feature<LineString> | null {
  if (feature.geometry.type === "LineString") {
    return feature as Feature<LineString>;
  }
  if (feature.geometry.type === "MultiLineString") {
    const line = feature.geometry.coordinates.find((coordinates) => coordinates.length >= 2);
    if (!line) return null;
    return {
      type: "Feature",
      geometry: { type: "LineString", coordinates: line },
      properties: {},
    };
  }
  return null;
}

function measurementFeature(feature: BusinessFeature): Feature<Geometry> {
  return feature as unknown as Feature<Geometry>;
}

function geometryPresetForType(type: Geometry["type"]): FeatureStyleConfig["preset"] {
  if (type === "Point" || type === "MultiPoint") return "point";
  if (type === "LineString" || type === "MultiLineString") return "line";
  return "polygon";
}

export function createFeatureId(): string {
  if (crypto.randomUUID) return `feature_${crypto.randomUUID()}`;
  return `feature_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
}

export function isRiskCategory(category: FeatureCategory): boolean {
  return category === "risk_high" || category === "risk_medium" || category === "risk_low";
}

export function defaultStyleForCategory(
  category: FeatureCategory,
  preset?: FeatureStyleConfig["preset"],
): FeatureStyleConfig {
  if (category === "measure_distance") {
    return { preset: "measure_line", color: "#22d3ee", strokeColor: "#22d3ee", textColor: "#dffafe", textSize: 16, textHaloColor: "rgba(9, 15, 18, 0.94)", textHaloWidth: 1.4, lineWidth: 3.2, size: 1, pulse: false };
  }
  if (category === "measure_area") {
    return { preset: "measure_area", color: "#14b8a6", strokeColor: "#14b8a6", textColor: "#dcfdfa", textSize: 16, textHaloColor: "rgba(9, 15, 18, 0.94)", textHaloWidth: 1.4, lineWidth: 3.2, size: 1, fillOpacity: 0.18, pulse: false };
  }
  if (category === "flow_arrow") {
    return {
      preset: "arrow_line",
      color: "#f97316",
      strokeColor: "#f97316",
      textColor: "#fff7ed",
      textHaloColor: "rgba(9, 15, 18, 0.94)",
      textHaloWidth: 1.4,
      lineWidth: 3.4,
      arrowKind: "straight_single",
      pulse: false,
    };
  }
  if (category === "text_note") {
    return {
      preset: "text_note",
      color: "#facc15",
      textColor: "#fef3c7",
      textSize: 18,
      textHaloColor: "rgba(9, 15, 18, 0.94)",
      textHaloWidth: 1.6,
      size: 1,
      pulse: false,
    };
  }
  if (category === "number_label") {
    if (preset === "polygon" || preset === "circle" || preset === "rectangle") {
      return {
        preset,
        color: "#2563eb",
        strokeColor: "#7dd3fc",
        textColor: NUMBER_LABEL_TEXT_COLOR,
        textSize: AREA_NUMBER_LABEL_TEXT_SIZE,
        textHaloColor: NUMBER_LABEL_TEXT_HALO_COLOR,
        textHaloWidth: AREA_NUMBER_LABEL_TEXT_HALO_WIDTH,
        lineWidth: 3.2,
        fillOpacity: 0.16,
        size: 1,
        pulse: false,
      };
    }
    return {
      preset: "text_note",
      color: NUMBER_LABEL_TEXT_COLOR,
      textColor: NUMBER_LABEL_TEXT_COLOR,
      textSize: NUMBER_LABEL_TEXT_SIZE,
      textHaloColor: NUMBER_LABEL_TEXT_HALO_COLOR,
      textHaloWidth: NUMBER_LABEL_TEXT_HALO_WIDTH,
      size: 1,
      pulse: false,
    };
  }
  if (isRiskCategory(category)) {
    return {
      preset: preset ?? "polygon",
      color: "#dc2626",
      strokeColor: "#dc2626",
      textColor: "#fee2e2",
      textHaloColor: "rgba(9, 15, 18, 0.94)",
      textHaloWidth: 1.4,
      lineWidth: 3.2,
      fillOpacity: category === "risk_high" ? 0.28 : category === "risk_medium" ? 0.24 : 0.22,
      pulse: true,
    };
  }
  return {
    preset: preset ?? "point",
    color:
      category === "own_unit"
        ? "#dc2626"
        : category === "support_unit"
          ? "#3b82f6"
          : category === "dock"
            ? "#f59e0b"
            : "#ef4444",
    strokeColor:
      category === "own_unit"
        ? "#dc2626"
        : category === "support_unit"
          ? "#3b82f6"
          : category === "dock"
            ? "#f59e0b"
            : "#ef4444",
    textColor: "#f8fafc",
    textHaloColor: "rgba(9, 15, 18, 0.94)",
    textHaloWidth: 1.4,
    textSize: 16,
    lineWidth: 3,
    fillOpacity: 0.16,
    labelPlacement: category === "own_unit" ? "right" : undefined,
    pulse: category === "target" || category === "dock" || category === "own_unit",
  };
}

export function normalizeCategory(value: unknown): FeatureCategory {
  if (
    value === "target" ||
    value === "own_unit" ||
    value === "support_unit" ||
    value === "dock" ||
    value === "risk_high" ||
    value === "risk_medium" ||
    value === "risk_low" ||
    value === "flow_arrow" ||
    value === "text_note" ||
    value === "number_label" ||
    value === "measure_distance" ||
    value === "measure_area"
  ) {
    return value;
  }

  if (value === "person") return "target";
  if (value === "unit") return "support_unit";
  if (value === "risk") return "risk_high";
  return "target";
}

export function computeMetrics(feature: BusinessFeature): MapFeatureProperties["metrics"] {
  if (isLineGeometry(feature.geometry)) {
    return { distanceM: length(measurementFeature(feature), { units: "kilometers" }) * 1000 };
  }

  if (isAreaGeometry(feature.geometry)) {
    const areaM2 = area(measurementFeature(feature));
    const preset = feature.properties.style?.preset;
    const radiusM = preset === "circle" ? Math.sqrt(areaM2 / Math.PI) : undefined;
    return { areaM2, radiusM };
  }

  return {};
}

export function normalizeFeature(
  feature: BusinessFeature,
  categoryOverride?: FeatureCategory,
): BusinessFeature {
  const geometry = normalizeGeometry(feature.geometry);
  const existing = (feature.properties ?? {}) as Partial<MapFeatureProperties> & {
    name?: string;
    description?: string;
    desc?: string;
    title?: string;
    mediaIds?: string[];
  };
  const normalizedInputCategory = categoryOverride ?? normalizeCategory(existing.category);
  const category =
    isLineGeometry(geometry)
      ? normalizedInputCategory === "measure_distance" ||
        existing.style?.preset === "measure_line"
        ? "measure_distance"
        : normalizedInputCategory === "flow_arrow" ||
            existing.style?.preset === "arrow_line" ||
            (typeof existing.style?.arrowKind === "string" &&
              existing.style.arrowKind !== "none")
          ? "flow_arrow"
          : normalizedInputCategory
      : normalizedInputCategory;
  const createdAt = existing.createdAt ?? nowIso();
  const defaultStyle = defaultStyleForCategory(category, inferPreset(feature.geometry.type));
  const style = {
    ...defaultStyle,
    ...(existing.style ?? {}),
  };
  if (isLineGeometry(geometry) && category === "flow_arrow" && !style.arrowKind) {
    style.arrowKind = "none";
  }
  const normalized: BusinessFeature = {
    ...feature,
    geometry,
    id: existing.id ?? feature.id,
    properties: {
      id: String(existing.id ?? feature.id ?? createFeatureId()),
      title: String(existing.title ?? existing.name ?? CATEGORY_LABELS[category]),
      desc: String(existing.desc ?? existing.description ?? ""),
      category,
      symbolType: existing.symbolType === "milsymbol" ? "milsymbol" : "basic",
      style,
      metrics: computeMetrics({
        ...feature,
        geometry,
        properties: {
          id: String(existing.id ?? feature.id ?? createFeatureId()),
          title: String(existing.title ?? existing.name ?? CATEGORY_LABELS[category]),
          desc: String(existing.desc ?? existing.description ?? ""),
          category,
          symbolType: existing.symbolType === "milsymbol" ? "milsymbol" : "basic",
          style,
          attachmentIds:
            existing.attachmentIds ??
            existing.mediaIds?.filter(Boolean) ??
            [],
          scope: existing.scope === "task" ? "task" : "base",
          taskId: existing.taskId ?? null,
          createdAt,
          updatedAt: nowIso(),
        },
      }),
      attachmentIds:
        existing.attachmentIds ?? existing.mediaIds?.filter(Boolean) ?? [],
      detailCardOffset:
        existing.detailCardOffset &&
        typeof existing.detailCardOffset.x === "number" &&
        typeof existing.detailCardOffset.y === "number"
          ? { x: existing.detailCardOffset.x, y: existing.detailCardOffset.y }
          : undefined,
      numberLabelPosition:
        Array.isArray(existing.numberLabelPosition) &&
        existing.numberLabelPosition.length >= 2 &&
        typeof existing.numberLabelPosition[0] === "number" &&
        typeof existing.numberLabelPosition[1] === "number"
          ? [existing.numberLabelPosition[0], existing.numberLabelPosition[1]]
          : undefined,
      scope: existing.scope === "task" ? "task" : "base",
      taskId: existing.taskId ?? null,
      boundarySegments: normalizeBoundarySegments(existing.boundarySegments),
      createdAt,
      updatedAt: existing.updatedAt ?? nowIso(),
    },
  };

  normalized.id = normalized.properties.id;
  return normalized;
}

function inferPreset(type: Geometry["type"]): FeatureStyleConfig["preset"] {
  return geometryPresetForType(type);
}

export function normalizeFeatureCollection(input: unknown): BusinessFeatureCollection {
  if (Array.isArray(input)) {
    return {
      type: "FeatureCollection",
      features: input
        .filter((item): item is { lat: number; lng: number; name?: string; desc?: string; type?: string } =>
          Boolean(item && typeof item.lat === "number" && typeof item.lng === "number"),
        )
        .map((item) =>
          normalizeFeature({
            type: "Feature",
            id: createFeatureId(),
            geometry: {
              type: "Point",
              coordinates: [item.lng, item.lat],
            },
            properties: {
              id: createFeatureId(),
              title: item.name ?? "目标",
              desc: item.desc ?? "",
              category: normalizeCategory(item.type),
              symbolType: "basic",
              style: defaultStyleForCategory(normalizeCategory(item.type), "point"),
              attachmentIds: [],
              scope: "base",
              taskId: null,
              createdAt: nowIso(),
              updatedAt: nowIso(),
            },
          }),
        ),
    };
  }

  const candidate = input as BusinessFeatureCollection | null;
  if (!candidate || candidate.type !== "FeatureCollection" || !Array.isArray(candidate.features)) {
    return { type: "FeatureCollection", features: [] };
  }

  return {
    type: "FeatureCollection",
    features: candidate.features
      .filter(
        (feature): feature is BusinessFeature =>
          Boolean(
            feature &&
              feature.type === "Feature" &&
              feature.geometry &&
              (feature.geometry.type === "Point" ||
                feature.geometry.type === "LineString" ||
                feature.geometry.type === "MultiLineString" ||
                feature.geometry.type === "Polygon" ||
                feature.geometry.type === "MultiPolygon"),
          ),
      )
      .map((feature) => normalizeFeature(feature)),
  };
}

export function squareifyPolygonFeature(feature: BusinessFeature): BusinessFeature {
  if (feature.geometry.type !== "Polygon") return feature;

  const [minLng, minLat, maxLng, maxLat] = bbox(feature as FeatureCollection["features"][number]);
  const lngSpan = maxLng - minLng;
  const latSpan = maxLat - minLat;
  const size = Math.max(lngSpan, latSpan) || 0.0004;
  const cx = (minLng + maxLng) / 2;
  const cy = (minLat + maxLat) / 2;
  const half = size / 2;

  const square: Polygon = {
    type: "Polygon",
    coordinates: [[
      [cx - half, cy - half],
      [cx + half, cy - half],
      [cx + half, cy + half],
      [cx - half, cy + half],
      [cx - half, cy - half],
    ]],
  };

  const normalized = normalizeFeature({
    ...feature,
    geometry: square,
    properties: {
      ...feature.properties,
      style: { ...feature.properties.style, preset: "rectangle" },
      updatedAt: nowIso(),
    },
  });

  return normalized;
}

export function createAreaCenterPoint(feature: BusinessFeature): BusinessFeature | null {
  if (
    !isAreaGeometry(feature.geometry) ||
    feature.properties.category === "flow_arrow" ||
    feature.properties.category === "text_note" ||
    feature.properties.category === "measure_area" ||
    feature.properties.category === "measure_distance"
  ) {
    return null;
  }

  const center =
    feature.properties.category === "number_label" &&
    feature.properties.numberLabelPosition
      ? {
          type: "Feature" as const,
          geometry: {
            type: "Point" as const,
            coordinates: feature.properties.numberLabelPosition,
          },
          properties: {},
        }
      : centerOfMass(feature as FeatureCollection["features"][number]);
  return {
    type: "Feature",
    id: `${feature.properties.id}__area_center`,
    geometry: center.geometry as Point,
    properties: {
      ...feature.properties,
      id: `${feature.properties.id}__area_center`,
      title: `${feature.properties.title} 中心点`,
      style: {
        ...feature.properties.style,
        preset: "point",
        pulse: feature.properties.category === "target" || feature.properties.category === "dock",
      },
      updatedAt: feature.properties.updatedAt,
    },
  };
}

export function createRiskCenterPoint(feature: BusinessFeature): BusinessFeature | null {
  return createAreaCenterPoint(feature);
}

export function featureLngLat(feature: BusinessFeature): [number, number] | null {
  if (!isAreaGeometry(feature.geometry)) {
    return firstCoordinateFromGeometry(feature.geometry);
  }

  if (isAreaGeometry(feature.geometry)) {
    const center = centerOfMass(measurementFeature(feature));
    return [center.geometry.coordinates[0], center.geometry.coordinates[1]];
  }

  return null;
}

export function measurementAnchorLngLat(feature: BusinessFeature): [number, number] | null {
  if (isLineGeometry(feature.geometry)) {
    const lineFeature = firstLineStringFeature(feature);
    if (!lineFeature) return featureLngLat(feature);
    const totalLengthKm = length(lineFeature, {
      units: "kilometers",
    });
    if (totalLengthKm <= 0) return featureLngLat(feature);
    const midpoint = along(lineFeature, totalLengthKm / 2, {
      units: "kilometers",
    });
    return [midpoint.geometry.coordinates[0], midpoint.geometry.coordinates[1]];
  }

  if (isAreaGeometry(feature.geometry)) {
    const [minLng, , maxLng, maxLat] = bbox(measurementFeature(feature));
    return [(minLng + maxLng) / 2, maxLat];
  }

  return featureLngLat(feature);
}

export function rotatePolygonFeature(
  feature: BusinessFeature,
  angleDeg: number,
): BusinessFeature {
  if (feature.geometry.type !== "Polygon") return feature;
  const pivot = featureLngLat(feature);
  if (!pivot) return feature;

  const rotated = transformRotate(feature as FeatureCollection["features"][number], angleDeg, {
    pivot,
    mutate: false,
  }) as BusinessFeature;

  return normalizeFeature({
    ...feature,
    geometry: normalizeGeometry(rotated.geometry),
    properties: {
      ...feature.properties,
      updatedAt: nowIso(),
    },
  });
}

export function createDefaultFeatureProperties(
  category: FeatureCategory,
  preset: FeatureStyleConfig["preset"],
  scope: "base" | "task" = "base",
  taskId: string | null = null,
): MapFeatureProperties {
  const now = nowIso();
  return {
    id: createFeatureId(),
    title: CATEGORY_LABELS[category],
    desc: "",
    category,
    symbolType: "basic",
    style: defaultStyleForCategory(category, preset),
    metrics: {},
    attachmentIds: [],
    detailCardOffset: undefined,
    scope,
    taskId,
    createdAt: now,
    updatedAt: now,
  };
}

export function rewriteFeatureProperties(
  feature: BusinessFeature,
  title: string,
  desc: string,
  category: FeatureCategory,
): BusinessFeature {
  return normalizeFeature({
    ...feature,
    properties: {
      ...feature.properties,
      title,
      desc,
      category,
      style: {
        ...defaultStyleForCategory(category, feature.properties.style.preset),
        ...feature.properties.style,
      },
      updatedAt: nowIso(),
    },
  });
}

export function createTaskId(): string {
  return `task_${createFeatureId()}`;
}

export function buildQuadraticCurveCoordinates(
  start: [number, number],
  end: [number, number],
  control: [number, number],
  segments = 24,
): [number, number][] {
  const points: [number, number][] = [];
  for (let step = 0; step <= segments; step += 1) {
    const t = step / segments;
    const oneMinus = 1 - t;
    points.push([
      oneMinus * oneMinus * start[0] + 2 * oneMinus * t * control[0] + t * t * end[0],
      oneMinus * oneMinus * start[1] + 2 * oneMinus * t * control[1] + t * t * end[1],
    ]);
  }
  return points;
}

export function getArrowKindForTool(tool: string): ArrowKind | null {
  if (tool === "arrow_straight_single") return "straight_single";
  if (tool === "arrow_straight_double") return "straight_double";
  if (tool === "arrow_curve_single") return "curve_single";
  if (tool === "arrow_curve_double") return "curve_double";
  return null;
}

export function measureDistanceMeters(start: [number, number], end: [number, number]): number {
  return distance(start, end, { units: "kilometers" }) * 1000;
}
