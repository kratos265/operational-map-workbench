import { useEffect, useMemo, useState } from "react";
import { ImagePlus, LocateFixed, Lock, Magnet, Trash2, Unlock } from "lucide-react";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";
import { getAttachments } from "../../utils/storage";
import { formatBytes, formatDateTime, formatNumber } from "../../utils/format";
import { featureLngLat } from "../../utils/geojson";
import {
  AREA_NUMBER_LABEL_TEXT_HALO_WIDTH,
  AREA_NUMBER_LABEL_TEXT_SIZE,
  NUMBER_LABEL_TEXT_COLOR,
  NUMBER_LABEL_TEXT_HALO_COLOR,
  NUMBER_LABEL_TEXT_HALO_WIDTH,
  NUMBER_LABEL_TEXT_SIZE,
} from "../../config/numberLabelStyle";
import {
  createAttachmentPreviewAsset,
  type AttachmentPreviewAsset,
} from "../../utils/mediaPreview";
import { getCategoryLabel } from "../../map/featureStyles";
import type { AttachmentRecord, BusinessFeature, FeatureCategory } from "../../types";
import { useWorkbenchStore, getRightPanelMode } from "../../workbench/store";
import {
  BUSINESS_CATEGORY_OPTIONS,
  COLOR_SWATCH_OPTIONS,
  LINE_WIDTH_OPTIONS,
} from "../../workbench/constants";
import {
  createSelectionSummary,
  getCurrentViewFeatures,
  getSelectedFeatures,
} from "../../workbench/helpers";
import { createLegendItemFromFeature } from "../../workbench/thematic";
import { getBoundarySegments } from "../../workbench/boundarySegments";
import { isJurisdictionBoundaryFeature, isManagedDemoFeature } from "../../workbench/taskPresets";
import { MapSymbol } from "./MapSymbol";
import { AttachmentPreviewDialog } from "./AttachmentPreviewDialog";
import { ColorSwatchPicker } from "./StylePickers";
import { ThematicPanel } from "./ThematicPanel";

type SaveFeaturePayload = {
  title: string;
  desc: string;
  category: FeatureCategory;
  stylePatch: {
    color?: string;
    strokeColor?: string;
    textColor?: string;
    textSize?: number;
    textHaloColor?: string;
    textHaloWidth?: number;
    lineWidth?: number;
    fillOpacity?: number;
    lineDash?: number[];
    labelPlacement?: "right" | "bottom";
    showCenterIcon?: boolean;
  };
};

const TEXT_SIZE_OPTIONS = [16, 20, 24, 28, 34, 42];

function geometryLabel(feature: BusinessFeature): string {
  if (feature.geometry.type === "Point") return "点";
  if (feature.geometry.type === "LineString" || feature.geometry.type === "MultiLineString") return "线";
  return "面";
}

function formatCoordinates(feature: BusinessFeature): string {
  const point = featureLngLat(feature);
  if (!point) return "-";
  return `${point[0].toFixed(6)}, ${point[1].toFixed(6)}`;
}

function metricRows(feature: BusinessFeature): string[] {
  const metrics = feature.properties.metrics;
  const rows: string[] = [];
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
  return rows;
}

function getEditableCategoryOptions(feature: BusinessFeature): Array<{ value: FeatureCategory; label: string }> {
  if (feature.properties.category === "flow_arrow") {
    return [{ value: "flow_arrow", label: getCategoryLabel("flow_arrow") }];
  }
  if (
    feature.geometry.type === "Point" &&
    (feature.properties.category === "text_note" ||
      feature.properties.category === "number_label")
  ) {
    return [
      {
        value: feature.properties.category,
        label: getCategoryLabel(feature.properties.category),
      },
    ];
  }
  if (
    feature.properties.category === "measure_area" ||
    feature.properties.category === "measure_distance"
  ) {
    return [{ value: feature.properties.category, label: getCategoryLabel(feature.properties.category) }];
  }
  if (feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon") {
    return [
      ...BUSINESS_CATEGORY_OPTIONS.map((item) => ({
        value: item.value,
        label: item.label,
      })),
      { value: "number_label", label: getCategoryLabel("number_label") },
    ];
  }
  return BUSINESS_CATEGORY_OPTIONS.map((item) => ({
    value: item.value,
    label: item.label,
  }));
}

