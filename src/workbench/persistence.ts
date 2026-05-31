import {
  attachmentDb,
  legacyAttachmentDb,
  legacyStorageKeys,
  previousVersionAttachmentDb,
  previousVersionStorageKeys,
  storageKeys,
} from "../config/app";
import { getBasemapById, getInitialBasemapId } from "../map/layerRegistry";
import { normalizeFeatureCollection } from "../utils/geojson";
import {
  loadStoredFeatureCollection,
  loadStoredUiState,
  loadStoredWorkspace,
  saveStoredFeatureCollection,
  saveStoredUiState,
  saveStoredWorkspace,
} from "../utils/storage";
import type {
  AttachmentRecord,
  BusinessFeature,
  BusinessFeatureCollection,
  LegacyTaskDiagnostic,
  LegendItemConfig,
  PersistedUiState,
  PersistedWorkspace,
  TaskLayer,
} from "../types";
import { normalizeBoundaryEditorSettings, type WorkbenchState } from "./store";
import {
  createLegendItemFromFeature,
  normalizeLegendItems,
  normalizeThematicSettings,
} from "./thematic";
import {
  buildJurisdictionBoundaryPreset,
  isJurisdictionBoundaryFeature,
  isManagedDemoFeature,
  buildDemoBoundaryPreset,
  JURISDICTION_AREA_FEATURE_ID,
  JURISDICTION_COASTLINE_FEATURE_ID,
  JURISDICTION_TASK_NAME,
  TARGETED_V7_TASK_NAME,
} from "./taskPresets";

type AttachmentDbConfig = {
  name: string;
  version: number;
  store: string;
};

type StoredSourceSnapshot = {
  workspace: PersistedWorkspace | null;
  ui: PersistedUiState | null;
  collection: BusinessFeatureCollection | null;
};

export type LegacyTaskDiagnosticsResult = {
  source: "auto" | "manual" | null;
  tasks: LegacyTaskDiagnostic[];
  targetTask: LegacyTaskDiagnostic | null;
  error: string | null;
};

function normalizeVisibleLayerIds(
  workspace: PersistedWorkspace | null,
  ui: PersistedUiState | null,
): string[] {
  if (workspace?.visibleLayerIds?.length) {
    return Array.from(new Set(workspace.visibleLayerIds));
  }

  const visible = new Set<string>();
  if (ui?.showBaseLayer !== false) visible.add("base");
  if (workspace?.activeTaskId) visible.add(workspace.activeTaskId);
  if (visible.size === 0) visible.add("base");
  return [...visible];
}

function normalizeActiveEditLayerId(
  workspace: PersistedWorkspace | null,
  visibleLayerIds: string[],
): string {
  const candidate = workspace?.activeEditLayerId ?? workspace?.activeTaskId ?? "base";
  if (candidate && visibleLayerIds.includes(candidate)) return candidate;
  return visibleLayerIds[0] ?? "base";
}

