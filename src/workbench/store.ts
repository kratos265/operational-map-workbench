import { create } from "zustand";
import { appTitle, baseLayerId } from "../config/app";
import type {
  BoundaryEditorSettings,
  BusinessFeatureCollection,
  FeatureCategory,
  LegendItemConfig,
  MapToolKey,
  TaskLayer,
  ThematicSettings,
  UndoSnapshot,
  WorkbenchMode,
} from "../types";
import { FILTERABLE_CATEGORIES } from "../map/featureStyles";
import {
  BUSINESS_CATEGORY_OPTIONS,
  LINE_COLOR_OPTIONS,
  LINE_WIDTH_OPTIONS,
  type DrawingCategory,
} from "./constants";
import {
  applyBoundNumberLegendItemsToCollection,
  DEFAULT_THEMATIC_SETTINGS,
  normalizeLegendItems,
  normalizeThematicSettings,
  renumberBoundNumberLegendItemsForLayer,
  syncNumberLegendItemsWithFeatures,
} from "./thematic";

export type RightPanelMode = "browse" | "detail" | "multi";
export type OverlayEditorTarget = "none" | "title" | "legend";

export const DEFAULT_BOUNDARY_EDITOR_SETTINGS: BoundaryEditorSettings = {
  locked: false,
  snapEnabled: true,
  snapDistance: 18,
  activeSegmentId: null,
};

export function normalizeBoundaryEditorSettings(
  value: Partial<BoundaryEditorSettings> | null | undefined,
): BoundaryEditorSettings {
  const rawDistance = Number(value?.snapDistance ?? DEFAULT_BOUNDARY_EDITOR_SETTINGS.snapDistance);
  return {
    locked: value?.locked ?? DEFAULT_BOUNDARY_EDITOR_SETTINGS.locked,
    snapEnabled: value?.snapEnabled ?? DEFAULT_BOUNDARY_EDITOR_SETTINGS.snapEnabled,
    snapDistance: Math.min(48, Math.max(4, Number.isFinite(rawDistance) ? Math.round(rawDistance) : 18)),
    activeSegmentId:
      typeof value?.activeSegmentId === "string" ? value.activeSegmentId : null,
  };
}

export interface WorkbenchState {
  initialized: boolean;
  appTitle: string;
  featureCollection: BusinessFeatureCollection;
  tasks: TaskLayer[];
  undoStack: UndoSnapshot[];
  visibleLayerIds: string[];
  activeEditLayerId: string;
  activeBasemapId: string;
  workbenchMode: WorkbenchMode;
  activeTool: MapToolKey;
  toolConfig: {
    category: DrawingCategory;
    lineColor: string;
    lineWidth: number;
  };
  thematicSettings: ThematicSettings;
  legendItems: LegendItemConfig[];
  boundaryEditorSettings: BoundaryEditorSettings;
  overlayEditorTarget: OverlayEditorTarget;
  showDetailCards: boolean;
  isLeftRailExpanded: boolean;
  selectedFeatureIds: string[];
  primarySelectedFeatureId: string | null;
  statusMessage: string;
  hoverCoordinates: [number, number] | null;
  viewportBounds: [number, number, number, number] | null;
  filters: Record<FeatureCategory, boolean>;
  setHydrated: (patch: Partial<WorkbenchState>) => void;
  setStatusMessage: (message: string) => void;
  setWorkbenchMode: (mode: WorkbenchMode) => void;
  setActiveTool: (tool: MapToolKey) => void;
  setToolCategory: (category: DrawingCategory) => void;
  setLineColor: (value: string) => void;
  setLineWidth: (value: number) => void;
  updateThematicSettings: (patch: Partial<ThematicSettings>) => void;
  setOverlayEditorTarget: (target: OverlayEditorTarget) => void;
  setLegendItems: (items: LegendItemConfig[]) => void;
  setBoundaryEditorSettings: (patch: Partial<BoundaryEditorSettings>) => void;
  upsertLegendItem: (item: LegendItemConfig) => void;
  removeLegendItem: (id: string) => void;
  moveLegendItem: (id: string, direction: "up" | "down") => void;
  moveLegendItemToIndex: (id: string, targetIndex: number) => void;
  syncNumberLegendItems: () => void;
  setSelectedFeatureIds: (ids: string[]) => void;
  clearSelection: () => void;
  setVisibleLayerIds: (ids: string[]) => void;
  setActiveEditLayerId: (id: string) => void;
  setActiveBasemapId: (id: string) => void;
  setShowDetailCards: (value: boolean) => void;
  setLeftRailExpanded: (value: boolean) => void;
  setHoverCoordinates: (value: [number, number] | null) => void;
  setViewportBounds: (value: [number, number, number, number] | null) => void;
  setCategoryFilter: (category: FeatureCategory, visible: boolean) => void;
  setAllCategoryFilters: (visible: boolean) => void;
  pushUndoSnapshot: (snapshot: UndoSnapshot) => void;
  undoLastOperation: () => UndoSnapshot | null;
  clearUndoStack: () => void;
}

