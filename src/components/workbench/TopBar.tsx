import {
  Check,
  Download,
  FileDown,
  FileInput,
  Layers3,
  ListFilter,
  Map,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { baseLayerId } from "../../config/app";
import { getCategoryLabel } from "../../map/featureStyles";
import type {
  FeatureCategory,
  SearchPlacementCategory,
  SearchResultItem,
} from "../../types";
import { LEGEND_CATEGORIES } from "../../workbench/constants";
import { getTaskLabel } from "../../workbench/helpers";
import { useWorkbenchStore } from "../../workbench/store";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { MapSymbol } from "./MapSymbol";

type OpenPanel = "basemap" | "filters" | "layers" | null;

const SEARCH_PLACEMENT_OPTIONS: Array<{
  value: SearchPlacementCategory;
  label: string;
  hint: string;
}> = [
  { value: "target", label: "目标", hint: "按目标点位落图" },
  { value: "own_unit", label: "本单位", hint: "按本单位样式落图" },
  { value: "support_unit", label: "协作单位", hint: "按协作单位样式落图" },
  { value: "dock", label: "码头", hint: "按码头样式落图" },
  { value: "number_label", label: "数字标注", hint: "按数字标注落图" },
  { value: "text_note", label: "文本说明", hint: "按文本说明落图" },
];

function panelSurfaceClassName(widthClass: string) {
  return `absolute right-0 top-[calc(100%+10px)] z-50 ${widthClass} rounded-[26px] border border-white/10 bg-slate-950/96 p-4 shadow-[0_22px_50px_rgba(0,0,0,0.42)] backdrop-blur-xl`;
}

function searchKindLabel(kind: SearchResultItem["kind"]): string {
  if (kind === "geocode") return "地址解析";
  if (kind === "poi") return "地点";
  if (kind === "reverse_geocode") return "逆地理编码";
  return "坐标";
}

function searchSourceLabel(source: SearchResultItem["source"]): string {
  if (source === "qq-geocoder") return "腾讯地理编码";
  if (source === "qq-search") return "腾讯 POI";
  if (source === "qq-reverse") return "腾讯逆地理";
  return "手工坐标";
}

export function TopBar({
  basemaps,
  onSearch,
  onSearchSelect,
  onCreateTask,
  onRenameTask,
  onDeleteTask,
  onSetLayerVisibility,
  onSetActiveEditLayer,
  onExportBackup,
  onExportGeoJson,
  onImportWorkspaceFile,
  onDeleteSelected,
  onClearVisible,
  onUndo,
  onSetCategoryFilter,
  onSetAllCategoryFilters,
}: {
  basemaps: Array<{ id: string; name: string }>;
  onSearch: (query: string) => Promise<SearchResultItem[]>;
  onSearchSelect: (item: SearchResultItem, category: SearchPlacementCategory) => Promise<void>;
  onCreateTask: () => Promise<void>;
  onRenameTask: (taskId: string) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onSetLayerVisibility: (layerId: string, visible: boolean) => void;
  onSetActiveEditLayer: (layerId: string) => void;
  onExportBackup: () => void;
  onExportGeoJson: () => void;
  onImportWorkspaceFile: (file: File) => Promise<void>;
  onDeleteSelected: () => Promise<void>;
  onClearVisible: () => void;
  onUndo: () => Promise<void>;
  onSetCategoryFilter: (category: FeatureCategory, visible: boolean) => Promise<void>;
  onSetAllCategoryFilters: (visible: boolean) => Promise<void>;
}) {
  const appTitle = useWorkbenchStore((state) => state.appTitle);
  const tasks = useWorkbenchStore((state) => state.tasks);
  const visibleLayerIds = useWorkbenchStore((state) => state.visibleLayerIds);
  const activeEditLayerId = useWorkbenchStore((state) => state.activeEditLayerId);
  const activeBasemapId = useWorkbenchStore((state) => state.activeBasemapId);
  const filters = useWorkbenchStore((state) => state.filters);
  const selectedCount = useWorkbenchStore((state) => state.selectedFeatureIds.length);
  const showDetailCards = useWorkbenchStore((state) => state.showDetailCards);
  const workbenchMode = useWorkbenchStore((state) => state.workbenchMode);
  const undoCount = useWorkbenchStore((state) => state.undoStack.length);
  const setActiveBasemapId = useWorkbenchStore((state) => state.setActiveBasemapId);
  const setShowDetailCards = useWorkbenchStore((state) => state.setShowDetailCards);
  const setWorkbenchMode = useWorkbenchStore((state) => state.setWorkbenchMode);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [openPanel, setOpenPanel] = useState<OpenPanel>(null);
  const [pendingSearchItem, setPendingSearchItem] = useState<SearchResultItem | null>(null);
  const [lastSearchPlacement, setLastSearchPlacement] = useState<SearchPlacementCategory>("target");
  const [placingSearchResult, setPlacingSearchResult] = useState(false);

  const searchRef = useRef<HTMLDivElement | null>(null);
  const basemapRef = useRef<HTMLDivElement | null>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const filterRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const activeLayerLabel = useMemo(
    () => getTaskLabel(tasks, activeEditLayerId),
    [activeEditLayerId, tasks],
  );
  const allCategoriesVisible = useMemo(
    () => LEGEND_CATEGORIES.every((category) => filters[category] !== false),
    [filters],
  );

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (target && searchRef.current && !searchRef.current.contains(target)) {
        setResults([]);
        setPendingSearchItem(null);
        setSearchError("");
      }

      if (
        target &&
        ((basemapRef.current && basemapRef.current.contains(target)) ||
          (layerRef.current && layerRef.current.contains(target)) ||
          (filterRef.current && filterRef.current.contains(target)))
      ) {
        return;
      }

      setOpenPanel(null);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenPanel(null);
        setResults([]);
        setPendingSearchItem(null);
        setSearchError("");
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  async function runSearch(): Promise<void> {
    const normalized = query.trim();
    if (!normalized) {
      setResults([]);
      setPendingSearchItem(null);
      setSearchError("");
      return;
    }

    try {
      setLoading(true);
      setPendingSearchItem(null);
      setSearchError("");
      setResults(await onSearch(normalized));
    } catch (error) {
      setResults([]);
      setSearchError(error instanceof Error ? error.message : "地址搜索失败");
    } finally {
      setLoading(false);
    }
  }

  async function placeSearchResult(category: SearchPlacementCategory): Promise<void> {
    if (!pendingSearchItem) return;

    try {
      setPlacingSearchResult(true);
      await onSearchSelect(pendingSearchItem, category);
      setLastSearchPlacement(category);
      setQuery(pendingSearchItem.title);
      setPendingSearchItem(null);
      setSearchError("");
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : "搜索结果落图失败");
    } finally {
      setPlacingSearchResult(false);
    }
  }

  return (
    <header className="relative z-40 border-b border-white/6 bg-slate-950/90 px-5 py-3 backdrop-blur-xl">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-[0.08em] text-slate-50 xl:text-[1.35rem]">
            {appTitle}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <Badge className="border-cyan-400/18 bg-cyan-400/8 text-cyan-100">
              当前编辑图层 · {activeLayerLabel}
            </Badge>
            <Badge className={workbenchMode === "thematic" ? "border-amber-400/24 bg-amber-400/10 text-amber-100" : ""}>
              {workbenchMode === "thematic" ? "专题出图模式" : "普通编辑模式"}
            </Badge>
            {selectedCount > 0 ? <span>当前已选 {selectedCount} 个对象</span> : <span>未选中对象时右侧显示当前视图对象列表</span>}
          </div>
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-3">
          <div ref={searchRef} className="relative min-w-[300px] max-w-[460px] flex-1">
            <div className="flex items-center gap-2">
              <Input
                className="h-11 rounded-2xl border-white/12 bg-slate-950/72 pr-3"
                placeholder="搜索地址、地点或直接输入 lng,lat"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    void runSearch();
                  }
                }}
              />
              <Button
                size="icon"
                className="h-11 w-11 rounded-2xl"
                variant="accent"
                aria-label="搜索"
                onClick={() => void runSearch()}
              >
                <Search className="h-4 w-4" />
              </Button>
            </div>

            {pendingSearchItem ? (
              <div className={panelSurfaceClassName("left-0 w-full")}>
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-100">
                      {pendingSearchItem.title}
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      选择这次搜索落点的标注样式
                    </div>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-9 w-9 rounded-2xl"
                    aria-label="取消搜索落图"
                    onClick={() => setPendingSearchItem(null)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {SEARCH_PLACEMENT_OPTIONS.map((option) => {
                    const active = option.value === lastSearchPlacement;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        disabled={placingSearchResult}
                        className={`rounded-2xl border px-3 py-3 text-left transition ${
                          active
                            ? "border-cyan-300/24 bg-cyan-300/8"
                            : "border-white/10 bg-white/[0.03] hover:border-white/16 hover:bg-white/[0.06]"
                        } ${placingSearchResult ? "cursor-wait opacity-70" : ""}`}
                        onClick={() => {
                          void placeSearchResult(option.value);
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-slate-100">{option.label}</span>
                          {active ? <Check className="h-4 w-4 text-cyan-200" /> : null}
                        </div>
                        <div className="mt-1 text-xs text-slate-400">{option.hint}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 text-xs text-slate-500">
                  默认会记住上一次使用的样式，本次高亮项为默认选择。
                </div>
              </div>
            ) : results.length > 0 || loading || searchError ? (
              <div className={panelSurfaceClassName("left-0 w-full")}>
                {loading ? (
                  <div className="px-3 py-4 text-sm text-slate-400">腾讯搜索中…</div>
                ) : searchError ? (
                  <div className="px-3 py-4 text-sm text-red-200">{searchError}</div>
                ) : (
                  <div className="space-y-1">
                    {results.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="flex w-full items-start rounded-2xl border border-transparent px-3 py-3 text-left transition hover:border-white/10 hover:bg-white/6"
                        onClick={() => {
                          setPendingSearchItem(item);
                          setResults([]);
                          setSearchError("");
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="truncate text-sm font-medium text-slate-100">{item.title}</div>
                            <Badge className="border-white/10 bg-white/5 text-slate-200">
                              {searchKindLabel(item.kind)}
                            </Badge>
                            {item.needsConfirm ? (
                              <Badge className="border-amber-400/24 bg-amber-400/10 text-amber-100">
                                需确认
                              </Badge>
                            ) : null}
                          </div>
                          {item.subtitle ? <div className="mt-1 text-sm text-slate-300">{item.subtitle}</div> : null}
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] tracking-[0.12em] text-slate-500">
                            <span>{searchSourceLabel(item.source)}</span>
                            {typeof item.reliability === "number" ? <span>可信度 {item.reliability}</span> : null}
                            {item.level ? <span>级别 {item.level}</span> : null}
                            <span>
                              {item.lngLat[0].toFixed(6)}, {item.lngLat[1].toFixed(6)}
                            </span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>

          <Button className="h-11 rounded-2xl px-4" disabled={undoCount === 0} onClick={() => void onUndo()}>
            <RotateCcw className="h-4 w-4" />
            撤销
          </Button>

          <Button
            className="h-11 rounded-2xl px-4"
            variant={workbenchMode === "thematic" ? "accent" : "default"}
            onClick={() => setWorkbenchMode(workbenchMode === "thematic" ? "standard" : "thematic")}
          >
            专题出图
          </Button>

          <Button
            className="h-11 rounded-2xl px-4"
            variant={showDetailCards ? "accent" : "default"}
            onClick={() => setShowDetailCards(!showDetailCards)}
          >
            详细信息
          </Button>

          <div ref={filterRef} className="relative">
            <Button
              className="h-11 rounded-2xl px-4"
              variant={openPanel === "filters" || !allCategoriesVisible ? "accent" : "default"}
              onClick={() => setOpenPanel((current) => (current === "filters" ? null : "filters"))}
            >
              <ListFilter className="h-4 w-4" />
              标注显示
            </Button>
            {openPanel === "filters" ? (
              <div className={panelSurfaceClassName("w-[320px]")}>
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-100">标注显示</h2>
                    <p className="mt-1 text-sm text-slate-400">控制各类别在地图、列表和详细信息中的显示。</p>
                  </div>
                  <Badge>{allCategoriesVisible ? "全部显示" : "已筛选"}</Badge>
                </div>

                <div className="mb-4 flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" onClick={() => void onSetAllCategoryFilters(true)}>
                    全选
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void onSetAllCategoryFilters(false)}>
                    全部隐藏
                  </Button>
                </div>

                <div className="space-y-2">
                  {LEGEND_CATEGORIES.map((category) => {
                    const visible = filters[category] !== false;
                    return (
                      <label
                        key={category}
                        className={`flex items-center gap-3 rounded-2xl border px-3 py-3 transition ${
                          visible
                            ? "border-white/10 bg-white/[0.04]"
                            : "border-white/8 bg-white/[0.02] opacity-65"
                        }`}
                      >
                        <span className="flex h-9 w-10 items-center justify-center rounded-xl bg-white/[0.03]">
                          <MapSymbol category={category} size={24} />
                        </span>
                        <span className="min-w-0 flex-1 text-sm text-slate-100">
                          {getCategoryLabel(category)}
                        </span>
                        <input
                          className="h-4 w-4 accent-cyan-300"
                          type="checkbox"
                          checked={visible}
                          onChange={(event) => void onSetCategoryFilter(category, event.target.checked)}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <div ref={basemapRef} className="relative">
            <Button
              className="h-11 rounded-2xl px-4"
              variant={openPanel === "basemap" ? "accent" : "default"}
              onClick={() => setOpenPanel((current) => (current === "basemap" ? null : "basemap"))}
            >
              <Map className="h-4 w-4" />
              底图
            </Button>
            {openPanel === "basemap" ? (
              <div className={panelSurfaceClassName("w-[268px]")}>
                <div className="mb-3">
                  <div className="text-sm font-semibold text-slate-100">底图切换</div>
                  <div className="mt-1 text-xs text-slate-400">
                    腾讯街道、纯卫星和混合底图统一在这里切换。
                  </div>
                </div>
                <div className="space-y-2">
                  {basemaps.map((basemap) => {
                    const active = basemap.id === activeBasemapId;
                    return (
                      <button
                        key={basemap.id}
                        type="button"
                        className={`flex w-full items-center justify-between rounded-2xl border px-3 py-3 text-left transition ${
                          active
                            ? "border-cyan-300/24 bg-cyan-300/8"
                            : "border-white/10 bg-white/[0.03] hover:border-white/16 hover:bg-white/[0.06]"
                        }`}
                        onClick={() => {
                          setActiveBasemapId(basemap.id);
                          setOpenPanel(null);
                        }}
                      >
                        <div>
                          <div className="text-sm font-medium text-slate-100">{basemap.name}</div>
                          <div className="mt-1 text-xs text-slate-500">
                            {basemap.id === "street"
                              ? "腾讯明亮街道底图"
                              : basemap.id === "satellite"
                                ? "腾讯纯净高清卫星底图"
                                : "腾讯卫星底图叠加路网"}
                          </div>
                        </div>
                        {active ? <Check className="h-4 w-4 text-cyan-200" /> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          <div ref={layerRef} className="relative">
            <Button
              className="h-11 rounded-2xl px-4"
              variant={openPanel === "layers" ? "accent" : "default"}
              onClick={() => setOpenPanel((current) => (current === "layers" ? null : "layers"))}
            >
              <Layers3 className="h-4 w-4" />
              图层
            </Button>
            {openPanel === "layers" ? (
              <div className={panelSurfaceClassName("w-[348px]")}>
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-100">图层管理</h2>
                    <p className="mt-1 text-sm text-slate-400">可见图层与当前编辑图层分开管理。</p>
                  </div>
                  <Badge>编辑中 · {activeLayerLabel}</Badge>
                </div>

                <div className="space-y-2.5">
                  <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-medium text-slate-100">基础图层</div>
                        <div className="mt-1 text-xs tracking-[0.14em] text-slate-500">常驻底稿对象</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <input
                          className="h-4 w-4 accent-cyan-300"
                          type="checkbox"
                          checked={visibleLayerIds.includes(baseLayerId)}
                          onChange={(event) => onSetLayerVisibility(baseLayerId, event.target.checked)}
                        />
                        <input
                          className="h-4 w-4 accent-amber-300"
                          type="radio"
                          name="edit-layer"
                          checked={activeEditLayerId === baseLayerId}
                          onChange={() => onSetActiveEditLayer(baseLayerId)}
                        />
                      </div>
                    </div>
                  </div>

                  {tasks.map((task) => (
                    <div key={task.id} className="rounded-2xl border border-white/10 bg-white/5 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-slate-100">{task.name}</div>
                          <div className="mt-1 text-xs tracking-[0.14em] text-slate-500">任务图层</div>
                        </div>
                        <div className="flex items-center gap-3">
                          <input
                            className="h-4 w-4 accent-cyan-300"
                            type="checkbox"
                            checked={visibleLayerIds.includes(task.id)}
                            onChange={(event) => onSetLayerVisibility(task.id, event.target.checked)}
                          />
                          <input
                            className="h-4 w-4 accent-amber-300"
                            type="radio"
                            name="edit-layer"
                            checked={activeEditLayerId === task.id}
                            onChange={() => onSetActiveEditLayer(task.id)}
                          />
                        </div>
                      </div>
                      <div className="mt-3 flex gap-2">
                        <Button size="sm" variant="ghost" onClick={() => void onRenameTask(task.id)}>
                          重命名
                        </Button>
                        <Button size="sm" variant="danger" onClick={() => void onDeleteTask(task.id)}>
                          删除
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button className="rounded-2xl" variant="accent" onClick={() => void onCreateTask()}>
                    新建任务
                  </Button>
                  <Button className="rounded-2xl" variant="ghost" onClick={onClearVisible}>
                    清空可见
                  </Button>
                </div>

                <div className="mt-4 border-t border-white/10 pt-4">
                  <div className="mb-3 text-sm font-semibold text-slate-100">本地备份</div>
                  <div className="grid grid-cols-3 gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-2xl"
                      onClick={onExportBackup}
                    >
                      <Download className="h-4 w-4" />
                      备份
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-2xl"
                      onClick={onExportGeoJson}
                    >
                      <FileDown className="h-4 w-4" />
                      GeoJSON
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-2xl"
                      onClick={() => importInputRef.current?.click()}
                    >
                      <FileInput className="h-4 w-4" />
                      导入
                    </Button>
                  </div>
                  <input
                    ref={importInputRef}
                    className="hidden"
                    type="file"
                    accept=".json,.geojson,application/json,application/geo+json"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      if (file) void onImportWorkspaceFile(file);
                      event.currentTarget.value = "";
                    }}
                  />
                </div>
              </div>
            ) : null}
          </div>

          <Button
            className="h-11 rounded-2xl px-4"
            variant="danger"
            disabled={selectedCount === 0}
            onClick={() => void onDeleteSelected()}
          >
            <Trash2 className="h-4 w-4" />
            删除
          </Button>
        </div>
      </div>
    </header>
  );
}
