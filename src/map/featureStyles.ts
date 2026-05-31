import { along, length } from "@turf/turf";
import type {
  AreaLabelCollection,
  BusinessFeature,
  BusinessFeatureCollection,
  DetailCardItem,
  DisplayLayerCollection,
  DisplayLayerFeature,
  DisplayPointCollection,
  DisplayPointFeature,
  FeatureCategory,
  MeasurementLabelCollection,
} from "../types";
import { basicUiSvgAdapter } from "../config/symbolAdapters";
import {
  createAreaCenterPoint,
  featureLngLat,
  isRiskCategory,
  measurementAnchorLngLat,
} from "../utils/geojson";
import { formatNumber } from "../utils/format";
import {
  MAP_AREA_NUMBER_LABEL_TEXT_HALO_WIDTH,
  MAP_NUMBER_LABEL_TEXT_HALO_WIDTH,
  NUMBER_LABEL_TEXT_COLOR,
  resolveAreaNumberLabelTextSize,
  resolveMapLabelHaloColor,
  resolveMapLabelHaloWidth,
  resolveNumberLabelTextColor,
  resolveNumberLabelTextSize,
} from "../config/numberLabelStyle";

const JURISDICTION_COASTLINE_FEATURE_ID = "feature_jurisdiction_coastline_line";

const CATEGORY_META: Record<
  FeatureCategory,
  { label: string; color: string; fillOpacity: number; lineWidth: number }
> = {
  target: { label: "目标", color: "#ef4444", fillOpacity: 0.16, lineWidth: 3.2 },
  own_unit: { label: "本单位", color: "#dc2626", fillOpacity: 0.16, lineWidth: 3.2 },
  support_unit: {
    label: "协作单位",
    color: "#3b82f6",
    fillOpacity: 0.16,
    lineWidth: 3.2,
  },
  dock: { label: "码头", color: "#f59e0b", fillOpacity: 0.18, lineWidth: 3.2 },
  risk_high: { label: "高风险地区", color: "#dc2626", fillOpacity: 0.28, lineWidth: 3.4 },
  risk_medium: { label: "中风险地区", color: "#ea580c", fillOpacity: 0.24, lineWidth: 3.2 },
  risk_low: { label: "低风险地区", color: "#ca8a04", fillOpacity: 0.22, lineWidth: 3 },
  flow_arrow: { label: "流向箭头", color: "#f97316", fillOpacity: 0, lineWidth: 3.6 },
  text_note: { label: "文本说明", color: "#facc15", fillOpacity: 0, lineWidth: 0 },
  number_label: { label: "数字标注", color: NUMBER_LABEL_TEXT_COLOR, fillOpacity: 0, lineWidth: 0 },
  measure_distance: { label: "测距结果", color: "#22d3ee", fillOpacity: 0.12, lineWidth: 3.4 },
  measure_area: { label: "测面积结果", color: "#14b8a6", fillOpacity: 0.18, lineWidth: 3.2 },
};

export const FILTERABLE_CATEGORIES: FeatureCategory[] = [
  "target",
  "own_unit",
  "support_unit",
  "dock",
  "risk_high",
  "risk_medium",
  "risk_low",
  "flow_arrow",
  "text_note",
  "number_label",
];

type FeatureVisibilityState = {
  activeBasemapId: string;
  showDetailCards: boolean;
  filters: Partial<Record<FeatureCategory, boolean>>;
  selectedFeatureIds: string[];
  primarySelectedFeatureId?: string | null;
  visibleLayerIds?: string[];
  activeTaskId?: string | null;
  showBaseLayer?: boolean;
};

function renderArrowHeadSvg(size = 44, selected = false): string {
  const stroke = selected ? "#ffffff" : "#fff7ed";
  const fill = selected ? "#fb923c" : "#f97316";
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <polygon points="${size * 0.22},${size * 0.24} ${size * 0.78},${size * 0.5} ${size * 0.22},${size * 0.76} ${size * 0.34},${size * 0.5}" fill="${fill}" stroke="${stroke}" stroke-width="${selected ? 3 : 2}" />
    </svg>
  `.trim();
}

function renderHiddenSvg(size = 24): string {
  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="1" fill="rgba(255,255,255,0)" />
    </svg>
  `.trim();
}

