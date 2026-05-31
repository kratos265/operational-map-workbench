import { Geoman } from "@geoman-io/maplibre-geoman-free";
import { area } from "@turf/turf";
import type maplibregl from "maplibre-gl";
import { geomanOptions } from "../config/drawingOptions";
import type {
  BusinessFeature,
  DrawingSessionState,
  FeatureCategory,
  MapToolKey,
} from "../types";
import { defaultStyleForCategory, normalizeFeature } from "../utils/geojson";

const FEATURE_SOURCES = ["gm_main", "gm_standby", "gm_temporary", "gm_internal"] as const;
const EMPTY_FEATURE_COLLECTION = {
  type: "FeatureCollection",
  features: [],
} as const;
const IDLE_DRAWING_SESSION: DrawingSessionState = {
  active: false,
  tool: null,
  finishHint: null,
};

type GeomanContext = {
  activeTool: MapToolKey;
  activeCategory: FeatureCategory;
  activeFlowColor: string;
  activeLineWidth?: number;
  boundarySnapEnabled: boolean;
  boundarySnapDistance: number;
  activeTaskId: string | null;
};

type GeomanControllerOptions = {
  map: maplibregl.Map;
  getContext: () => GeomanContext;
  onUpsertFeature: (feature: BusinessFeature) => void;
  onRemoveFeature: (id: string) => void;
  onSelectionChange: (ids: string[]) => void;
  onEditSessionStart?: (id: string | null) => void;
  onEditSessionEnd?: (id: string | null) => void;
  onDrawingSessionChange: (session: DrawingSessionState) => void;
  onStatusMessage: (message: string) => void;
};

export type GeomanController = {
  instance: Geoman;
  setActiveTool: (tool: MapToolKey) => Promise<void>;
  applyBoundarySnapSettings: () => Promise<void>;
  startPolygonEditSession: (feature: BusinessFeature) => Promise<void>;
  stopPolygonEditSession: () => Promise<void>;
  clearSelection: () => void;
  deleteFeatures: (ids: string[]) => Promise<void>;
  rotateFeature: (id: string) => Promise<boolean>;
  clearAll: () => Promise<void>;
  destroy: () => void;
};

function getPresetForTool(
  tool: MapToolKey,
  feature: BusinessFeature,
): BusinessFeature["properties"]["style"]["preset"] {
  if (tool === "point") return "point";
  if (tool === "line") return "arrow_line";
  if (tool === "polygon") return "polygon";
  if (tool === "circle") return "circle";
  if (tool === "rectangle") return "rectangle";
  if (tool === "measure_distance") return "measure_line";
  if (tool === "measure_area") return "measure_area";
  return feature.properties.style.preset;
}

function getCategoryForTool(context: GeomanContext): FeatureCategory {
  if (context.activeTool === "line") return "flow_arrow";
  if (context.activeTool === "measure_distance") return "measure_distance";
  if (context.activeTool === "measure_area") return "measure_area";
  return context.activeCategory;
}

function getDrawMode(tool: MapToolKey): "marker" | "line" | "polygon" | "circle" | "rectangle" | null {
  if (tool === "line" || tool === "measure_distance") return "line";
  if (tool === "polygon" || tool === "measure_area") return "polygon";
  if (tool === "circle") return "circle";
  if (tool === "rectangle") return "rectangle";
  return null;
}

function isGuidedDrawingTool(
  tool: MapToolKey | null,
): tool is "line" | "polygon" | "measure_distance" | "measure_area" {
  return (
    tool === "line" ||
    tool === "polygon" ||
    tool === "measure_distance" ||
    tool === "measure_area"
  );
}

function createDrawingSession(tool: MapToolKey | null): DrawingSessionState {
  if (tool === "line" || tool === "measure_distance") {
    return {
      active: true,
      tool,
      finishHint: "双击结束，或点击第一个顶点完成，Esc 取消。",
    };
  }

  if (tool === "polygon" || tool === "measure_area") {
    return {
      active: true,
      tool,
      finishHint: "点击第一个顶点闭合完成，Esc 取消。",
    };
  }

  return IDLE_DRAWING_SESSION;
}

