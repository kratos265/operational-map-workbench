import type { BusinessFeatureCollection, FeatureCategory, LegendItemConfig } from "../types";
import { resolveFeatureLayerId } from "./helpers";
import {
  JURISDICTION_AREA_FEATURE_ID,
  JURISDICTION_COASTLINE_FEATURE_ID,
} from "./taskPresets";

function resolveFixedLegendFeatureId(item: LegendItemConfig): string | null {
  const label = item.label.trim();
  if (label.includes("示例路线")) {
    return JURISDICTION_COASTLINE_FEATURE_ID;
  }
  if (label === "示例区域" || label.includes("区域面积") || label.includes("陆地面积")) {
    return JURISDICTION_AREA_FEATURE_ID;
  }
  return null;
}

export function resolveLegendItemFeatureId(item: LegendItemConfig): string | null {
  return item.featureId ?? resolveFixedLegendFeatureId(item);
}

export function isLegendItemVisibleForWorkbench(
  item: LegendItemConfig,
  collection: BusinessFeatureCollection,
  visibleLayerIds: string[],
  filters: Partial<Record<FeatureCategory, boolean>>,
): boolean {
  if (item.layerId && !visibleLayerIds.includes(item.layerId)) return false;

  const featureId = resolveLegendItemFeatureId(item);
  if (!featureId) return true;

  const feature = collection.features.find((candidate) => candidate.properties.id === featureId);
  if (!feature) return false;
  if (!visibleLayerIds.includes(resolveFeatureLayerId(feature))) return false;
  return filters[feature.properties.category] !== false;
}