function resolvePointLabelLayout(
  feature: BusinessFeatureCollection["features"][number],
  kind: DisplayPointFeature["properties"]["kind"],
): Pick<
  DisplayPointFeature["properties"],
  "labelAnchor" | "labelOffsetX" | "labelOffsetY"
> {
  if (kind === "number_label") {
    return { labelAnchor: "center", labelOffsetX: 0, labelOffsetY: 0 };
  }

  if (kind === "text_note") {
    return { labelAnchor: "left", labelOffsetX: 0.8, labelOffsetY: 0 };
  }

  if (kind === "arrow_label") {
    return { labelAnchor: "bottom", labelOffsetX: 0, labelOffsetY: -0.8 };
  }

  if (feature.properties.category === "own_unit" && feature.geometry.type === "Point") {
    if (feature.properties.style.labelPlacement === "bottom") {
      return { labelAnchor: "top", labelOffsetX: 0, labelOffsetY: 1.25 };
    }
    return { labelAnchor: "left", labelOffsetX: 0.56, labelOffsetY: 0.05 };
  }

  return { labelAnchor: "top", labelOffsetX: 0, labelOffsetY: 1.8 };
}

export function getCategoryLabel(category: FeatureCategory): string {
  return CATEGORY_META[category].label;
}

export function getCategoryColor(category: FeatureCategory): string {
  return CATEGORY_META[category].color;
}

export function getCategoryIconId(category: FeatureCategory, selected = false): string {
  return `category-${category}-${selected ? "selected" : "normal"}`;
}

export function renderCategoryIconSvg(
  category: FeatureCategory,
  size = 30,
  selected = false,
  surface: "map" | "dark-ui" = "dark-ui",
): string {
  return basicUiSvgAdapter.render(category, {
    color: CATEGORY_META[category].color,
    size,
    selected,
    surface,
  });
}

export function getCategorySpriteDefinitions(size = 48): Array<{ id: string; svg: string }> {
  return [
    ...FILTERABLE_CATEGORIES.flatMap((category) => [
      {
        id: getCategoryIconId(category, false),
        svg: renderCategoryIconSvg(category, size, false, "map"),
      },
      {
        id: getCategoryIconId(category, true),
        svg: renderCategoryIconSvg(category, size, true, "map"),
      },
    ]),
    { id: "arrow-head", svg: renderArrowHeadSvg(size, false) },
    { id: "arrow-head-selected", svg: renderArrowHeadSvg(size, true) },
    { id: "arrow-head-hidden", svg: renderHiddenSvg(size) },
  ];
}

export function createCategoryIconElement(
  category: FeatureCategory,
  size = 22,
): HTMLSpanElement {
  const element = document.createElement("span");
  element.className = "category-icon";
  element.innerHTML = renderCategoryIconSvg(category, size, false);
  return element;
}

function isMeasurementCategory(category: FeatureCategory): boolean {
  return category === "measure_distance" || category === "measure_area";
}

export function isFeatureVisibleForState(
  feature: BusinessFeatureCollection["features"][number],
  state: FeatureVisibilityState,
): boolean {
  const visibleLayerIds = state.visibleLayerIds;
  if (Array.isArray(visibleLayerIds) && visibleLayerIds.length > 0) {
    const featureLayerId =
      feature.properties.scope === "task"
        ? feature.properties.taskId ?? "__hidden__"
        : "base";
    if (!visibleLayerIds.includes(featureLayerId)) return false;
  } else if (feature.properties.scope === "task") {
    if (!state.activeTaskId || feature.properties.taskId !== state.activeTaskId) return false;
  } else if (state.showBaseLayer === false) {
    return false;
  }

  if (
    !isMeasurementCategory(feature.properties.category) &&
    state.filters[feature.properties.category] === false
  ) {
    return false;
  }
  return true;
}

function isSelected(state: FeatureVisibilityState, id: string): boolean {
  return state.selectedFeatureIds.includes(id);
}