function openDb(config: AttachmentDbConfig): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(config.name, config.version);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(config.store)) {
        db.createObjectStore(config.store, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function getAllAttachments(config: AttachmentDbConfig): Promise<AttachmentRecord[]> {
  const db = await openDb(config);
  return new Promise((resolve, reject) => {
    const tx = db.transaction(config.store, "readonly");
    const store = tx.objectStore(config.store);
    const request = store.getAll();
    request.onsuccess = () => resolve((request.result ?? []) as AttachmentRecord[]);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
    tx.onerror = () => reject(tx.error);
  });
}

async function putAllAttachments(config: AttachmentDbConfig, records: AttachmentRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDb(config);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(config.store, "readwrite");
    const store = tx.objectStore(config.store);
    records.forEach((record) => store.put(record));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}

async function clearAllAttachments(config: AttachmentDbConfig): Promise<void> {
  const db = await openDb(config);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(config.store, "readwrite");
    tx.objectStore(config.store).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}

async function hasAnyAttachments(config: AttachmentDbConfig): Promise<boolean> {
  const rows = await getAllAttachments(config).catch(() => []);
  return rows.length > 0;
}

function readStoredLocal<T>(key: string): T | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function readSourceSnapshot(sourceStorageKeys: {
  workspace: string;
  uiState: string;
  featureCollection: string;
}): StoredSourceSnapshot {
  const workspace = readStoredLocal<PersistedWorkspace>(sourceStorageKeys.workspace);
  const ui = readStoredLocal<PersistedUiState>(sourceStorageKeys.uiState);
  const collection = readStoredLocal<BusinessFeatureCollection>(sourceStorageKeys.featureCollection);
  return { workspace, ui, collection };
}

function getNormalizedWorkspaceCollection(
  workspace: PersistedWorkspace | null,
  collection: BusinessFeatureCollection | null,
): BusinessFeatureCollection {
  return normalizeFeatureCollection(workspace?.featureCollection ?? collection);
}

function parseManualSourceSnapshot(raw: string): StoredSourceSnapshot {
  const parsed = JSON.parse(raw) as Record<string, unknown>;

  if (parsed && typeof parsed === "object" && ("workspace" in parsed || "featureCollection" in parsed || "uiState" in parsed)) {
    return {
      workspace: (parsed.workspace as PersistedWorkspace | null) ?? null,
      ui: (parsed.uiState as PersistedUiState | null) ?? null,
      collection: (parsed.featureCollection as BusinessFeatureCollection | null) ?? null,
    };
  }

  if (parsed && typeof parsed === "object" && ("tasks" in parsed || "activeTaskId" in parsed)) {
    const workspace = parsed as unknown as PersistedWorkspace;
    return {
      workspace,
      ui: null,
      collection: workspace.featureCollection ?? null,
    };
  }

  throw new Error("快照 JSON 格式不正确，需要包含 workspace 或 featureCollection。");
}

function resolveLegacySourceSnapshot(manualPayload?: string | null): {
  snapshot: StoredSourceSnapshot | null;
  source: "auto" | "manual" | null;
  error: string | null;
} {
  if (manualPayload?.trim()) {
    try {
      return {
        snapshot: parseManualSourceSnapshot(manualPayload.trim()),
        source: "manual",
        error: null,
      };
    } catch (error) {
      return {
        snapshot: null,
        source: "manual",
        error: error instanceof Error ? error.message : "手动快照解析失败。",
      };
    }
  }

  const snapshot = readSourceSnapshot(previousVersionStorageKeys);
  const hasData = Boolean(snapshot.workspace || snapshot.collection || snapshot.ui);
  return {
    snapshot: hasData ? snapshot : null,
    source: hasData ? "auto" : null,
    error: hasData ? null : "当前来源下未检测到可读的 v7 数据。",
  };
}

function createTaskDiagnostic(
  task: TaskLayer,
  collection: BusinessFeatureCollection,
  source: "auto" | "manual",
): LegacyTaskDiagnostic {
  const features = collection.features.filter(
    (feature) => feature.properties.scope === "task" && feature.properties.taskId === task.id,
  );
  return {
    name: task.name,
    taskId: task.id,
    featureCount: features.length,
    pointCount: features.filter((feature) => feature.geometry.type === "Point").length,
    lineCount: features.filter(
      (feature) => feature.geometry.type === "LineString" || feature.geometry.type === "MultiLineString",
    ).length,
    areaCount: features.filter(
      (feature) => feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon",
    ).length,
    matchesTarget: task.name === TARGETED_V7_TASK_NAME,
    available: features.length > 0,
    source,
  };
}

export function loadLegacyTaskDiagnostics(manualPayload?: string | null): LegacyTaskDiagnosticsResult {
  const resolved = resolveLegacySourceSnapshot(manualPayload);
  if (!resolved.snapshot || !resolved.source) {
    return {
      source: resolved.source,
      tasks: [],
      targetTask: null,
      error: resolved.error,
    };
  }

  const collection = getNormalizedWorkspaceCollection(
    resolved.snapshot.workspace,
    resolved.snapshot.collection,
  );
  const tasks = (resolved.snapshot.workspace?.tasks ?? []).map((task) =>
    createTaskDiagnostic(task, collection, resolved.source!),
  );
  return {
    source: resolved.source,
    tasks,
    targetTask: tasks.find((task) => task.name === TARGETED_V7_TASK_NAME) ?? null,
    error: tasks.length === 0 ? "已读取到 v7 数据，但没有任务图层。" : null,
  };
}

function createTaskLegendDefaults(features: BusinessFeature[]): LegendItemConfig[] {
  const defaults: LegendItemConfig[] = [];
  const lineFeature = features.find(
    (feature) => feature.geometry.type === "LineString" || feature.geometry.type === "MultiLineString",
  );
  const areaFeature = features.find(
    (feature) => feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon",
  );

  if (lineFeature) {
    const lineItem = createLegendItemFromFeature(lineFeature);
    defaults.push({
      ...lineItem,
      id: `${lineItem.id}_task_line`,
      type: "line",
      label: "示例路线",
    });
  }

  if (areaFeature) {
    const areaItem = createLegendItemFromFeature(areaFeature);
    defaults.push({
      ...areaItem,
      id: `${areaItem.id}_task_area`,
      type: "area",
      label: "示例区域",
    });
  }

  return defaults;
}

function mergeTaskLegendItems(
  currentLegendItems: LegendItemConfig[],
  replacements: LegendItemConfig[],
): LegendItemConfig[] {
  if (replacements.length === 0) return currentLegendItems;
  const labels = new Set(replacements.map((item) => item.label.trim()));
  return [
    ...currentLegendItems.filter((item) => !labels.has(item.label.trim())),
    ...replacements,
  ];
}

function replaceNamedTask(options: {
  replacementTask: TaskLayer;
  replacementFeatures: BusinessFeature[];
  legendDefaults: LegendItemConfig[];
  successMessage?: {
    storage: string;
    returned: string;
  };
}): { ok: boolean; message: string } {
  const currentWorkspace = loadStoredWorkspace();
  const currentCollection = getNormalizedWorkspaceCollection(
    currentWorkspace,
    loadStoredFeatureCollection(),
  );
  const existingTasks = currentWorkspace?.tasks ?? [];
  const replacedTasks = existingTasks.filter((task) => task.name === TARGETED_V7_TASK_NAME);
  const replacedTaskIds = new Set(replacedTasks.map((task) => task.id));
  const preservedFeatures = currentCollection.features.filter(
    (feature) =>
      !(
        feature.properties.scope === "task" &&
        replacedTaskIds.has(feature.properties.taskId ?? "__none__")
      ) && !isManagedDemoFeature(feature),
  );
  const nextCollection: BusinessFeatureCollection = {
    ...currentCollection,
    features: [...preservedFeatures, ...options.replacementFeatures],
  };
  const nextTasks = [
    ...existingTasks.filter((task) => !replacedTaskIds.has(task.id)),
    options.replacementTask,
  ];
  const baseVisible = currentWorkspace?.visibleLayerIds ?? ["base"];
  const nextVisibleLayerIds = Array.from(
    new Set([
      ...baseVisible.filter((layerId) => !replacedTaskIds.has(layerId)),
      options.replacementTask.id,
    ]),
  );
  const previousActiveTaskId = currentWorkspace?.activeTaskId ?? null;
  const previousEditLayerId = currentWorkspace?.activeEditLayerId ?? previousActiveTaskId ?? "base";
  const nextWorkspace: PersistedWorkspace = {
    featureCollection: nextCollection,
    tasks: nextTasks,
    activeTaskId:
      previousActiveTaskId && replacedTaskIds.has(previousActiveTaskId)
        ? options.replacementTask.id
        : previousActiveTaskId,
    visibleLayerIds: nextVisibleLayerIds,
    activeEditLayerId:
      previousEditLayerId && replacedTaskIds.has(previousEditLayerId)
        ? options.replacementTask.id
        : previousEditLayerId,
    thematicSettings: currentWorkspace?.thematicSettings,
    legendItems: mergeTaskLegendItems(
      normalizeLegendItems(currentWorkspace?.legendItems),
      options.legendDefaults,
    ),
  };

  saveStoredFeatureCollection(nextCollection);
  saveStoredWorkspace(nextWorkspace);
  if (options.successMessage) {
    localStorage.setItem(storageKeys.migrationNotice, options.successMessage.storage);
  }

  return {
    ok: true,
    message: options.successMessage?.returned ?? `已更新任务：${TARGETED_V7_TASK_NAME}。`,
  };
}

export async function replaceTargetTaskWithCuratedPreset(options?: {
  silent?: boolean;
}): Promise<{ ok: boolean; message: string }> {
  const preset = await buildDemoBoundaryPreset();
  return replaceNamedTask({
    replacementTask: preset.task,
    replacementFeatures: preset.features,
    legendDefaults: preset.legendDefaults,
    successMessage: options?.silent
      ? undefined
      : {
          storage: `已按示例示意重建任务：${TARGETED_V7_TASK_NAME}。`,
          returned: `已按示例示意重建任务：${TARGETED_V7_TASK_NAME}。`,
        },
  });
}

export async function applyCuratedDemoTaskPresetIfNeeded(): Promise<void> {
  if (localStorage.getItem(storageKeys.demoTaskRebuiltV11)) return;
  const result = await replaceTargetTaskWithCuratedPreset({ silent: true });
  if (result.ok) {
    localStorage.setItem(storageKeys.demoTaskRebuiltV11, new Date().toISOString());
  }
}

function isCurrentJurisdictionModelValid(
  collection: BusinessFeatureCollection,
  tasks: TaskLayer[],
): boolean {
  const jurisdictionFeatures = collection.features.filter((feature) =>
    isJurisdictionBoundaryFeature(feature),
  );
  const ids = new Set(jurisdictionFeatures.map((feature) => feature.properties.id));
  const taskCount = tasks.filter((task) => task.name === JURISDICTION_TASK_NAME).length;
  return (
    jurisdictionFeatures.length === 2 &&
    ids.has(JURISDICTION_AREA_FEATURE_ID) &&
    ids.has(JURISDICTION_COASTLINE_FEATURE_ID) &&
    jurisdictionFeatures.every((feature) => (feature.properties.boundarySegments?.length ?? 0) >= 2) &&
    taskCount === 1
  );
}

function isReplaceableJurisdictionTaskFeature(feature: BusinessFeature): boolean {
  return (
    isJurisdictionBoundaryFeature(feature) ||
    feature.properties.category === "measure_area" ||
    feature.properties.category === "flow_arrow"
  );
}

async function seedJurisdictionBoundaryIfNeeded(): Promise<void> {
  const workspace = loadStoredWorkspace();
  const collection = getNormalizedWorkspaceCollection(
    workspace,
    loadStoredFeatureCollection(),
  );
  const existingTasks = workspace?.tasks ?? [];

  if (
    localStorage.getItem(storageKeys.jurisdictionBoundaryDataV3) &&
    isCurrentJurisdictionModelValid(collection, existingTasks)
  ) {
    localStorage.setItem(storageKeys.jurisdictionBoundarySeededV1, new Date().toISOString());
    return;
  }

  const preset = await buildJurisdictionBoundaryPreset();
  const replacedTaskIds = new Set(
    existingTasks
      .filter((task) => task.name === JURISDICTION_TASK_NAME)
      .map((task) => task.id),
  );
  const preservedFeatures = collection.features
    .filter((feature) => {
      if (isJurisdictionBoundaryFeature(feature)) return false;
      if (
        feature.properties.scope === "task" &&
        replacedTaskIds.has(feature.properties.taskId ?? "__none__")
      ) {
        return !isReplaceableJurisdictionTaskFeature(feature);
      }
      return true;
    })
    .map((feature) =>
      feature.properties.scope === "task" &&
      replacedTaskIds.has(feature.properties.taskId ?? "__none__")
        ? {
            ...feature,
            properties: {
              ...feature.properties,
              taskId: preset.task.id,
            },
          }
        : feature,
    );
  const nextCollection: BusinessFeatureCollection = {
    ...collection,
    features: [...preservedFeatures, ...preset.features],
  };
  const nextTasks = [
    ...existingTasks.filter((task) => !replacedTaskIds.has(task.id)),
    preset.task,
  ];
  const currentVisibleLayerIds = normalizeVisibleLayerIds(workspace, loadStoredUiState());
  const nextVisibleLayerIds = Array.from(
    new Set([
      ...currentVisibleLayerIds.filter((id) => !replacedTaskIds.has(id)),
      preset.task.id,
    ]),
  );
  const currentActiveEditLayerId =
    workspace?.activeEditLayerId ??
    workspace?.activeTaskId ??
    currentVisibleLayerIds.find((id) => id !== "base") ??
    "base";
  const nextWorkspace: PersistedWorkspace = {
    featureCollection: nextCollection,
    tasks: nextTasks,
    activeTaskId:
      currentActiveEditLayerId === "base" || replacedTaskIds.has(currentActiveEditLayerId)
        ? preset.task.id
        : currentActiveEditLayerId,
    visibleLayerIds: nextVisibleLayerIds,
    activeEditLayerId:
      currentActiveEditLayerId === "base" || replacedTaskIds.has(currentActiveEditLayerId)
        ? preset.task.id
        : currentActiveEditLayerId,
    thematicSettings: workspace?.thematicSettings,
    legendItems: mergeTaskLegendItems(
      normalizeLegendItems(workspace?.legendItems),
      preset.legendDefaults,
    ),
    boundaryEditorSettings: workspace?.boundaryEditorSettings,
  };

  saveStoredFeatureCollection(nextCollection);
  saveStoredWorkspace(nextWorkspace);
  localStorage.setItem(storageKeys.jurisdictionBoundarySeededV1, new Date().toISOString());
  localStorage.setItem(storageKeys.jurisdictionBoundaryDataV2, new Date().toISOString());
  localStorage.setItem(storageKeys.jurisdictionBoundaryDataV3, new Date().toISOString());
  localStorage.setItem(
    storageKeys.migrationNotice,
    "已装载分段式示例边界底稿，原有点位和普通标注未清空。",
  );
}

export function importLegacyTargetTask(options?: {
  manualPayload?: string | null;
}): { ok: boolean; message: string } {
  const resolved = resolveLegacySourceSnapshot(options?.manualPayload);
  if (!resolved.snapshot || !resolved.source) {
    return {
      ok: false,
      message: resolved.error ?? "当前无法读取 v7 数据。",
    };
  }

  const sourceWorkspace = resolved.snapshot.workspace;
  const sourceCollection = getNormalizedWorkspaceCollection(
    sourceWorkspace,
    resolved.snapshot.collection,
  );
  const sourceTask = (sourceWorkspace?.tasks ?? []).find(
    (task) => task.name === TARGETED_V7_TASK_NAME,
  );
  if (!sourceTask) {
    return {
      ok: false,
      message: `未找到任务：${TARGETED_V7_TASK_NAME}。`,
    };
  }

  const sourceTaskFeatures = sourceCollection.features.filter(
    (feature) => feature.properties.scope === "task" && feature.properties.taskId === sourceTask.id,
  );
  if (sourceTaskFeatures.length === 0) {
    return {
      ok: false,
      message: `任务“${TARGETED_V7_TASK_NAME}”存在，但没有可导入的对象。`,
    };
  }
  return replaceNamedTask({
    replacementTask: sourceTask,
    replacementFeatures: sourceTaskFeatures,
    legendDefaults: createTaskLegendDefaults(sourceTaskFeatures),
    successMessage: {
      storage: `已从真实 v7 数据导入任务：${TARGETED_V7_TASK_NAME}。`,
      returned: `已导入任务：${TARGETED_V7_TASK_NAME}。`,
    },
  });
}

async function hasCurrentVersionData(): Promise<boolean> {
  return (
    Boolean(localStorage.getItem(storageKeys.workspace)) ||
    Boolean(localStorage.getItem(storageKeys.uiState)) ||
    Boolean(localStorage.getItem(storageKeys.featureCollection)) ||
    (await hasAnyAttachments(attachmentDb).catch(() => false))
  );
}

async function migrateFromSourceStorageIfNeeded(options: {
  flagKey: string;
  sourceStorageKeys: {
    workspace: string;
    uiState: string;
    featureCollection: string;
  };
  sourceAttachmentDb: AttachmentDbConfig;
}): Promise<boolean> {
  if (localStorage.getItem(options.flagKey)) return false;

  const hasCurrentData = await hasCurrentVersionData();
  if (hasCurrentData) {
    localStorage.setItem(options.flagKey, new Date().toISOString());
    return false;
  }

  const sourceWorkspace = readStoredLocal<PersistedWorkspace>(options.sourceStorageKeys.workspace);
  const sourceUi = readStoredLocal<PersistedUiState>(options.sourceStorageKeys.uiState);
  const sourceCollection = readStoredLocal<BusinessFeatureCollection>(
    options.sourceStorageKeys.featureCollection,
  );
  const sourceAttachments = await getAllAttachments(options.sourceAttachmentDb).catch(() => []);

  const hasSourceData = Boolean(sourceWorkspace || sourceUi || sourceCollection || sourceAttachments.length > 0);
  if (!hasSourceData) return false;

  if (sourceWorkspace) {
    localStorage.setItem(storageKeys.workspace, JSON.stringify(sourceWorkspace));
  }
  if (sourceUi) {
    localStorage.setItem(storageKeys.uiState, JSON.stringify(sourceUi));
  }
  if (sourceCollection) {
    localStorage.setItem(storageKeys.featureCollection, JSON.stringify(sourceCollection));
  }
  if (sourceAttachments.length > 0) {
    await putAllAttachments(attachmentDb, sourceAttachments);
  }

  localStorage.setItem(options.flagKey, new Date().toISOString());
  return true;
}

async function migrateLegacyV6IfNeeded(): Promise<void> {
  if (localStorage.getItem(storageKeys.migratedFromV6)) return;

  const hasCurrentData = await hasCurrentVersionData();
  if (hasCurrentData) {
    localStorage.setItem(storageKeys.migratedFromV6, new Date().toISOString());
    return;
  }

  const legacyWorkspace = readStoredLocal<PersistedWorkspace>(legacyStorageKeys.workspace);
  const legacyUi = readStoredLocal<PersistedUiState>(legacyStorageKeys.uiState);
  const legacyCollection = readStoredLocal<BusinessFeatureCollection>(legacyStorageKeys.featureCollection);
  const legacyAttachments = await getAllAttachments(legacyAttachmentDb).catch(() => []);

  if (legacyWorkspace) {
    localStorage.setItem(storageKeys.workspace, JSON.stringify(legacyWorkspace));
  }
  if (legacyUi) {
    localStorage.setItem(storageKeys.uiState, JSON.stringify(legacyUi));
  }
  if (legacyCollection) {
    localStorage.setItem(storageKeys.featureCollection, JSON.stringify(legacyCollection));
  }
  if (legacyAttachments.length > 0) {
    await putAllAttachments(attachmentDb, legacyAttachments);
  }

  localStorage.setItem(storageKeys.migratedFromV6, new Date().toISOString());
}

export async function migrateLegacyDataIfNeeded(): Promise<void> {
  try {
    await migrateFromSourceStorageIfNeeded({
      flagKey: storageKeys.migratedFromPrevious,
      sourceStorageKeys: previousVersionStorageKeys,
      sourceAttachmentDb: previousVersionAttachmentDb,
    });
    await migrateLegacyV6IfNeeded();
    await seedJurisdictionBoundaryIfNeeded();
  } catch (error) {
    localStorage.setItem(
      storageKeys.migrationNotice,
      error instanceof Error ? error.message : "示例边界底稿加载失败。",
    );
  }
}

export function loadWorkbenchSnapshot(): Partial<WorkbenchState> {
  const workspace = loadStoredWorkspace();
  const ui = loadStoredUiState();
  const legacyCollection = loadStoredFeatureCollection();
  const featureCollection = normalizeFeatureCollection(workspace?.featureCollection ?? legacyCollection);
  const visibleLayerIds = normalizeVisibleLayerIds(workspace, ui);
  const preferredBasemapId =
    ui?.activeBasemapId && getBasemapById(ui.activeBasemapId) ? ui.activeBasemapId : getInitialBasemapId();
  const migrationNotice = localStorage.getItem(storageKeys.migrationNotice);
  if (migrationNotice) {
    localStorage.removeItem(storageKeys.migrationNotice);
  }

  return {
    featureCollection,
    tasks: workspace?.tasks ?? [],
    visibleLayerIds,
    activeEditLayerId: normalizeActiveEditLayerId(workspace, visibleLayerIds),
    activeBasemapId: preferredBasemapId,
    workbenchMode: ui?.workbenchMode ?? "standard",
    activeTool:
      ui?.activeTool === "measure_area" || ui?.activeTool === "measure_distance"
        ? "select"
        : ui?.activeTool ?? "select",
    toolConfig: {
      category: (ui?.activeCategory ?? "target") as WorkbenchState["toolConfig"]["category"],
      lineColor: ui?.activeFlowColor ?? "#f97316",
      lineWidth: ui?.activeLineWidth ?? 3.6,
    },
    thematicSettings: normalizeThematicSettings(workspace?.thematicSettings),
    legendItems: normalizeLegendItems(workspace?.legendItems),
    boundaryEditorSettings: normalizeBoundaryEditorSettings(
      workspace?.boundaryEditorSettings ?? ui?.boundaryEditorSettings,
    ),
    showDetailCards: ui?.showDetailCards ?? false,
    isLeftRailExpanded: ui?.isLeftRailExpanded ?? false,
    statusMessage:
      migrationNotice ||
      (featureCollection.features.length > 0
        ? `已恢复 ${featureCollection.features.length} 个对象。`
        : "系统就绪，可先搜索定位，或选择现有对象进行编辑。"),
  };
}

export function persistWorkbenchState(state: WorkbenchState): void {
  saveStoredFeatureCollection(state.featureCollection);
  saveStoredWorkspace({
    featureCollection: state.featureCollection,
    tasks: state.tasks,
    activeTaskId: state.activeEditLayerId === "base" ? null : state.activeEditLayerId,
    visibleLayerIds: state.visibleLayerIds,
    activeEditLayerId: state.activeEditLayerId,
    thematicSettings: state.thematicSettings,
    legendItems: state.legendItems,
    boundaryEditorSettings: state.boundaryEditorSettings,
  });
  saveStoredUiState({
    activeBasemapId: state.activeBasemapId,
    activeCategory: state.toolConfig.category,
    activeFlowColor: state.toolConfig.lineColor,
    activeTool: state.activeTool,
    workbenchMode: state.workbenchMode,
    filters: state.filters,
    overlays: { details: state.showDetailCards },
    showDetailCards: state.showDetailCards,
    showBaseLayer: state.visibleLayerIds.includes("base"),
    isRightPanelCollapsed: false,
    activeLineWidth: state.toolConfig.lineWidth,
    isLeftRailExpanded: state.isLeftRailExpanded,
    boundaryEditorSettings: state.boundaryEditorSettings,
  });
}
