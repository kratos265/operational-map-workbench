import type {
  BusinessFeature,
  BusinessFeatureCollection,
  FeatureCategory,
  LegendItemConfig,
  ThematicSettings,
} from "../types";
import { baseLayerId } from "../config/app";
import {
  NUMBER_LABEL_TEXT_COLOR,
  NUMBER_LABEL_TEXT_HALO_COLOR,
  NUMBER_LABEL_TEXT_SIZE,
  resolveNumberLabelHaloColor,
  resolveNumberLabelTextColor,
  resolveNumberLabelTextSize,
} from "../config/numberLabelStyle";
import { getCategoryLabel } from "../map/featureStyles";

export const DEFAULT_THEMATIC_SETTINGS: ThematicSettings = {
  title: "专题示意图",
  subtitle: "",
  titleColor: "#f8fafc",
  subtitleColor: "#e2e8f0",
  titleHaloColor: "rgba(2, 6, 23, 0.82)",
  subtitleHaloColor: "rgba(2, 6, 23, 0.78)",
  showNorthArrow: false,
  showFrame: false,
  showLegend: true,
  legendCollapsed: false,
  exportScale: 2,
  legendTextColor: "#f8fafc",
  legendTextHaloColor: "rgba(2, 6, 23, 0.78)",
  legendTextSize: 15,
  legendItemGap: 12,
  legendMaxWidth: 22,
  legendAutoSize: true,
  titleLayout: {
    x: 4,
    y: 4,
    width: 40,
    align: "left",
  },
  titleTypography: {
    titleSize: 34,
    subtitleSize: 18,
    titleWeight: 700,
    subtitleWeight: 500,
  },
  legendLayout: {
    x: 72,
    y: 67,
    width: 24,
    height: 24,
  },
};

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, numeric));
}

function cloneDashPattern(pattern?: number[]): number[] | undefined {
  return Array.isArray(pattern) && pattern.length > 0 ? [...pattern] : undefined;
}