function formatMeasurementLabel(feature: DisplayLayerFeature["properties"]): string {
  const rows: string[] = [];
  const metrics = feature.metrics;

  if (typeof metrics?.distanceM === "number") {
    rows.push(
      metrics.distanceM >= 1000
        ? `距离 ${formatNumber(metrics.distanceM / 1000, 2)} 公里`
        : `距离 ${formatNumber(metrics.distanceM, 1)} 米`,
    );
  }

  if (typeof metrics?.areaM2 === "number") {
    rows.push(
      metrics.areaM2 >= 1000000
        ? `面积 ${formatNumber(metrics.areaM2 / 1000000, 2)} 平方公里`
        : `面积 ${formatNumber(metrics.areaM2, 1)} 平方米`,
    );
  }

  if (typeof metrics?.radiusM === "number") {
    rows.push(`半径 ${formatNumber(metrics.radiusM, 1)} 米`);
  }

  return rows.join("\n");
}

function getPolygonBounds(feature: BusinessFeatureCollection["features"][number]): {
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
} | null {
  if (feature.geometry.type !== "Polygon") return null;
  const [ring = []] = feature.geometry.coordinates;
  if (ring.length === 0) return null;

  const bounds = ring.reduce(
    (acc, [lng, lat]) => ({
      minLng: Math.min(acc.minLng, lng),
      maxLng: Math.max(acc.maxLng, lng),
      minLat: Math.min(acc.minLat, lat),
      maxLat: Math.max(acc.maxLat, lat),
    }),
    {
      minLng: ring[0][0],
      maxLng: ring[0][0],
      minLat: ring[0][1],
      maxLat: ring[0][1],
    },
  );

  return bounds;
}

function resolveAreaLabelPlacement(
  feature: BusinessFeatureCollection["features"][number],
): "center" | "below" | "right" {
  if (!isRiskCategory(feature.properties.category)) return "center";
  const bounds = getPolygonBounds(feature);
  if (!bounds) return "below";
  const lngSpan = Math.max(bounds.maxLng - bounds.minLng, 0.00001);
  const latSpan = Math.max(bounds.maxLat - bounds.minLat, 0.00001);
  return latSpan <= lngSpan * 0.42 ? "right" : "below";
}

function getLineBearing(start: [number, number], end: [number, number]): number {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  return (-Math.atan2(dy, dx) * 180) / Math.PI;
}

function buildArrowHeadFeatures(
  feature: BusinessFeatureCollection["features"][number],
  selected: boolean,
): DisplayPointFeature[] {
  if (feature.geometry.type !== "LineString") return [];
  const coords = feature.geometry.coordinates;
  if (coords.length < 2) return [];
  const arrowKind = feature.properties.style.arrowKind ?? "straight_single";
  if (arrowKind === "none") return [];
  const color = feature.properties.style.strokeColor ?? feature.properties.style.color ?? CATEGORY_META.flow_arrow.color;
  const points: DisplayPointFeature[] = [];

  const pushArrowHead = (id: string, from: [number, number], to: [number, number]) => {
    points.push({
      type: "Feature",
      id,
      geometry: { type: "Point", coordinates: to },
      properties: {
        id,
        parentId: feature.properties.id,
        category: "flow_arrow",
        kind: "arrow_head",
        iconId: selected ? "arrow-head-selected" : "arrow-head",
        iconScale: 0.84,
        haloColor: color,
        title: feature.properties.title,
        labelText: "",
        showLabel: false,
        selected,
        pulse: false,
        renderPriority: selected ? 19 : 14,
        rotation: getLineBearing(from, to),
        textColor: feature.properties.style.textColor,
        textSize: feature.properties.style.textSize,
        textHaloColor: feature.properties.style.textHaloColor,
        textHaloWidth: feature.properties.style.textHaloWidth,
      },
    });
  };

  pushArrowHead(
    `${feature.properties.id}__arrow_end`,
    coords[coords.length - 2] as [number, number],
    coords[coords.length - 1] as [number, number],
  );
  if (arrowKind.endsWith("double") && coords.length >= 2) {
    pushArrowHead(
      `${feature.properties.id}__arrow_start`,
      coords[1] as [number, number],
      coords[0] as [number, number],
    );
  }

  return points;
}