const EMPTY_COLLECTION: BusinessFeatureCollection = {
  type: "FeatureCollection",
  features: [],
};

function createDefaultFilters(): Record<FeatureCategory, boolean> {
  return FILTERABLE_CATEGORIES.reduce(
    (acc, category) => ({ ...acc, [category]: true }),
    {
      measure_area: true,
      measure_distance: true,
    } as Record<FeatureCategory, boolean>,
  );
}

export const useWorkbenchStore = create<WorkbenchState>((set, get) => ({
  initialized: false,
  appTitle,
  featureCollection: EMPTY_COLLECTION,
  tasks: [],
  undoStack: [],
  visibleLayerIds: [baseLayerId],
  activeEditLayerId: baseLayerId,
  activeBasemapId: "street",
  workbenchMode: "standard",
  activeTool: "select",
  toolConfig: {
    category: BUSINESS_CATEGORY_OPTIONS[0].value,
    lineColor: LINE_COLOR_OPTIONS[0].value,
    lineWidth: LINE_WIDTH_OPTIONS[1].value,
  },
  thematicSettings: DEFAULT_THEMATIC_SETTINGS,
  legendItems: [],
  boundaryEditorSettings: DEFAULT_BOUNDARY_EDITOR_SETTINGS,
  overlayEditorTarget: "none",
  showDetailCards: false,
  isLeftRailExpanded: false,
  selectedFeatureIds: [],
  primarySelectedFeatureId: null,
  statusMessage: "系统就绪，可先搜索定位，或选择现有对象进行编辑。",
  hoverCoordinates: null,
  viewportBounds: null,
  filters: createDefaultFilters(),
  setHydrated: (patch) =>
    set((state) => ({
      ...state,
      ...patch,
      thematicSettings: normalizeThematicSettings(
        patch.thematicSettings ?? state.thematicSettings,
      ),
      legendItems: normalizeLegendItems(
        syncNumberLegendItemsWithFeatures(
          patch.legendItems ?? state.legendItems,
          patch.featureCollection ?? state.featureCollection,
        ),
      ),
      boundaryEditorSettings: normalizeBoundaryEditorSettings(
        patch.boundaryEditorSettings ?? state.boundaryEditorSettings,
      ),
      overlayEditorTarget: "none",
      undoStack: [],
      initialized: true,
    })),
  setStatusMessage: (statusMessage) => set({ statusMessage }),
  setWorkbenchMode: (workbenchMode) => set({ workbenchMode }),
  setActiveTool: (activeTool) => set({ activeTool }),
  setToolCategory: (category) =>
    set((state) => ({ toolConfig: { ...state.toolConfig, category } })),
  setLineColor: (lineColor) =>
    set((state) => ({ toolConfig: { ...state.toolConfig, lineColor } })),
  setLineWidth: (lineWidth) =>
    set((state) => ({ toolConfig: { ...state.toolConfig, lineWidth } })),
  updateThematicSettings: (patch) =>
    set((state) => ({
      thematicSettings: normalizeThematicSettings({
        ...state.thematicSettings,
        ...patch,
      }),
    })),
  setOverlayEditorTarget: (overlayEditorTarget) => set({ overlayEditorTarget }),
  setLegendItems: (legendItems) =>
    set((state) => {
      const nextLegendItems = normalizeLegendItems(legendItems);
      return {
        legendItems: nextLegendItems,
        featureCollection: applyBoundNumberLegendItemsToCollection(
          state.featureCollection,
          nextLegendItems,
        ),
      };
    }),
  setBoundaryEditorSettings: (patch) =>
    set((state) => ({
      boundaryEditorSettings: normalizeBoundaryEditorSettings({
        ...state.boundaryEditorSettings,
        ...patch,
      }),
    })),
  upsertLegendItem: (item) =>
    set((state) => {
      const index = state.legendItems.findIndex((legendItem) => legendItem.id === item.id);
      let legendItems: LegendItemConfig[];
      if (index === -1) {
        legendItems = [...state.legendItems, item];
      } else {
        legendItems = [...state.legendItems];
        legendItems[index] = item;
      }
      const normalizedLegendItems = normalizeLegendItems(legendItems);
      return {
        legendItems: normalizedLegendItems,
        featureCollection: applyBoundNumberLegendItemsToCollection(
          state.featureCollection,
          normalizedLegendItems,
        ),
      };
    }),
  removeLegendItem: (id) =>
    set((state) => ({
      legendItems: state.legendItems.filter((item) => item.id !== id),
    })),
  moveLegendItem: (id, direction) =>
    set((state) => {
      const index = state.legendItems.findIndex((item) => item.id === id);
      if (index === -1) return { legendItems: state.legendItems };
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= state.legendItems.length) {
        return { legendItems: state.legendItems };
      }
      const legendItems = [...state.legendItems];
      const [item] = legendItems.splice(index, 1);
      legendItems.splice(targetIndex, 0, item);
      const result =
        item.type === "number" && item.featureId
          ? renumberBoundNumberLegendItemsForLayer(
              legendItems,
              state.featureCollection,
              item.layerId,
            )
          : { items: legendItems, collection: state.featureCollection };
      return { legendItems: result.items, featureCollection: result.collection };
    }),
  moveLegendItemToIndex: (id, targetIndex) =>
    set((state) => {
      const index = state.legendItems.findIndex((item) => item.id === id);
      if (index === -1) return { legendItems: state.legendItems };
      const clampedTargetIndex = Math.min(
        state.legendItems.length - 1,
        Math.max(0, Math.round(targetIndex)),
      );
      if (index === clampedTargetIndex) return { legendItems: state.legendItems };
      const legendItems = [...state.legendItems];
      const [item] = legendItems.splice(index, 1);
      legendItems.splice(clampedTargetIndex, 0, item);
      const result =
        item.type === "number" && item.featureId
          ? renumberBoundNumberLegendItemsForLayer(
              legendItems,
              state.featureCollection,
              item.layerId,
            )
          : { items: legendItems, collection: state.featureCollection };
      return { legendItems: result.items, featureCollection: result.collection };
    }),
  syncNumberLegendItems: () =>
    set((state) => ({
      legendItems: normalizeLegendItems(
        syncNumberLegendItemsWithFeatures(state.legendItems, state.featureCollection),
      ),
    })),
  setSelectedFeatureIds: (ids) =>
    set({
      selectedFeatureIds: Array.from(new Set(ids)),
      primarySelectedFeatureId: ids[0] ?? null,
    }),
  clearSelection: () =>
    set({
      selectedFeatureIds: [],
      primarySelectedFeatureId: null,
    }),
  setVisibleLayerIds: (visibleLayerIds) => set({ visibleLayerIds }),
  setActiveEditLayerId: (activeEditLayerId) => set({ activeEditLayerId }),
  setActiveBasemapId: (activeBasemapId) => set({ activeBasemapId }),
  setShowDetailCards: (showDetailCards) => set({ showDetailCards }),
  setLeftRailExpanded: (isLeftRailExpanded) => set({ isLeftRailExpanded }),
  setHoverCoordinates: (hoverCoordinates) => set({ hoverCoordinates }),
  setViewportBounds: (viewportBounds) => set({ viewportBounds }),
  setCategoryFilter: (category, visible) =>
    set((state) => ({
      filters: {
        ...state.filters,
        [category]: visible,
      },
    })),
  setAllCategoryFilters: (visible) =>
    set((state) => ({
      filters: Object.fromEntries(
        Object.keys(state.filters).map((category) => [category, visible]),
      ) as Record<FeatureCategory, boolean>,
    })),
  pushUndoSnapshot: (snapshot) =>
    set((state) => ({
      undoStack: [...state.undoStack, snapshot].slice(-40),
    })),
  undoLastOperation: () => {
    const current = get();
    const snapshot = current.undoStack[current.undoStack.length - 1] ?? null;
    if (!snapshot) return null;
    set({
      undoStack: current.undoStack.slice(0, -1),
      featureCollection: snapshot.featureCollection,
      tasks: snapshot.tasks,
      visibleLayerIds: snapshot.visibleLayerIds,
      activeEditLayerId: snapshot.activeEditLayerId,
      selectedFeatureIds: snapshot.selectedFeatureIds,
      primarySelectedFeatureId: snapshot.primarySelectedFeatureId,
    });
    return snapshot;
  },
  clearUndoStack: () => set({ undoStack: [] }),
}));

export function getRightPanelMode(state: Pick<WorkbenchState, "selectedFeatureIds">): RightPanelMode {
  if (state.selectedFeatureIds.length > 1) return "multi";
  if (state.selectedFeatureIds.length === 1) return "detail";
  return "browse";
}