export function createLegendItemId(): string {
  if (crypto.randomUUID) return `legend_${crypto.randomUUID()}`;
  return `legend_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
}

export function normalizeThematicSettings(input?: Partial<ThematicSettings> | null): ThematicSettings {
  const titleLayout = input?.titleLayout;
  const titleTypography = input?.titleTypography;
  const legendLayout = input?.legendLayout;

  return {
    ...DEFAULT_THEMATIC_SETTINGS,
    ...input,
    titleColor: input?.titleColor ?? DEFAULT_THEMATIC_SETTINGS.titleColor,
    subtitleColor: input?.subtitleColor ?? DEFAULT_THEMATIC_SETTINGS.subtitleColor,
    titleHaloColor: input?.titleHaloColor ?? DEFAULT_THEMATIC_SETTINGS.titleHaloColor,
    subtitleHaloColor: input?.subtitleHaloColor ?? DEFAULT_THEMATIC_SETTINGS.subtitleHaloColor,
    showNorthArrow: Boolean(input?.showNorthArrow ?? DEFAULT_THEMATIC_SETTINGS.showNorthArrow),
    showFrame: Boolean(input?.showFrame ?? DEFAULT_THEMATIC_SETTINGS.showFrame),
    showLegend: Boolean(input?.showLegend ?? DEFAULT_THEMATIC_SETTINGS.showLegend),
    legendCollapsed: Boolean(input?.legendCollapsed ?? DEFAULT_THEMATIC_SETTINGS.legendCollapsed),
    exportScale: clampNumber(
      input?.exportScale,
      1,
      4,
      DEFAULT_THEMATIC_SETTINGS.exportScale,
    ),
    legendTextColor: input?.legendTextColor ?? DEFAULT_THEMATIC_SETTINGS.legendTextColor,
    legendTextHaloColor:
      input?.legendTextHaloColor ?? DEFAULT_THEMATIC_SETTINGS.legendTextHaloColor,
    legendTextSize: clampNumber(
      input?.legendTextSize,
      12,
      28,
      DEFAULT_THEMATIC_SETTINGS.legendTextSize,
    ),
    legendItemGap: clampNumber(
      input?.legendItemGap,
      4,
      28,
      DEFAULT_THEMATIC_SETTINGS.legendItemGap,
    ),
    legendMaxWidth: clampNumber(
      input?.legendMaxWidth,
      12,
      48,
      DEFAULT_THEMATIC_SETTINGS.legendMaxWidth,
    ),
    legendAutoSize: input?.legendAutoSize !== false,
    titleLayout: {
      x: clampNumber(titleLayout?.x, 0, 82, DEFAULT_THEMATIC_SETTINGS.titleLayout.x),
      y: clampNumber(titleLayout?.y, 0, 88, DEFAULT_THEMATIC_SETTINGS.titleLayout.y),
      width: clampNumber(titleLayout?.width, 16, 82, DEFAULT_THEMATIC_SETTINGS.titleLayout.width),
      align:
        titleLayout?.align === "center" || titleLayout?.align === "right"
          ? titleLayout.align
          : DEFAULT_THEMATIC_SETTINGS.titleLayout.align,
    },
    titleTypography: {
      titleSize: clampNumber(
        titleTypography?.titleSize,
        18,
        72,
        DEFAULT_THEMATIC_SETTINGS.titleTypography.titleSize,
      ),
      subtitleSize: clampNumber(
        titleTypography?.subtitleSize,
        12,
        40,
        DEFAULT_THEMATIC_SETTINGS.titleTypography.subtitleSize,
      ),
      titleWeight: clampNumber(
        titleTypography?.titleWeight,
        400,
        900,
        DEFAULT_THEMATIC_SETTINGS.titleTypography.titleWeight,
      ),
      subtitleWeight: clampNumber(
        titleTypography?.subtitleWeight,
        400,
        900,
        DEFAULT_THEMATIC_SETTINGS.titleTypography.subtitleWeight,
      ),
    },
    legendLayout: {
      x: clampNumber(legendLayout?.x, 0, 96, DEFAULT_THEMATIC_SETTINGS.legendLayout.x),
      y: clampNumber(legendLayout?.y, 0, 94, DEFAULT_THEMATIC_SETTINGS.legendLayout.y),
      width: clampNumber(
        legendLayout?.width,
        12,
        60,
        DEFAULT_THEMATIC_SETTINGS.legendLayout.width,
      ),
      height: clampNumber(
        legendLayout?.height,
        6,
        60,
        DEFAULT_THEMATIC_SETTINGS.legendLayout.height,
      ),
    },
  };
}

export function normalizeLegendItems(input?: LegendItemConfig[] | null): LegendItemConfig[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter((item): item is LegendItemConfig => Boolean(item && typeof item.id === "string" && typeof item.label === "string"))
    .map((item) => ({
      ...item,
      lineDash: cloneDashPattern(item.lineDash),
    }));
}

export function buildLegendTextHalo(color?: string | null): string | undefined {
  if (!color) return undefined;
  return [
    `0 1px 0 ${color}`,
    `0 -1px 0 ${color}`,
    `1px 0 0 ${color}`,
    `-1px 0 0 ${color}`,
    `0 0 6px ${color}`,
  ].join(", ");
}

export function resolveLegendItemLabelStyle(
  item: Pick<LegendItemConfig, "textColor" | "textHaloColor" | "textHaloEnabled">,
  settings: ThematicSettings,
): {
  color: string;
  textShadow?: string;
} {
  const haloColor =
    item.textHaloEnabled === false ? null : item.textHaloColor ?? settings.legendTextHaloColor;
  const textColor = item.textColor ?? settings.legendTextColor;
  return {
    color:
      item.textColor || item.textHaloColor
        ? resolveNumberLabelTextColor(textColor)
        : textColor,
    textShadow: buildLegendTextHalo(
      item.textColor || item.textHaloColor ? resolveNumberLabelHaloColor(haloColor ?? undefined) : haloColor,
    ),
  };
}

function isNumericLabel(value: string): boolean {
  return /^\d+$/.test(value.trim());
}

export function resolveNumberFeatureLayerId(feature: BusinessFeature): string {
  return feature.properties.scope === "task" ? feature.properties.taskId ?? "__orphan__" : baseLayerId;
}

export function isNumberLabelFeature(feature: BusinessFeature): boolean {
  return feature.properties.category === "number_label" && feature.properties.title.trim().length > 0;
}

function isBoundNumberLegendItem(item: LegendItemConfig): boolean {
  return item.type === "number" && typeof item.featureId === "string" && item.featureId.length > 0;
}

export function getNextNumberLabel(
  collection: BusinessFeatureCollection,
  layerId?: string | null,
): string {
  const maxValue = collection.features.reduce((currentMax, feature) => {
    if (
      feature.properties.category !== "number_label" &&
      !(feature.geometry.type === "Point" && feature.properties.category === "text_note")
    ) {
      return currentMax;
    }
    if (layerId && resolveNumberFeatureLayerId(feature) !== layerId) return currentMax;
    const text = feature.properties.title.trim();
    if (!isNumericLabel(text)) return currentMax;
    return Math.max(currentMax, Number(text));
  }, 0);

  return String(maxValue > 0 ? maxValue + 1 : 1);
}

function buildLegendLabel(feature: BusinessFeature): string {
  return (
    feature.properties.desc.trim() ||
    (feature.properties.category === "number_label"
      ? `编号 ${feature.properties.title.trim() || "1"}`
      : feature.properties.title.trim() || getCategoryLabel(feature.properties.category))
  );
}

export function createNumberLegendItemFromFeature(feature: BusinessFeature): LegendItemConfig {
  return {
    id: createLegendItemId(),
    type: "number",
    featureId: feature.properties.id,
    layerId: resolveNumberFeatureLayerId(feature),
    label: buildLegendLabel(feature),
    sampleText: feature.properties.title.trim() || "1",
    textColor: resolveNumberLabelTextColor(feature.properties.style.textColor),
    textSize: resolveNumberLabelTextSize(feature.properties.style.textSize),
    textHaloColor: resolveNumberLabelHaloColor(feature.properties.style.textHaloColor),
  };
}

function getNumberLegendSortValue(item: LegendItemConfig, feature?: BusinessFeature): number | null {
  const value = (item.sampleText ?? feature?.properties.title ?? "").trim();
  return /^\d+$/.test(value) ? Number(value) : null;
}

function sortBoundNumberLegendItems(
  items: LegendItemConfig[],
  featureById: Map<string, BusinessFeature>,
): LegendItemConfig[] {
  const sortedNumbers = items
    .filter(isBoundNumberLegendItem)
    .sort((left, right) => {
      const leftFeature = featureById.get(left.featureId!);
      const rightFeature = featureById.get(right.featureId!);
      const leftNumber = getNumberLegendSortValue(left, leftFeature);
      const rightNumber = getNumberLegendSortValue(right, rightFeature);
      if (leftNumber !== null && rightNumber !== null && leftNumber !== rightNumber) {
        return leftNumber - rightNumber;
      }
      if (leftNumber !== null && rightNumber === null) return -1;
      if (leftNumber === null && rightNumber !== null) return 1;
      return (left.label || left.sampleText || "").localeCompare(
        right.label || right.sampleText || "",
        "zh-CN",
      );
    });

  if (sortedNumbers.length <= 1) return items;

  const result: LegendItemConfig[] = [];
  let insertedNumbers = false;
  items.forEach((item) => {
    if (!isBoundNumberLegendItem(item)) {
      result.push(item);
      return;
    }
    if (!insertedNumbers) {
      result.push(...sortedNumbers);
      insertedNumbers = true;
    }
  });
  return result;
}

export function syncNumberLegendItemsWithFeatures(
  items: LegendItemConfig[],
  collection: BusinessFeatureCollection,
): LegendItemConfig[] {
  const numberFeatures = collection.features.filter(isNumberLabelFeature);
  const featureById = new Map(numberFeatures.map((feature) => [feature.properties.id, feature]));
  const boundFeatureIds = new Set<string>();
  const syncedItems = items
    .filter((item) => !isBoundNumberLegendItem(item) || featureById.has(item.featureId!))
    .map((item) => {
      if (!isBoundNumberLegendItem(item)) return item;
      const feature = featureById.get(item.featureId!);
      if (!feature) return item;
      boundFeatureIds.add(feature.properties.id);
      return {
        ...item,
        layerId: item.layerId ?? resolveNumberFeatureLayerId(feature),
        label: item.label || buildLegendLabel(feature),
        sampleText: item.sampleText ?? feature.properties.title,
        textColor: item.textColor ?? feature.properties.style.textColor,
        textSize: item.textSize ?? feature.properties.style.textSize,
        textHaloColor: item.textHaloColor ?? feature.properties.style.textHaloColor,
      };
    });

  numberFeatures.forEach((feature) => {
    if (!boundFeatureIds.has(feature.properties.id)) {
      syncedItems.push(createNumberLegendItemFromFeature(feature));
    }
  });

  return sortBoundNumberLegendItems(syncedItems, featureById);
}

export function applyBoundNumberLegendItemsToCollection(
  collection: BusinessFeatureCollection,
  items: LegendItemConfig[],
): BusinessFeatureCollection {
  const boundItems = new Map(
    items
      .filter(isBoundNumberLegendItem)
      .map((item) => [item.featureId!, item]),
  );
  if (boundItems.size === 0) return collection;

  return {
    ...collection,
    features: collection.features.map((feature) => {
      const item = boundItems.get(feature.properties.id);
      if (!item || !isNumberLabelFeature(feature)) return feature;
      const layerId = item.layerId ?? resolveNumberFeatureLayerId(feature);
      return {
        ...feature,
        properties: {
          ...feature.properties,
          title: typeof item.sampleText === "string" ? item.sampleText.trim() : feature.properties.title,
          desc: item.label,
          scope: layerId === baseLayerId ? "base" : "task",
          taskId: layerId === baseLayerId ? null : layerId,
          style: {
            ...feature.properties.style,
            textColor: item.textColor ?? feature.properties.style.textColor,
            textSize: item.textSize ?? feature.properties.style.textSize,
            textHaloColor: item.textHaloColor ?? feature.properties.style.textHaloColor,
          },
          updatedAt: new Date().toISOString(),
        },
      };
    }),
  };
}

export function renumberBoundNumberLegendItemsForLayer(
  items: LegendItemConfig[],
  collection: BusinessFeatureCollection,
  layerId: string | null | undefined,
): { items: LegendItemConfig[]; collection: BusinessFeatureCollection } {
  const featureById = new Map(collection.features.map((feature) => [feature.properties.id, feature]));
  let nextNumber = 1;
  const nextItems = items.map((item) => {
    if (!isBoundNumberLegendItem(item)) return item;
    const feature = featureById.get(item.featureId!);
    const itemLayerId = item.layerId ?? (feature ? resolveNumberFeatureLayerId(feature) : baseLayerId);
    if (layerId && itemLayerId !== layerId) return item;
    const sampleText = String(nextNumber++);
    return {
      ...item,
      layerId: itemLayerId,
      sampleText,
      label: /^编号\s*\d+$/.test(item.label.trim()) ? `编号 ${sampleText}` : item.label,
    };
  });
  return {
    items: nextItems,
    collection: applyBoundNumberLegendItemsToCollection(collection, nextItems),
  };
}

export function createLegendItemFromFeature(feature: BusinessFeature): LegendItemConfig {
  const common = {
    id: createLegendItemId(),
    featureId: feature.properties.id,
    layerId: resolveNumberFeatureLayerId(feature),
    category: feature.properties.category,
    label: buildLegendLabel(feature),
  };

  if (
    feature.properties.category === "number_label" ||
    (feature.geometry.type === "Point" &&
      feature.properties.category === "text_note" &&
      isNumericLabel(feature.properties.title))
  ) {
    return createNumberLegendItemFromFeature(feature);
  }

  if (feature.geometry.type === "LineString" || feature.geometry.type === "MultiLineString") {
    return {
      ...common,
      type: "line",
      strokeColor:
        feature.properties.style.strokeColor ??
        feature.properties.style.color ??
        "#f97316",
      lineWidth: feature.properties.style.lineWidth ?? 3.6,
      lineDash: cloneDashPattern(feature.properties.style.lineDash),
    };
  }

  if (feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon") {
    return {
      ...common,
      type: "area",
      strokeColor:
        feature.properties.style.strokeColor ??
        feature.properties.style.color ??
        "#ef4444",
      fillColor: feature.properties.style.color ?? "#ef4444",
      fillOpacity: feature.properties.style.fillOpacity ?? 0.18,
    };
  }

  return {
    ...common,
    type: "icon",
    category: feature.properties.category,
  };
}

export function createBaseLegendItem(
  categoryOrType: FeatureCategory | LegendItemConfig["type"],
): LegendItemConfig {
  if (categoryOrType === "number" || categoryOrType === "number_label") {
    return {
      id: createLegendItemId(),
      type: "number",
      label: "数字编号",
      sampleText: "1",
      textColor: NUMBER_LABEL_TEXT_COLOR,
      textSize: NUMBER_LABEL_TEXT_SIZE,
      textHaloColor: NUMBER_LABEL_TEXT_HALO_COLOR,
    };
  }

  if (categoryOrType === "line" || categoryOrType === "flow_arrow") {
    return {
      id: createLegendItemId(),
      type: "line",
      label: "线状说明",
      strokeColor: "#f97316",
      lineWidth: 3.6,
      lineDash: undefined,
    };
  }

  if (categoryOrType === "area") {
    return {
      id: createLegendItemId(),
      type: "area",
      label: "面区说明",
      strokeColor: "#3b82f6",
      fillColor: "#3b82f6",
      fillOpacity: 0.22,
    };
  }

  if (categoryOrType === "icon") {
    return {
      id: createLegendItemId(),
      type: "icon",
      label: getCategoryLabel("target"),
      category: "target",
    };
  }

  return {
    id: createLegendItemId(),
    type: "icon",
    label: getCategoryLabel(categoryOrType),
    category: categoryOrType,
  };
}
