import { bbox } from "@turf/turf";
import { baseLayerId } from "../config/app";
import { getFeatureById } from "../map/featureStore";
import { getCategoryLabel } from "../map/featureStyles";
import type { BusinessFeature, BusinessFeatureCollection, TaskLayer } from "../types";
import type { WorkbenchState } from "./store";

export function resolveFeatureLayerId(feature: BusinessFeature): string {
  return feature.properties.scope === "task" ? feature.properties.taskId ?? "__orphan__" : baseLayerId;
}

export function isFeatureVisibleInWorkbench(
  feature: BusinessFeature,
  visibleLayerIds: string[],
): boolean {
  return visibleLayerIds.includes(resolveFeatureLayerId(feature));
}

export function getTaskLabel(tasks: TaskLayer[], layerId: string): string {
  if (layerId === baseLayerId) return "基础图层";
  return tasks.find((task) => task.id === layerId)?.name ?? "未命名任务";
}

export function featureIntersectsViewport(
  feature: BusinessFeature,
  bounds: [number, number, number, number] | null,
): boolean {
  if (!bounds) return true;
  const [west, south, east, north] = bounds;

  if (feature.geometry.type === "Point") {
    const [lng, lat] = feature.geometry.coordinates;
    return lng >= west && lng <= east && lat >= south && lat <= north;
  }

  const [minX, minY, maxX, maxY] = bbox(feature as never);
  return !(maxX < west || minX > east || maxY < south || minY > north);
}

export function getCurrentViewFeatures(state: WorkbenchState): BusinessFeature[] {
  return state.featureCollection.features
    .filter((feature) => isFeatureVisibleInWorkbench(feature, state.visibleLayerIds))
    .filter((feature) => state.filters[feature.properties.category] !== false)
    .filter((feature) => featureIntersectsViewport(feature, state.viewportBounds))
    .sort((left, right) => {
      const selectedDelta =
        Number(state.selectedFeatureIds.includes(right.properties.id)) -
        Number(state.selectedFeatureIds.includes(left.properties.id));
      if (selectedDelta !== 0) return selectedDelta;

      const updatedDelta =
        new Date(right.properties.updatedAt).getTime() -
        new Date(left.properties.updatedAt).getTime();
      if (updatedDelta !== 0) return updatedDelta;

      return left.properties.title.localeCompare(right.properties.title, "zh-CN");
    });
}

export function getSelectedFeatures(state: WorkbenchState): BusinessFeature[] {
  return state.selectedFeatureIds
    .map((id) => getFeatureById(state.featureCollection, id))
    .filter((feature): feature is BusinessFeature => Boolean(feature));
}

export function describeFeature(feature: BusinessFeature, tasks: TaskLayer[]): string {
  const scopeLabel =
    resolveFeatureLayerId(feature) === baseLayerId
      ? "基础图层"
      : `任务图层 · ${getTaskLabel(tasks, resolveFeatureLayerId(feature))}`;
  return `${getCategoryLabel(feature.properties.category)} · ${scopeLabel}`;
}

export function createSelectionSummary(features: BusinessFeature[], tasks: TaskLayer[]): string {
  if (features.length === 0) return "未选中对象";
  if (features.length === 1) return describeFeature(features[0], tasks);
  return `已选 ${features.length} 个对象`;
}