function buildArrowLabelFeature(
  feature: BusinessFeatureCollection["features"][number],
  selected: boolean,
): DisplayPointFeature | null {
  if (feature.geometry.type !== "LineString") return null;
  if (!feature.properties.title.trim()) return null;
  const lineLength = length(feature as any, { units: "kilometers" });
  const midpoint = lineLength > 0 ? along(feature as any, lineLength / 2, { units: "kilometers" }) : null;
  const coordinates = midpoint?.geometry.coordinates as [number, number] | undefined;
  if (!coordinates) return null;

  return {
    type: "Feature",
    id: `${feature.properties.id}__arrow_label`,
    geometry: { type: "Point", coordinates },
    properties: {
      id: `${feature.properties.id}__arrow_label`,
      parentId: feature.properties.id,
      category: "flow_arrow",
      kind: "arrow_label",
      iconId: "arrow-head-hidden",
      iconScale: 0,
      haloColor: feature.properties.style.strokeColor ?? feature.properties.style.color ?? CATEGORY_META.flow_arrow.color,
      title: feature.properties.title,
      labelText: feature.properties.title,
      showLabel: true,
      selected,
      pulse: false,
      renderPriority: selected ? 20 : 15,
      textColor: feature.properties.style.textColor,
      textSize: feature.properties.style.textSize,
      textHaloColor: resolveMapLabelHaloColor(),
      textHaloWidth: resolveMapLabelHaloWidth(feature.properties.style.textHaloWidth),
      ...resolvePointLabelLayout(feature, "arrow_label"),
    },
  };
}

function buildBoundarySegmentDisplayFeatures(
  feature: BusinessFeatureCollection["features"][number],
  selected: boolean,
): DisplayLayerFeature[] {
  const segments = feature.properties.boundarySegments?.filter(
    (segment) => segment.coordinates.length >= 2,
  );
  if (!segments?.length) return [];

  return segments.map((segment) => {
    const segmentColor = segment.kind === "coastline" ? "#facc15" : "#22d3ee";
    const lineWidth = selected ? (segment.kind === "coastline" ? 3.6 : 3.8) : segment.kind === "coastline" ? 2.8 : 3.1;
    return {
      type: "Feature",
      id: `${feature.properties.id}__boundary_segment_${segment.id}`,
      geometry: {
        type: "LineString",
        coordinates: segment.coordinates,
      },
      properties: {
        ...feature.properties,
        id: `${feature.properties.id}__boundary_segment_${segment.id}`,
        parentId: feature.properties.id,
        title: segment.label,
        style: {
          ...feature.properties.style,
          color: segmentColor,
          strokeColor: segmentColor,
          lineDash: [],
        },
        renderKind: "line",
        renderColor: segmentColor,
        renderFillColor: segmentColor,
        renderOpacity: 0,
        renderLineWidth: lineWidth,
        renderLineDashStyle: "solid",
        isSelected: selected,
      },
    };
  });
}