function resolveToolFromDrawMode(mode: string, context: GeomanContext): MapToolKey | null {
  if (mode === "line") {
    return context.activeTool === "measure_distance" ? "measure_distance" : "line";
  }
  if (mode === "polygon") {
    return context.activeTool === "measure_area" ? "measure_area" : "polygon";
  }
  return null;
}

function applyBusinessStyle(
  feature: BusinessFeature,
  category: FeatureCategory,
  preset: BusinessFeature["properties"]["style"]["preset"],
  context: GeomanContext,
): BusinessFeature {
  const baseStyle = defaultStyleForCategory(category, preset);
  const lineStyle =
    category === "flow_arrow"
      ? {
          color: context.activeFlowColor,
          strokeColor: context.activeFlowColor,
          lineWidth: context.activeLineWidth ?? 3.6,
          arrowKind:
            context.activeTool === "line"
              ? "none"
              : feature.properties.style.arrowKind ?? baseStyle.arrowKind,
        }
      : {};

  return normalizeFeature(
    {
      ...feature,
      properties: {
        ...feature.properties,
        title:
          category === "flow_arrow" &&
          context.activeTool === "line" &&
          (!feature.properties.title || feature.properties.title === "流向箭头")
            ? "流向线"
            : feature.properties.title,
        category,
        scope: context.activeTaskId ? "task" : "base",
        taskId: context.activeTaskId,
        style: {
          ...feature.properties.style,
          ...baseStyle,
          ...lineStyle,
          preset,
          sidc: feature.properties.style.sidc,
          size: feature.properties.style.size,
        },
        updatedAt: new Date().toISOString(),
      },
    },
    category,
  );
}

function extractSelectionIds(selection: unknown): string[] {
  if (!Array.isArray(selection)) return [];
  return selection
    .map((item) => {
      if (typeof item === "string" || typeof item === "number") return String(item);
      const directId = (item as { id?: string | number }).id;
      if (directId) return String(directId);
      const featureId = (item as { featureData?: { id?: string | number } }).featureData?.id;
      if (featureId) return String(featureId);
      const geoJsonId = (item as { getGeoJson?: () => BusinessFeature }).getGeoJson?.()?.properties?.id;
      return geoJsonId ? String(geoJsonId) : null;
    })
    .filter((value): value is string => Boolean(value));
}

function extractFeatureId(featureData: any): string | null {
  if (!featureData) return null;
  const directId = featureData.id;
  if (typeof directId === "string" || typeof directId === "number") {
    return String(directId);
  }
  const geoJsonId = featureData.getGeoJson?.()?.properties?.id;
  return geoJsonId ? String(geoJsonId) : null;
}