function AttachmentThumb({
  attachment,
  onPreview,
}: {
  attachment: AttachmentRecord;
  onPreview: () => void;
}) {
  const [asset, setAsset] = useState<AttachmentPreviewAsset | null>(null);

  useEffect(() => {
    let cancelled = false;
    let cleanup = () => {};

    void createAttachmentPreviewAsset(attachment).then((nextAsset) => {
      if (cancelled) {
        nextAsset.cleanup();
        return;
      }
      cleanup = nextAsset.cleanup;
      setAsset(nextAsset);
    });

    return () => {
      cancelled = true;
      cleanup();
      setAsset(null);
    };
  }, [attachment]);

  if (!asset) {
    return <div className="h-24 w-24 rounded-[22px] border border-white/10 bg-slate-900/90" />;
  }

  return (
    <button
      type="button"
      className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-[22px] border border-white/10 bg-slate-900/92 p-1.5 transition hover:border-white/18 hover:bg-slate-900"
      onClick={onPreview}
    >
      <img
        className="h-full w-full rounded-[16px] object-contain"
        src={asset.previewUrl}
        alt={attachment.name}
      />
      {asset.mediaType === "video" ? (
        <span className="pointer-events-none absolute bottom-2 right-2 rounded-full border border-white/10 bg-slate-950/82 px-2 py-0.5 text-[10px] font-semibold tracking-[0.12em] text-cyan-100/82">
          视频
        </span>
      ) : null}
    </button>
  );
}