export function buildDisplayLayerCollection(
  collection: BusinessFeatureCollection,
  state: FeatureVisibilityState,
): DisplayLayerCollection {
  const features: DisplayLayerFeature[] = [];

  collection.features.forEach((feature) => {
    if (!isFeatureVisibleForState(feature, state)) return;
    if (
      feature.geometry.type !== "LineString" &&
      feature.geometry.type !== "MultiLineString" &&
      feature.geometry.type !== "Polygon" &&
      feature.geometry.type !== "MultiPolygon"
    ) {
      return;
    }

    const meta = CATEGORY_META[feature.properties.category];
    const selected = isSelected(state, feature.properties.id);
    const boundarySegmentFeatures = buildBoundarySegmentDisplayFeatures(feature, selected);
    const hasBoundarySegments = boundarySegmentFeatures.length > 0;
    const renderColor = feature.properties.style.strokeColor ?? feature.properties.style.color ?? meta.color;
    const renderFillColor = feature.properties.style.color ?? meta.color;
    const baseLineWidth = feature.properties.style.lineWidth ?? meta.lineWidth;
    const baseOpacity = feature.properties.style.fillOpacity ?? meta.fillOpacity;
    const renderLineWidth =
      hasBoundarySegments &&
      (feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon")
        ? 0
        : selected
          ? baseLineWidth + 1.2
          : baseLineWidth;
    const sourceParentId = (feature.properties as { parentId?: string }).parentId;
    const commonProperties = {
      ...feature.properties,
      renderColor,
      renderFillColor,
      renderOpacity:
        feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon"
          ? selected
            ? Math.min(baseOpacity + 0.12, 0.42)
            : baseOpacity
          : 0,
      renderLineWidth,
      renderLineDashStyle:
        feature.properties.id === JURISDICTION_COASTLINE_FEATURE_ID ||
        sourceParentId === JURISDICTION_COASTLINE_FEATURE_ID
          ? "solid"
          : Array.isArray(feature.properties.style.lineDash) && feature.properties.style.lineDash.length > 0
            ? "dashed"
            : "solid",
      isSelected: selected,
    } as const;

    if (feature.geometry.type === "MultiPolygon") {
      feature.geometry.coordinates.forEach((coordinates, index) => {
        features.push({
          type: "Feature",
          id: `${feature.properties.id}__polygon_${index + 1}`,
          geometry: { type: "Polygon", coordinates },
          properties: {
            ...commonProperties,
            id: `${feature.properties.id}__polygon_${index + 1}`,
            parentId: feature.properties.id,
            renderKind: "area",
          },
        });
      });
      features.push(...boundarySegmentFeatures);
      return;
    }

    if (hasBoundarySegments) {
      if (feature.geometry.type === "Polygon") {
        features.push({
          type: "Feature",
          id: feature.properties.id,
          geometry: feature.geometry,
          properties: {
            ...commonProperties,
            renderKind: "area",
          },
        });
      }
      features.push(...boundarySegmentFeatures);
      return;
    }

    if (feature.geometry.type === "MultiLineString") {
      feature.geometry.coordinates.forEach((coordinates, index) => {
        if (coordinates.length < 2) return;
        features.push({
          type: "Feature",
          id: `${feature.properties.id}__line_${index + 1}`,
          geometry: { type: "LineString", coordinates },
          properties: {
            ...commonProperties,
            id: `${feature.properties.id}__line_${index + 1}`,
            parentId: feature.properties.id,
            renderKind: "line",
          },
        });
      });
      return;
    }

    features.push({
      type: "Feature",
      id: feature.properties.id,
      geometry: feature.geometry,
      properties: {
        ...commonProperties,
        renderKind: feature.geometry.type === "Polygon" ? "area" : "line",
      },
    });
  });

  return {
    type: "FeatureCollection",
    features,
  };
}

export function buildPointDisplayCollection(
  collection: BusinessFeatureCollection,
  state: FeatureVisibilityState,
): DisplayPointCollection {
  const features: DisplayPointFeature[] = [];

  collection.features.forEach((feature) => {
    const category = feature.properties.category;
    if (!isFeatureVisibleForState(feature, state)) return;

    if (feature.geometry.type === "Point") {
      const selected = isSelected(state, feature.properties.id);
      const isTextNote = category === "text_note";
      const isNumberLabel = category === "number_label";
      const textColor = isNumberLabel
        ? resolveNumberLabelTextColor(feature.properties.style.textColor)
        : feature.properties.style.textColor;
      const textSize = isNumberLabel
        ? resolveNumberLabelTextSize(feature.properties.style.textSize)
        : feature.properties.style.textSize;
      const textHaloColor = resolveMapLabelHaloColor();
      const textHaloWidth = isNumberLabel
        ? resolveMapLabelHaloWidth(
            feature.properties.style.textHaloWidth,
            MAP_NUMBER_LABEL_TEXT_HALO_WIDTH,
          )
        : resolveMapLabelHaloWidth(feature.properties.style.textHaloWidth);
      const showBaseLabel = !state.showDetailCards && !isTextNote && !isNumberLabel;
      features.push({
        type: "Feature",
        id: feature.properties.id,
        geometry: feature.geometry,
        properties: {
          id: feature.properties.id,
          category,
          kind: isNumberLabel ? "number_label" : isTextNote ? "text_note" : "primary",
          parentId: undefined,
          iconId: getCategoryIconId(category, selected),
          iconScale: isNumberLabel ? 0.01 : isTextNote ? 0.9 : 1.16,
          haloColor: feature.properties.style.color ?? CATEGORY_META[category].color,
          title: feature.properties.title,
          labelText: feature.properties.title,
          showLabel:
            isNumberLabel || isTextNote
              ? Boolean(feature.properties.title.trim())
              : selected || showBaseLabel,
          selected,
          pulse:
            Boolean(feature.properties.style.pulse) &&
            (state.activeBasemapId === "dark" || isRiskCategory(category) || category === "own_unit"),
          renderPriority: isNumberLabel ? (selected ? 24 : 16) : selected ? 20 : 10,
          textColor,
          textSize,
          textHaloColor,
          textHaloWidth,
          ...resolvePointLabelLayout(
            feature,
            isNumberLabel ? "number_label" : isTextNote ? "text_note" : "primary",
          ),
        },
      });
      return;
    }

    if (feature.geometry.type === "LineString" && category === "flow_arrow") {
      const selected = isSelected(state, feature.properties.id);
      features.push(...buildArrowHeadFeatures(feature, selected));
      const labelFeature = buildArrowLabelFeature(feature, selected);
      if (labelFeature) features.push(labelFeature);
      return;
    }

    if ((feature.properties.style.textSize ?? 16) <= 0) {
      return;
    }

    const center = createAreaCenterPoint(feature);
    if (!center) return;

    const selected = isSelected(state, feature.properties.id);
    const isAreaNumberLabel = category === "number_label";
    const showCenterIcon = feature.properties.style.showCenterIcon !== false;
    if (isAreaNumberLabel) {
      features.push({
        type: "Feature",
        id: `${feature.properties.id}__area_number_label`,
        geometry: center.geometry as DisplayPointFeature["geometry"],
        properties: {
          id: `${feature.properties.id}__area_number_label`,
          parentId: feature.properties.id,
          category,
          kind: "number_label",
          iconId: getCategoryIconId(category, selected),
          iconScale: 0.01,
          haloColor: feature.properties.style.color ?? CATEGORY_META[category].color,
          title: feature.properties.title,
          labelText: feature.properties.title,
          showLabel: Boolean(feature.properties.title.trim()),
          selected,
          pulse: false,
          renderPriority: selected ? 24 : 16,
          textColor: resolveNumberLabelTextColor(feature.properties.style.textColor),
          textSize: resolveAreaNumberLabelTextSize(feature.properties.style.textSize),
          textHaloColor: resolveMapLabelHaloColor(),
          textHaloWidth: resolveMapLabelHaloWidth(
            feature.properties.style.textHaloWidth,
            MAP_AREA_NUMBER_LABEL_TEXT_HALO_WIDTH,
          ),
          ...resolvePointLabelLayout(feature, "number_label"),
        },
      });
      return;
    }

    features.push({
      type: "Feature",
      id: center.properties.id,
      geometry: center.geometry as DisplayPointFeature["geometry"],
      properties: {
        id: center.properties.id,
        parentId: feature.properties.id,
        category,
        kind: "area_center",
        iconId: getCategoryIconId(category, selected),
        iconScale: showCenterIcon ? 1.08 : 0.01,
        haloColor: feature.properties.style.color ?? CATEGORY_META[category].color,
        title: feature.properties.title,
        labelText: feature.properties.title,
        showLabel: selected,
        selected,
        pulse:
          feature.properties.category === "target" ||
          feature.properties.category === "own_unit" ||
          feature.properties.category === "dock" ||
          state.activeBasemapId === "dark" ||
          feature.properties.style.pulse === true,
        renderPriority: selected ? 18 : 9,
        textColor: feature.properties.style.textColor,
        textSize: feature.properties.style.textSize,
        textHaloColor: resolveMapLabelHaloColor(),
        textHaloWidth: resolveMapLabelHaloWidth(feature.properties.style.textHaloWidth),
        ...resolvePointLabelLayout(feature, "area_center"),
      },
    });
  });

  return {
    type: "FeatureCollection",
    features,
  };
}

export function buildMeasurementLabelCollection(
  collection: BusinessFeatureCollection,
  state: FeatureVisibilityState,
): MeasurementLabelCollection {
  if (state.selectedFeatureIds.length !== 1 || !state.primarySelectedFeatureId) {
    return { type: "FeatureCollection", features: [] };
  }

  const feature = collection.features.find(
    (item) => item.properties.id === state.primarySelectedFeatureId,
  );
  if (!feature || !isFeatureVisibleForState(feature, state)) {
    return { type: "FeatureCollection", features: [] };
  }

  if (feature.properties.category === "flow_arrow" || feature.properties.category === "text_note") {
    return { type: "FeatureCollection", features: [] };
  }

  if (
    feature.geometry.type !== "LineString" &&
    feature.geometry.type !== "MultiLineString" &&
    feature.geometry.type !== "Polygon" &&
    feature.geometry.type !== "MultiPolygon"
  ) {
    return { type: "FeatureCollection", features: [] };
  }

  if ((feature.properties.style.textSize ?? 16) <= 0) {
    return { type: "FeatureCollection", features: [] };
  }

  const labelText = formatMeasurementLabel(feature.properties as DisplayLayerFeature["properties"]);
  const anchor = measurementAnchorLngLat(feature);
  if (!labelText || !anchor) {
    return { type: "FeatureCollection", features: [] };
  }

  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        id: `${feature.properties.id}__measurement`,
        geometry: {
          type: "Point",
          coordinates: anchor,
        },
        properties: {
          id: `${feature.properties.id}__measurement`,
          labelText,
          accentColor: getCategoryColor(feature.properties.category),
        },
      },
    ],
  };
}