export async function createGeomanController(
  options: GeomanControllerOptions,
): Promise<GeomanController> {
  const geoman = new Geoman(options.map, geomanOptions);
  await geoman.waitForGeomanLoaded();

  let syncing = false;
  let currentDrawingSession = IDLE_DRAWING_SESSION;
  let polygonEditSessionVersion = 0;

  function setDrawingSession(session: DrawingSessionState): void {
    const changed =
      currentDrawingSession.active !== session.active ||
      currentDrawingSession.tool !== session.tool ||
      currentDrawingSession.finishHint !== session.finishHint;
    if (!changed) return;

    currentDrawingSession = session;
    if (session.active) {
      options.map.doubleClickZoom.disable();
    } else {
      options.map.doubleClickZoom.enable();
    }
    options.onDrawingSessionChange(session);
  }

  function getFeatureData(id: string) {
    for (const sourceName of FEATURE_SOURCES) {
      const match = geoman.features.get(sourceName, id);
      if (match) return match;
    }
    return null;
  }

  async function writeFeature(featureData: any, feature: BusinessFeature): Promise<void> {
    syncing = true;
    try {
      await featureData.updateGeometry(feature.geometry as never);
      await featureData.setProperties(feature.properties as unknown as Record<string, unknown>);
    } finally {
      syncing = false;
    }
  }

  function forceClearGeomanSources(): void {
    FEATURE_SOURCES.forEach((sourceName) => {
      const source = options.map.getSource(sourceName) as { setData?: (data: unknown) => void } | undefined;
      if (!source || typeof source.setData !== "function") return;
      source.setData(EMPTY_FEATURE_COLLECTION);
    });
  }

  async function setHelperMode(modeName: "snapping" | "snap_guides", enabled: boolean): Promise<void> {
    if (!geoman.options.isModeAvailable("helper", modeName)) return;
    const active = geoman.isModeEnabled("helper", modeName);
    if (enabled && !active) {
      await geoman.enableMode("helper", modeName);
      return;
    }
    if (!enabled && active) {
      await geoman.disableMode("helper", modeName);
    }
  }

  async function applyBoundarySnapSettings(): Promise<void> {
    const context = options.getContext();
    geoman.options.settings.snapDistance = Math.min(
      48,
      Math.max(4, Math.round(context.boundarySnapDistance || 18)),
    );
    await setHelperMode("snapping", context.boundarySnapEnabled);
    await setHelperMode("snap_guides", context.boundarySnapEnabled);
  }

  async function resetPolygonEditRuntime(options: { disableAllModes?: boolean } = {}): Promise<void> {
    syncing = true;
    try {
      await setHelperMode("snap_guides", false);
      await setHelperMode("snapping", false);
      if (geoman.isModeEnabled("helper", "shape_markers")) {
        await geoman.disableMode("helper", "shape_markers");
      }
      if (geoman.isModeEnabled("edit", "change")) {
        await geoman.disableMode("edit", "change");
      }
      if (geoman.isModeEnabled("edit", "rotate")) {
        await geoman.disableMode("edit", "rotate");
      }
      if (options.disableAllModes) {
        await geoman.disableAllModes();
      }
      geoman.features.clearSelection();
      await geoman.features.deleteAll();
      forceClearGeomanSources();
    } finally {
      syncing = false;
    }
  }

  async function clearRuntimeFeatures(): Promise<void> {
    polygonEditSessionVersion += 1;
    await resetPolygonEditRuntime({ disableAllModes: true });
  }

  async function stopPolygonEditSession(): Promise<void> {
    polygonEditSessionVersion += 1;
    await resetPolygonEditRuntime();
  }

  async function startPolygonEditSession(feature: BusinessFeature): Promise<void> {
    const editableGeometry =
      feature.geometry.type === "Polygon" ||
      feature.geometry.type === "MultiPolygon" ||
      feature.geometry.type === "LineString" ||
      feature.geometry.type === "MultiLineString";
    if (!editableGeometry) {
      await stopPolygonEditSession();
      return;
    }

    const sessionVersion = ++polygonEditSessionVersion;
    await resetPolygonEditRuntime();
    if (sessionVersion !== polygonEditSessionVersion) return;

    syncing = true;
    try {
      await geoman.features.importGeoJson(feature as any, {
        idPropertyName: "id",
        overwrite: true,
      });
      if (sessionVersion !== polygonEditSessionVersion) {
        await geoman.features.deleteAll();
        forceClearGeomanSources();
        return;
      }
      geoman.features.setSelection([feature.properties.id], true);
      await geoman.enableMode("edit", "change");
      await applyBoundarySnapSettings();
      if (sessionVersion !== polygonEditSessionVersion) {
        await geoman.disableMode("edit", "change");
        await geoman.features.deleteAll();
        forceClearGeomanSources();
        return;
      }
      await geoman.enableMode("helper", "shape_markers");
    } finally {
      syncing = false;
    }
  }

function normalizeCreatedFeature(rawFeature: BusinessFeature): BusinessFeature {
  const context = options.getContext();
  const category = getCategoryForTool(context);
  const preset = getPresetForTool(context.activeTool, rawFeature);
  const feature = applyBusinessStyle(normalizeFeature(rawFeature, category), category, preset, context);
  if (feature.geometry.type === "Polygon") {
    const ring = feature.geometry.coordinates[0] ?? [];
    if (ring.length < 4 || area(feature as any) <= 0.01) {
      throw new Error("Polygon is not valid");
    }
  }
  return feature;
}

function normalizeEditedFeature(rawFeature: BusinessFeature): BusinessFeature {
  const feature = normalizeFeature(rawFeature);
  const preset = feature.properties.style.preset;
  return applyBusinessStyle(feature, feature.properties.category, preset, options.getContext());
}

  const handleCreate = async (event: any) => {
    if (syncing) return;
    const featureData = event.feature;
    if (!featureData) return;
    try {
      const feature = normalizeCreatedFeature(featureData.getGeoJson() as BusinessFeature);
      await writeFeature(featureData, feature);
      options.onUpsertFeature(feature);
      options.onSelectionChange([feature.properties.id]);
      setDrawingSession(IDLE_DRAWING_SESSION);
    } catch (error) {
      console.error("Failed to normalize created feature", error);
      options.onStatusMessage("图形创建失败，已保留当前绘制，请重试。");
    }
  };

  const handleEdit = async (event: any) => {
    if (syncing) return;
    const features = Array.isArray(event.features) && event.features.length > 0
      ? event.features
      : event.feature
        ? [event.feature]
        : [];

    for (const featureData of features) {
      try {
        const feature = normalizeEditedFeature(featureData.getGeoJson() as BusinessFeature);
        await writeFeature(featureData, feature);
        options.onUpsertFeature(feature);
      } catch (error) {
        console.error("Failed to normalize edited feature", error);
        options.onStatusMessage("图形更新失败，请重试。");
      }
    }
  };

  const handleRemove = (event: any) => {
    if (syncing) return;
    const feature = event.feature?.getGeoJson?.() as BusinessFeature | undefined;
    const id = String(feature?.properties?.id ?? event.feature?.id ?? "");
    if (id) options.onRemoveFeature(id);
    options.onSelectionChange([]);
  };

  const handleSelection = (event: any) => {
    if (syncing) return;
    options.onSelectionChange(extractSelectionIds(event.selection));
  };

  const handleEditStart = (event: any) => {
    if (syncing) return;
    options.onEditSessionStart?.(extractFeatureId(event.feature));
  };

  const handleEditEnd = (event: any) => {
    if (syncing) return;
    options.onEditSessionEnd?.(extractFeatureId(event.feature));
  };

  const handleDrawShape = (event: any) => {
    const context = options.getContext();
    const tool = resolveToolFromDrawMode(String(event.mode ?? ""), context);
    if (!isGuidedDrawingTool(tool)) return;

    if (event.action === "start" || event.action === "update") {
      setDrawingSession(createDrawingSession(tool));
      return;
    }

    if (event.action === "finish" || event.action === "cancel") {
      setDrawingSession(IDLE_DRAWING_SESSION);
    }
  };

  options.map.on("gm:create", handleCreate);
  options.map.on("gm:edit", handleEdit);
  options.map.on("gm:remove", handleRemove);
  options.map.on("gm:selection", handleSelection);
  options.map.on("gm:editstart", handleEditStart);
  options.map.on("gm:editend", handleEditEnd);
  options.map.on("gm:draw:shape_with_data", handleDrawShape);

  return {
    instance: geoman,
    async setActiveTool(tool) {
      await clearRuntimeFeatures();
      setDrawingSession(IDLE_DRAWING_SESSION);

      if (tool === "select") {
        return;
      }

      if (tool === "box_select") {
        return;
      }

      const drawMode = getDrawMode(tool);
      if (drawMode) {
        await geoman.enableDraw(drawMode);
        setDrawingSession(createDrawingSession(tool));
      }
    },
    applyBoundarySnapSettings,
    startPolygonEditSession,
    stopPolygonEditSession,
    clearSelection() {
      geoman.features.clearSelection();
    },
    async deleteFeatures(ids) {
      for (const id of ids) {
        if (!getFeatureData(id)) continue;
        await geoman.features.delete(id);
      }
    },
    async rotateFeature(id) {
      if (!getFeatureData(id)) return false;
      await geoman.disableAllModes();
      geoman.features.clearSelection();
      geoman.features.setSelection([id], true);
      await geoman.enableGlobalRotateMode();
      setDrawingSession({
        active: true,
        tool: null,
        finishHint: "矩形旋转模式，拖拽手柄旋转，Esc 退出。",
      });
      return true;
    },
    async clearAll() {
      await clearRuntimeFeatures();
      setDrawingSession(IDLE_DRAWING_SESSION);
    },
    destroy() {
      options.map.off("gm:create", handleCreate);
      options.map.off("gm:edit", handleEdit);
      options.map.off("gm:remove", handleRemove);
      options.map.off("gm:selection", handleSelection);
      options.map.off("gm:editstart", handleEditStart);
      options.map.off("gm:editend", handleEditEnd);
      options.map.off("gm:draw:shape_with_data", handleDrawShape);
      setDrawingSession(IDLE_DRAWING_SESSION);
    },
  };
}