export function RightPanel({
  onSaveFeature,
  onUploadAttachments,
  onDeleteAttachment,
  onFocusFeature,
  onDeleteSelected,
  onCapturePng,
  onCapturePdf,
}: {
  onSaveFeature: (id: string, values: SaveFeaturePayload) => Promise<void>;
  onUploadAttachments: (featureId: string, files: File[]) => Promise<void>;
  onDeleteAttachment: (featureId: string, attachmentId: string) => Promise<void>;
  onFocusFeature: (id: string) => Promise<void>;
  onDeleteSelected: () => Promise<void>;
  onCapturePng: () => Promise<void>;
  onCapturePdf: () => Promise<void>;
}) {
  const state = useWorkbenchStore();
  const mode = getRightPanelMode(state);
  const currentViewFeatures = useMemo(() => getCurrentViewFeatures(state), [state]);
  const selectedFeatures = useMemo(() => getSelectedFeatures(state), [state]);
  const selectedFeature =
    state.primarySelectedFeatureId && mode === "detail"
      ? selectedFeatures[0] ?? null
      : null;

  const [attachments, setAttachments] = useState<AttachmentRecord[]>([]);
  const [previewAttachment, setPreviewAttachment] = useState<AttachmentRecord | null>(null);
  const [activeTab, setActiveTab] = useState<"objects" | "thematic">("objects");
  const [formState, setFormState] = useState<{
    title: string;
    desc: string;
    category: FeatureCategory;
    color: string;
    strokeColor: string;
    textColor: string;
    textSize: string;
    textHaloColor: string;
    lineWidth: string;
    fillOpacity: string;
    lineStyle: "solid" | "dashed";
    labelPlacement: "right" | "bottom";
    showCenterIcon: boolean;
  } | null>(null);

  useEffect(() => {
    if (state.workbenchMode === "thematic") {
      setActiveTab("thematic");
    }
  }, [state.workbenchMode]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedFeature) {
      setAttachments([]);
      return;
    }
    void getAttachments(selectedFeature.properties.attachmentIds ?? []).then((rows) => {
      if (!cancelled) {
        setAttachments(rows);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedFeature]);

  useEffect(() => {
    if (!selectedFeature) {
      setFormState(null);
      return;
    }

    const isNumberLabel = selectedFeature.properties.category === "number_label";
    const isAreaNumberLabel =
      isNumberLabel &&
      (selectedFeature.geometry.type === "Polygon" ||
        selectedFeature.geometry.type === "MultiPolygon");
    setFormState({
      title: selectedFeature.properties.title,
      desc: selectedFeature.properties.desc,
      category: selectedFeature.properties.category,
      color: selectedFeature.properties.style.color ?? "#ef4444",
      strokeColor:
        selectedFeature.properties.style.strokeColor ??
        selectedFeature.properties.style.color ??
        "#f97316",
      textColor:
        selectedFeature.properties.style.textColor ??
        (isNumberLabel ? NUMBER_LABEL_TEXT_COLOR : "#f8fafc"),
      textSize: String(
        selectedFeature.properties.style.textSize ??
          (isAreaNumberLabel
            ? AREA_NUMBER_LABEL_TEXT_SIZE
            : isNumberLabel
              ? NUMBER_LABEL_TEXT_SIZE
              : TEXT_SIZE_OPTIONS[2]),
      ),
      textHaloColor:
        selectedFeature.properties.style.textHaloColor ??
        (isNumberLabel ? NUMBER_LABEL_TEXT_HALO_COLOR : "#0f172a"),
      lineWidth: String(selectedFeature.properties.style.lineWidth ?? LINE_WIDTH_OPTIONS[1].value),
      fillOpacity: String(selectedFeature.properties.style.fillOpacity ?? 0.22),
      lineStyle: selectedFeature.properties.style.lineDash?.length ? "dashed" : "solid",
      labelPlacement: selectedFeature.properties.style.labelPlacement === "bottom" ? "bottom" : "right",
      showCenterIcon: selectedFeature.properties.style.showCenterIcon !== false,
    });
  }, [selectedFeature]);

  function buildStylePatch(feature: BusinessFeature, values: NonNullable<typeof formState>) {
    if (
      (feature.geometry.type === "LineString" || feature.geometry.type === "MultiLineString") &&
      feature.properties.category !== "measure_distance"
    ) {
      return {
        color: values.strokeColor,
        strokeColor: values.strokeColor,
        lineWidth: Number(values.lineWidth),
        lineDash: values.lineStyle === "dashed" ? [2.2, 1.6] : [],
      };
    }

    if (
      feature.geometry.type === "Point" &&
      (feature.properties.category === "text_note" || feature.properties.category === "number_label")
    ) {
      return {
        textColor: values.textColor,
        textSize: Number(values.textSize),
        textHaloColor: values.textHaloColor,
        textHaloWidth:
          values.category === "number_label" ? NUMBER_LABEL_TEXT_HALO_WIDTH : 1.6,
      };
    }

    if (feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon") {
      return {
        color: values.color,
        strokeColor: values.strokeColor,
        fillOpacity: Number(values.fillOpacity),
        showCenterIcon: values.category === "number_label" ? false : values.showCenterIcon,
        ...(values.category === "number_label"
          ? {
              textColor: values.textColor,
              textSize: Number(values.textSize),
              textHaloColor: values.textHaloColor,
              textHaloWidth: AREA_NUMBER_LABEL_TEXT_HALO_WIDTH,
            }
          : {}),
      };
    }

    return {
      color: values.color,
      strokeColor: feature.geometry.type === "Point" ? undefined : values.strokeColor,
      labelPlacement:
        feature.geometry.type === "Point"
          ? values.category === "own_unit"
            ? values.labelPlacement
            : undefined
          : undefined,
    };
  }

  function renderObjectRow(feature: BusinessFeature, active = false) {
    return (
      <button
        key={feature.properties.id}
        type="button"
        className="flex w-full items-center gap-3 rounded-2xl border border-white/8 bg-white/[0.03] px-3 py-3 text-left transition hover:border-white/12 hover:bg-white/[0.06]"
        onClick={() => void onFocusFeature(feature.properties.id)}
      >
        <MapSymbol category={feature.properties.category} size={26} selected={active} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-slate-100">
            {feature.properties.title || "未命名对象"}
          </div>
          <div className="mt-1 text-xs tracking-[0.08em] text-slate-500">
            {getCategoryLabel(feature.properties.category)} · {geometryLabel(feature)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            更新于 {formatDateTime(feature.properties.updatedAt)}
          </div>
        </div>
        <LocateFixed className="h-4 w-4 shrink-0 text-slate-400" />
      </button>
    );
  }

  const isPointTextSelection =
    selectedFeature?.geometry.type === "Point" &&
    (selectedFeature?.properties.category === "text_note" ||
      selectedFeature?.properties.category === "number_label");
  const isLineSelection =
    (selectedFeature?.geometry.type === "LineString" ||
      selectedFeature?.geometry.type === "MultiLineString") &&
    selectedFeature?.properties.category !== "measure_distance";
  const isAreaSelection =
    selectedFeature?.geometry.type === "Polygon" || selectedFeature?.geometry.type === "MultiPolygon";
  const showTextStyleControls = isPointTextSelection || formState?.category === "number_label";
  const isOwnUnitPoint =
    selectedFeature?.geometry.type === "Point" && formState?.category === "own_unit";
  const isJurisdictionFeature = Boolean(selectedFeature && isJurisdictionBoundaryFeature(selectedFeature));
  const isBoundaryLocked = isJurisdictionFeature && state.boundaryEditorSettings.locked;
  const boundarySegments = selectedFeature ? getBoundarySegments(selectedFeature) : [];
  const activeBoundarySegmentId =
    boundarySegments.find((segment) => segment.id === state.boundaryEditorSettings.activeSegmentId)?.id ??
    boundarySegments[0]?.id ??
    null;
  const isReadOnlyFeature = Boolean(
    selectedFeature && (isManagedDemoFeature(selectedFeature) || isBoundaryLocked),
  );

  return (
    <aside className="flex h-[40vh] w-full shrink-0 flex-col border-t border-white/6 bg-slate-950/84 backdrop-blur-xl xl:h-full xl:w-[370px] xl:border-l xl:border-t-0">
      <div className="border-b border-white/6 px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs font-semibold tracking-[0.18em] text-cyan-100/70">
            {activeTab === "objects" ? "对象面板" : "专题面板"}
          </div>
          <div className="inline-flex rounded-2xl border border-white/10 bg-white/[0.04] p-1">
            <button
              type="button"
              className={`rounded-xl px-3 py-2 text-sm transition ${
                activeTab === "objects"
                  ? "bg-cyan-300/12 text-cyan-50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              onClick={() => setActiveTab("objects")}
            >
              对象
            </button>
            <button
              type="button"
              className={`rounded-xl px-3 py-2 text-sm transition ${
                activeTab === "thematic"
                  ? "bg-amber-300/12 text-amber-50"
                  : "text-slate-400 hover:text-slate-200"
              }`}
              onClick={() => setActiveTab("thematic")}
            >
              出图
            </button>
          </div>
        </div>
        <h2 className="mt-3 text-xl font-semibold text-slate-100">
          {activeTab === "thematic"
            ? "专题出图"
            : mode === "browse"
              ? "当前视图对象"
              : mode === "detail"
                ? selectedFeature?.properties.title || "对象详情"
                : "多选对象"}
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-400">
          {activeTab === "thematic"
            ? "维护标题、副标题、右下角说明区和高清导出设置。"
            : mode === "browse"
              ? `当前视图 ${currentViewFeatures.length} 个对象`
              : createSelectionSummary(selectedFeatures, state.tasks)}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {activeTab === "thematic" ? (
          <ThematicPanel
            selectedFeature={selectedFeature}
            onCapturePng={onCapturePng}
            onCapturePdf={onCapturePdf}
          />
        ) : null}

        {activeTab === "objects" && mode === "browse" ? (
          <div className="space-y-3">
            {currentViewFeatures.length === 0 ? (
              <div className="rounded-[28px] border border-dashed border-white/10 bg-white/[0.03] px-4 py-6 text-sm leading-6 text-slate-400">
                当前视图没有可见对象。可以先切换任务图层，或直接在地图上进行标绘。
              </div>
            ) : (
              currentViewFeatures.map((feature) => renderObjectRow(feature))
            )}
          </div>
        ) : null}

        {activeTab === "objects" && mode === "multi" ? (
          <div className="space-y-4">
            <div className="rounded-[28px] border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-slate-100">已选中 {selectedFeatures.length} 个对象</div>
                  <div className="mt-1 text-sm text-slate-400">
                    当前仅显示批量操作的最小信息，单对象详情已隐藏。
                  </div>
                </div>
                <Button variant="danger" onClick={() => void onDeleteSelected()}>
                  <Trash2 className="h-4 w-4" />
                  批量删除
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              {selectedFeatures.map((feature) => renderObjectRow(feature, true))}
            </div>
          </div>
        ) : null}

        {activeTab === "objects" && mode === "detail" && selectedFeature && formState ? (
          <div className="space-y-4">
            <div className="rounded-[28px] border border-white/10 bg-white/[0.03] p-4">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.24em] text-cyan-100/60">对象详情</p>
                  <h3 className="mt-2 text-lg font-semibold text-slate-100">
                    {selectedFeature.properties.title || "对象详情"}
                  </h3>
                </div>
                <Badge>{getCategoryLabel(selectedFeature.properties.category)}</Badge>
              </div>

              <div className="space-y-4">
                {isReadOnlyFeature ? (
                  <div className="rounded-2xl border border-amber-300/16 bg-amber-300/10 px-4 py-3 text-sm text-amber-50/88">
                    当前对象属于固定任务，只允许查看和定位，不允许编辑、删除或修改附件。
                  </div>
                ) : null}

                {isJurisdictionFeature ? (
                  <div className="space-y-3 rounded-2xl border border-cyan-300/16 bg-cyan-300/10 px-4 py-3 text-sm leading-6 text-cyan-50/88">
                    <div>
                      {isBoundaryLocked
                        ? "示例边界已锁定。解锁后先选择一个分段，再拖动节点、加点或删点；编辑后会自动保存。"
                        : "已进入示例区域分段编辑。一次只显示一个分段的节点，避免整条边界节点过多导致吸附混乱。"}
                    </div>
                    {boundarySegments.length > 0 ? (
                      <label className="grid gap-2">
                        <span className="text-xs font-semibold tracking-[0.14em] text-cyan-50/72">编辑分段</span>
                        <select
                          className="h-10 rounded-2xl border border-cyan-100/15 bg-slate-950/74 px-3 text-sm text-cyan-50 outline-none transition focus:border-cyan-200/45"
                          value={activeBoundarySegmentId ?? ""}
                          onChange={(event) =>
                            state.setBoundaryEditorSettings({
                              activeSegmentId: event.target.value || null,
                            })
                          }
                        >
                          {boundarySegments.map((segment) => (
                            <option key={segment.id} value={segment.id}>
                              {segment.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={isBoundaryLocked ? "accent" : "default"}
                        onClick={() =>
                          state.setBoundaryEditorSettings({ locked: !state.boundaryEditorSettings.locked })
                        }
                      >
                        {isBoundaryLocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                        {isBoundaryLocked ? "解锁边界" : "锁定边界"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={state.boundaryEditorSettings.snapEnabled ? "accent" : "default"}
                        onClick={() =>
                          state.setBoundaryEditorSettings({
                            snapEnabled: !state.boundaryEditorSettings.snapEnabled,
                          })
                        }
                      >
                        <Magnet className="h-4 w-4" />
                        {state.boundaryEditorSettings.snapEnabled ? "吸附开启" : "吸附关闭"}
                      </Button>
                      <label className="flex items-center gap-2 text-xs text-cyan-50/80">
                        <span>吸附距离</span>
                        <Input
                          className="h-8 w-20 px-2 text-xs"
                          type="number"
                          min={4}
                          max={48}
                          step={1}
                          value={state.boundaryEditorSettings.snapDistance}
                          onChange={(event) =>
                            state.setBoundaryEditorSettings({
                              snapDistance: Number(event.target.value),
                            })
                          }
                        />
                        <span>像素</span>
                      </label>
                    </div>
                  </div>
                ) : null}

                <label className="grid gap-2">
                  <span className="text-xs font-medium tracking-[0.14em] text-slate-500">
                    {selectedFeature.properties.category === "number_label"
                      ? "编号内容"
                      : isPointTextSelection
                        ? "文本内容"
                        : "名称"}
                  </span>
                  <Input
                    value={formState.title}
                    onChange={(event) =>
                      setFormState((current) => (current ? { ...current, title: event.target.value } : current))
                    }
                  />
                </label>

                <label className="grid gap-2">
                  <span className="text-xs font-medium tracking-[0.14em] text-slate-500">类别</span>
                  <select
                    className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                    value={formState.category}
                    onChange={(event) => {
                      const category = event.target.value as FeatureCategory;
                      setFormState((current) =>
                        current
                          ? {
                              ...current,
                              category,
                              ...(category === "number_label"
                                ? {
                                    textSize: String(
                                      selectedFeature.geometry.type === "Polygon" ||
                                        selectedFeature.geometry.type === "MultiPolygon"
                                        ? AREA_NUMBER_LABEL_TEXT_SIZE
                                        : NUMBER_LABEL_TEXT_SIZE,
                                    ),
                                    textColor: current.textColor || NUMBER_LABEL_TEXT_COLOR,
                                    textHaloColor:
                                      current.textHaloColor || NUMBER_LABEL_TEXT_HALO_COLOR,
                                  }
                                : {}),
                            }
                          : current,
                      );
                    }}
                  >
                    {getEditableCategoryOptions(selectedFeature).map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="grid gap-2">
                  <span className="text-xs font-medium tracking-[0.14em] text-slate-500">说明</span>
                  <Textarea
                    value={formState.desc}
                    onChange={(event) =>
                      setFormState((current) => (current ? { ...current, desc: event.target.value } : current))
                    }
                  />
                </label>

                {isLineSelection ? (
                  <div className="space-y-4">
                    <div className="grid gap-2">
                      <span className="text-xs font-medium tracking-[0.14em] text-slate-500">线色</span>
                      <ColorSwatchPicker
                        options={COLOR_SWATCH_OPTIONS}
                        value={formState.strokeColor}
                        className="gap-1.5"
                        onChange={(value) =>
                          setFormState((current) =>
                            current ? { ...current, strokeColor: value } : current,
                          )
                        }
                      />
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="grid gap-2">
                        <span className="text-xs font-medium tracking-[0.14em] text-slate-500">线宽</span>
                        <div className="flex h-11 items-center gap-2 rounded-2xl border border-white/10 bg-slate-950/70 px-3">
                          <span className="flex w-9 justify-center">
                            <span
                              className="block w-7 rounded-full bg-slate-100"
                              style={{ height: `${Math.max(Number(formState.lineWidth), 2)}px` }}
                            />
                          </span>
                          <select
                            className="h-full min-w-0 flex-1 bg-transparent text-sm text-slate-100 outline-none"
                            value={formState.lineWidth}
                            onChange={(event) =>
                              setFormState((current) =>
                                current ? { ...current, lineWidth: event.target.value } : current,
                              )
                            }
                          >
                            {LINE_WIDTH_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <label className="grid gap-2">
                        <span className="text-xs font-medium tracking-[0.14em] text-slate-500">线型</span>
                        <select
                          className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                          value={formState.lineStyle}
                          onChange={(event) =>
                            setFormState((current) =>
                              current
                                ? { ...current, lineStyle: event.target.value as "solid" | "dashed" }
                                : current,
                            )
                          }
                        >
                          <option value="solid">实线</option>
                          <option value="dashed">虚线</option>
                        </select>
                      </label>
                    </div>
                  </div>
                ) : null}

                {showTextStyleControls ? (
                  <div className="space-y-4">
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="grid gap-2">
                        <span className="text-xs font-medium tracking-[0.14em] text-slate-500">文字色</span>
                        <ColorSwatchPicker
                          options={COLOR_SWATCH_OPTIONS}
                          value={formState.textColor}
                          className="gap-1.5"
                          onChange={(value) =>
                            setFormState((current) =>
                              current ? { ...current, textColor: value } : current,
                            )
                          }
                        />
                      </div>

                      <div className="grid gap-2">
                        <span className="text-xs font-medium tracking-[0.14em] text-slate-500">描边 / 光晕</span>
                        <ColorSwatchPicker
                          options={COLOR_SWATCH_OPTIONS}
                          value={formState.textHaloColor}
                          className="gap-1.5"
                          onChange={(value) =>
                            setFormState((current) =>
                              current ? { ...current, textHaloColor: value } : current,
                            )
                          }
                        />
                      </div>
                    </div>

                    <label className="grid gap-2">
                      <span className="text-xs font-medium tracking-[0.14em] text-slate-500">字号</span>
                      <select
                        className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                        value={formState.textSize}
                        onChange={(event) =>
                          setFormState((current) =>
                            current ? { ...current, textSize: event.target.value } : current,
                          )
                        }
                      >
                        {TEXT_SIZE_OPTIONS.map((size) => (
                          <option key={size} value={size}>
                            {size}px
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : null}

                {!isLineSelection && !isPointTextSelection ? (
                  <div className="space-y-4">
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="grid gap-2">
                        <span className="text-xs font-medium tracking-[0.14em] text-slate-500">
                          {isAreaSelection ? "填充颜色" : "主色"}
                        </span>
                        <ColorSwatchPicker
                          options={COLOR_SWATCH_OPTIONS}
                          value={formState.color}
                          className="gap-1.5"
                          onChange={(value) =>
                            setFormState((current) =>
                              current ? { ...current, color: value } : current,
                            )
                          }
                        />
                      </div>

                      {isAreaSelection ? (
                        <div className="grid gap-2">
                          <span className="text-xs font-medium tracking-[0.14em] text-slate-500">边框颜色</span>
                          <ColorSwatchPicker
                            options={COLOR_SWATCH_OPTIONS}
                            value={formState.strokeColor}
                            className="gap-1.5"
                            onChange={(value) =>
                              setFormState((current) =>
                                current ? { ...current, strokeColor: value } : current,
                              )
                            }
                          />
                        </div>
                      ) : null}
                    </div>

                    {isOwnUnitPoint ? (
                      <label className="grid gap-2">
                        <span className="text-xs font-medium tracking-[0.14em] text-slate-500">名称位置</span>
                        <select
                          className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                          value={formState.labelPlacement}
                          onChange={(event) =>
                            setFormState((current) =>
                              current
                                ? {
                                    ...current,
                                    labelPlacement: event.target.value as "right" | "bottom",
                                  }
                                : current,
                            )
                          }
                        >
                          <option value="right">右侧</option>
                          <option value="bottom">下方</option>
                        </select>
                      </label>
                    ) : null}

                    {isAreaSelection ? (
                      <div className="space-y-3">
                        <label className="grid gap-2">
                          <span className="text-xs font-medium tracking-[0.14em] text-slate-500">面区透明度</span>
                          <div className="rounded-2xl border border-white/10 bg-slate-950/48 px-3 py-3">
                            <input
                              className="w-full accent-cyan-300"
                              type="range"
                              min="0"
                              max="0.8"
                              step="0.05"
                              value={formState.fillOpacity}
                              onChange={(event) =>
                                setFormState((current) =>
                                  current ? { ...current, fillOpacity: event.target.value } : current,
                                )
                              }
                            />
                            <div className="mt-2 text-sm text-slate-400">
                              当前透明度 {Math.round(Number(formState.fillOpacity) * 100)}%
                            </div>
                          </div>
                        </label>

                        {formState.category !== "number_label" ? (
                          <label className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-950/48 px-3 py-3 text-sm text-slate-200">
                            <span>显示面中心图标</span>
                            <input
                              className="h-4 w-4 accent-cyan-300"
                              type="checkbox"
                              checked={formState.showCenterIcon}
                              onChange={(event) =>
                                setFormState((current) =>
                                  current ? { ...current, showCenterIcon: event.target.checked } : current,
                                )
                              }
                            />
                          </label>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="grid gap-3 rounded-2xl border border-white/8 bg-slate-950/44 p-3 text-sm text-slate-300">
                  <div>坐标: {formatCoordinates(selectedFeature)}</div>
                  <div>几何: {geometryLabel(selectedFeature)}</div>
                  <div>创建: {formatDateTime(selectedFeature.properties.createdAt)}</div>
                  <div>更新: {formatDateTime(selectedFeature.properties.updatedAt)}</div>
                  {metricRows(selectedFeature).length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {metricRows(selectedFeature).map((metric) => (
                        <Badge key={metric}>{metric}</Badge>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                  {!isReadOnlyFeature ? (
                    <Button
                      variant="accent"
                      onClick={() =>
                        void onSaveFeature(selectedFeature.properties.id, {
                          title: formState.title.trim(),
                          desc: formState.desc.trim(),
                          category: formState.category,
                          stylePatch: buildStylePatch(selectedFeature, formState),
                        })
                      }
                    >
                      保存修改
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    onClick={() => state.upsertLegendItem(createLegendItemFromFeature(selectedFeature))}
                  >
                    加入说明区
                  </Button>
                </div>
              </div>
            </div>

            <div className="rounded-[28px] border border-white/10 bg-white/[0.03] p-4">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.24em] text-cyan-100/60">附件</p>
                  <h3 className="mt-2 text-lg font-semibold text-slate-100">附件</h3>
                </div>
                {!isReadOnlyFeature ? (
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/6 px-3 py-2 text-sm font-medium text-slate-100 transition hover:border-white/16 hover:bg-white/10">
                    <input
                      type="file"
                      accept="image/*,video/*"
                      multiple
                      className="hidden"
                      onChange={(event) => {
                        const files = Array.from(event.target.files ?? []);
                        if (files.length > 0) {
                          void onUploadAttachments(selectedFeature.properties.id, files);
                        }
                        event.target.value = "";
                      }}
                    />
                    <ImagePlus className="h-4 w-4" />
                    上传
                  </label>
                ) : null}
              </div>

              <div className="space-y-3">
                {attachments.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/10 px-4 py-5 text-sm text-slate-400">
                    暂无附件。支持图片和视频，点击后可放大预览。
                  </div>
                ) : (
                  attachments.map((attachment) => {
                    return (
                      <article
                        key={attachment.id}
                        className="grid grid-cols-[104px_minmax(0,1fr)_auto] items-start gap-3 rounded-2xl border border-white/10 bg-slate-950/50 p-3"
                      >
                        <AttachmentThumb
                          attachment={attachment}
                          onPreview={() => setPreviewAttachment(attachment)}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium text-slate-100">{attachment.name}</div>
                          <div className="mt-1 text-xs text-slate-400">
                            {formatBytes(attachment.size)} · {formatDateTime(attachment.createdAt)}
                          </div>
                        </div>
                        {!isReadOnlyFeature ? (
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={() => void onDeleteAttachment(selectedFeature.properties.id, attachment.id)}
                          >
                            删除
                          </Button>
                        ) : null}
                      </article>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <AttachmentPreviewDialog
        attachment={previewAttachment}
        open={Boolean(previewAttachment)}
        onOpenChange={(open) => {
          if (!open) setPreviewAttachment(null);
        }}
      />
    </aside>
  );
}