export function buildAreaLabelCollection(
  collection: BusinessFeatureCollection,
  state: FeatureVisibilityState,
): AreaLabelCollection {
  if (state.selectedFeatureIds.length > 1 || state.showDetailCards) {
    return { type: "FeatureCollection", features: [] };
  }

  const selectedId =
    state.selectedFeatureIds.length === 1 ? state.primarySelectedFeatureId : null;

  return {
    type: "FeatureCollection",
    features: collection.features
      .filter((feature) => {
        if (feature.geometry.type !== "Polygon" && feature.geometry.type !== "MultiPolygon") return false;
        if (!isFeatureVisibleForState(feature, state)) return false;
        if (feature.properties.category === "number_label") return false;
        if ((feature.properties.style.textSize ?? 16) <= 0) return false;
        if (!feature.properties.title.trim()) return false;
        return feature.properties.id !== selectedId;
      })
      .flatMap((feature) => {
        const anchor = featureLngLat(feature);
        if (!anchor) return [];
        return [
          {
            type: "Feature" as const,
            id: `${feature.properties.id}__area_label`,
            geometry: {
              type: "Point" as const,
              coordinates: anchor,
            },
            properties: {
              id: feature.properties.id,
              labelText: feature.properties.title,
              accentColor:
                feature.properties.style.textColor ??
                feature.properties.style.color ??
                CATEGORY_META[feature.properties.category].color,
              placement: resolveAreaLabelPlacement(feature),
            },
          },
        ];
      }),
  };
}

export function buildDetailCardCandidates(
  collection: BusinessFeatureCollection,
  state: FeatureVisibilityState,
): Array<Pick<DetailCardItem, "id" | "featureId" | "lngLat" | "title" | "desc" | "attachmentCount" | "accentColor" | "offset">> {
  if (!state.showDetailCards) return [];

  return collection.features
    .filter((feature) => {
      if (!isFeatureVisibleForState(feature, state)) return false;
      if (feature.properties.category === "flow_arrow" || feature.properties.category === "text_note") return false;
      if (feature.geometry.type === "LineString" || feature.geometry.type === "MultiLineString") return false;
      if (!feature.properties.title.trim() && !feature.properties.desc.trim()) return false;
      return true;
    })
    .flatMap((feature) => {
      const anchor = featureLngLat(feature);
      if (!anchor) return [];
      return [{
        id: `${feature.properties.id}__detail_card`,
        featureId: feature.properties.id,
        lngLat: anchor,
        title: feature.properties.title,
        desc: feature.properties.desc,
        attachmentCount: feature.properties.attachmentIds?.length ?? 0,
        accentColor:
          feature.properties.style.strokeColor ??
          feature.properties.style.color ??
          CATEGORY_META[feature.properties.category].color,
        offset:
          feature.properties.detailCardOffset ??
          (feature.geometry.type === "Point"
            ? { x: 22, y: -20 }
            : { x: 28, y: -18 }),
      }];
    });
}
