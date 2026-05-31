import {
  ArrowDown,
  ArrowUp,
  FileDown,
  GripVertical,
  ImageDown,
  ListPlus,
  MapPinned,
  Plus,
  Star,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { BusinessFeature, FeatureCategory, LegendItemConfig } from "../../types";
import { baseLayerId } from "../../config/app";
import {
  NUMBER_LABEL_TEXT_COLOR,
  NUMBER_LABEL_TEXT_HALO_COLOR,
  NUMBER_LABEL_TEXT_SIZE,
} from "../../config/numberLabelStyle";
import { getCategoryLabel } from "../../map/featureStyles";
import {
  COLOR_SWATCH_OPTIONS,
  LEGEND_CATEGORIES,
  LINE_WIDTH_OPTIONS,
} from "../../workbench/constants";
import {
  createBaseLegendItem,
  createLegendItemFromFeature,
} from "../../workbench/thematic";
import { getTaskLabel } from "../../workbench/helpers";
import { isLegendItemVisibleForWorkbench } from "../../workbench/legendVisibility";
import { type OverlayEditorTarget, useWorkbenchStore } from "../../workbench/store";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { ColorSwatchPicker } from "./StylePickers";
import { LegendItemPreview } from "./LegendItemPreview";

const TEXT_SIZE_OPTIONS = [16, 20, 24, 28, 34, 42];
const TITLE_SIZE_OPTIONS = [24, 30, 34, 40, 48, 56];
const SUBTITLE_SIZE_OPTIONS = [14, 16, 18, 20, 24, 28];
const FONT_WEIGHT_OPTIONS = [500, 600, 700, 800];
const HALO_COLOR_OPTIONS = [
  { label: "深海蓝", value: "rgba(2, 6, 23, 0.82)" },
  { label: "黑灰", value: "rgba(15, 23, 42, 0.88)" },
  { label: "暖黑", value: "rgba(17, 24, 39, 0.84)" },
] as const;

function updateLegendItem(
  upsertLegendItem: (item: LegendItemConfig) => void,
  item: LegendItemConfig,
  patch: Partial<LegendItemConfig>,
) {
  upsertLegendItem({
    ...item,
    ...patch,
  });
}

function LayoutSlider({
  label,
  value,
  min,
  max,
  step = 1,
  suffix = "%",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid gap-2">
      <span className="text-xs font-medium tracking-[0.14em] text-slate-500">{label}</span>
      <div className="rounded-2xl border border-white/10 bg-slate-950/48 px-3 py-3">
        <input
          className="w-full accent-cyan-300"
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
        />
        <div className="mt-2 text-sm text-slate-400">
          当前 {value}
          {suffix}
        </div>
      </div>
    </label>
  );
}

function EditorButton({
  target,
  activeTarget,
  onToggle,
  label,
}: {
  target: Exclude<OverlayEditorTarget, "none">;
  activeTarget: OverlayEditorTarget;
  onToggle: (target: OverlayEditorTarget) => void;
  label: string;
}) {
  const active = activeTarget === target;
  return (
    <Button variant={active ? "accent" : "ghost"} onClick={() => onToggle(active ? "none" : target)}>
      {active ? "结束地图拖拽" : label}
    </Button>
  );
}

function ColorField({
  label,
  value,
  onChange,
  swatches = COLOR_SWATCH_OPTIONS,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  swatches?: readonly { label: string; value: string }[];
}) {
  return (
    <div className="grid gap-2">
      <span className="text-xs font-medium tracking-[0.14em] text-slate-500">{label}</span>
      <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/48 px-3 py-3">
        <input
          className="h-10 w-14 cursor-pointer rounded-xl border border-white/10 bg-transparent"
          type="color"
          value={value.startsWith("#") ? value : "#f8fafc"}
          onChange={(event) => onChange(event.target.value)}
        />
        <div className="min-w-0 flex-1">
          <ColorSwatchPicker
            options={swatches as Array<{ label: string; value: string }>}
            value={value}
            className="gap-1.5"
            onChange={onChange}
          />
        </div>
      </div>
    </div>
  );
}

export function ThematicPanel({
  selectedFeature,
  onCapturePng,
  onCapturePdf,
}: {
  selectedFeature: BusinessFeature | null;
  onCapturePng: () => Promise<void>;
  onCapturePdf: () => Promise<void>;
}) {
  const workbenchMode = useWorkbenchStore((state) => state.workbenchMode);
  const thematicSettings = useWorkbenchStore((state) => state.thematicSettings);
  const legendItems = useWorkbenchStore((state) => state.legendItems);
  const featureCollection = useWorkbenchStore((state) => state.featureCollection);
  const visibleLayerIds = useWorkbenchStore((state) => state.visibleLayerIds);
  const filters = useWorkbenchStore((state) => state.filters);
  const tasks = useWorkbenchStore((state) => state.tasks);
  const activeEditLayerId = useWorkbenchStore((state) => state.activeEditLayerId);
  const overlayEditorTarget = useWorkbenchStore((state) => state.overlayEditorTarget);
  const setWorkbenchMode = useWorkbenchStore((state) => state.setWorkbenchMode);
  const updateThematicSettings = useWorkbenchStore((state) => state.updateThematicSettings);
  const setOverlayEditorTarget = useWorkbenchStore((state) => state.setOverlayEditorTarget);
  const upsertLegendItem = useWorkbenchStore((state) => state.upsertLegendItem);
  const removeLegendItem = useWorkbenchStore((state) => state.removeLegendItem);
  const moveLegendItem = useWorkbenchStore((state) => state.moveLegendItem);
  const moveLegendItemToIndex = useWorkbenchStore((state) => state.moveLegendItemToIndex);
  const syncNumberLegendItems = useWorkbenchStore((state) => state.syncNumberLegendItems);
  const [draggingLegendId, setDraggingLegendId] = useState<string | null>(null);
  const layerOptions = useMemo(
    () => [
      { id: baseLayerId, name: "基础图层" },
      ...tasks.map((task) => ({ id: task.id, name: getTaskLabel(tasks, task.id) })),
    ],
    [tasks],
  );
  const visibleLegendEntries = useMemo(
    () =>
      legendItems
        .map((item, index) => ({ item, index }))
        .filter(({ item }) =>
          isLegendItemVisibleForWorkbench(item, featureCollection, visibleLayerIds, filters),
        ),
    [featureCollection, filters, legendItems, visibleLayerIds],
  );

  useEffect(() => {
    syncNumberLegendItems();
  }, [featureCollection, syncNumberLegendItems]);

  return (
    <div className="space-y-4">
      <section className="rounded-[28px] border border-white/10 bg-white/[0.03] p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold tracking-[0.24em] text-cyan-100/60">专题出图</div>
            <h3 className="mt-2 text-lg font-semibold text-slate-100">专题版式与导出</h3>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              普通工作台继续标绘；专题模式重点整理标题、说明区和高精导出画面。
            </p>
          </div>
          <Badge>{workbenchMode === "thematic" ? "专题模式" : "普通模式"}</Badge>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant={workbenchMode === "thematic" ? "accent" : "default"}
            onClick={() => setWorkbenchMode(workbenchMode === "thematic" ? "standard" : "thematic")}
          >
            <MapPinned className="h-4 w-4" />
            {workbenchMode === "thematic" ? "返回普通模式" : "进入专题出图模式"}
          </Button>
          <Button onClick={() => void onCapturePng()}>
            <ImageDown className="h-4 w-4" />
            导出 PNG
          </Button>
          <Button onClick={() => void onCapturePdf()}>
            <FileDown className="h-4 w-4" />
            导出 PDF
          </Button>
        </div>

        <div className="mt-4">
          <div className="rounded-2xl border border-cyan-300/15 bg-cyan-300/8 px-3 py-3 text-sm leading-6 text-cyan-50/82">
            一键最高画质导出：点击 PNG 或 PDF 后会先进入地图全屏，再按全屏后的当前画面生成最高可用清晰度。
            不需要任何额外设置；如果浏览器无法生成最高档，会自动降级并在完成提示里显示真实像素尺寸和原因。
          </div>
        </div>
      </section>

      <section className="rounded-[28px] border border-white/10 bg-white/[0.03] p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold tracking-[0.24em] text-cyan-100/60">标题区</div>
            <h3 className="mt-2 text-lg font-semibold text-slate-100">标题与副标题</h3>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              标题区无底框显示。颜色、字号、字重、位置、宽度和对齐都可以调。
            </p>
          </div>
          <Badge>无底框</Badge>
        </div>

        <div className="space-y-4">
          <label className="grid gap-2">
            <span className="text-xs font-medium tracking-[0.14em] text-slate-500">标题</span>
            <Input
              value={thematicSettings.title}
              onChange={(event) => updateThematicSettings({ title: event.target.value })}
            />
          </label>

          <label className="grid gap-2">
            <span className="text-xs font-medium tracking-[0.14em] text-slate-500">副标题</span>
            <Input
              value={thematicSettings.subtitle}
              onChange={(event) => updateThematicSettings({ subtitle: event.target.value })}
              placeholder="可选，用于补充时间、任务或说明区域"
            />
          </label>

          <div className="grid gap-3 md:grid-cols-2">
            <ColorField
              label="标题颜色"
              value={thematicSettings.titleColor}
              onChange={(value) => updateThematicSettings({ titleColor: value })}
            />
            <ColorField
              label="副标题颜色"
              value={thematicSettings.subtitleColor}
              onChange={(value) => updateThematicSettings({ subtitleColor: value })}
            />
            <ColorField
              label="标题光晕"
              value={thematicSettings.titleHaloColor}
              swatches={HALO_COLOR_OPTIONS}
              onChange={(value) => updateThematicSettings({ titleHaloColor: value })}
            />
            <ColorField
              label="副标题光晕"
              value={thematicSettings.subtitleHaloColor}
              swatches={HALO_COLOR_OPTIONS}
              onChange={(value) => updateThematicSettings({ subtitleHaloColor: value })}
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="grid gap-2">
              <span className="text-xs font-medium tracking-[0.14em] text-slate-500">标题字号</span>
              <select
                className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                value={String(thematicSettings.titleTypography.titleSize)}
                onChange={(event) =>
                  updateThematicSettings({
                    titleTypography: {
                      ...thematicSettings.titleTypography,
                      titleSize: Number(event.target.value),
                    },
                  })
                }
              >
                {TITLE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}px
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-2">
              <span className="text-xs font-medium tracking-[0.14em] text-slate-500">副标题字号</span>
              <select
                className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                value={String(thematicSettings.titleTypography.subtitleSize)}
                onChange={(event) =>
                  updateThematicSettings({
                    titleTypography: {
                      ...thematicSettings.titleTypography,
                      subtitleSize: Number(event.target.value),
                    },
                  })
                }
              >
                {SUBTITLE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size}px
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-2">
              <span className="text-xs font-medium tracking-[0.14em] text-slate-500">标题字重</span>
              <select
                className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                value={String(thematicSettings.titleTypography.titleWeight)}
                onChange={(event) =>
                  updateThematicSettings({
                    titleTypography: {
                      ...thematicSettings.titleTypography,
                      titleWeight: Number(event.target.value),
                    },
                  })
                }
              >
                {FONT_WEIGHT_OPTIONS.map((weight) => (
                  <option key={weight} value={weight}>
                    {weight}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-2">
              <span className="text-xs font-medium tracking-[0.14em] text-slate-500">副标题字重</span>
              <select
                className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                value={String(thematicSettings.titleTypography.subtitleWeight)}
                onChange={(event) =>
                  updateThematicSettings({
                    titleTypography: {
                      ...thematicSettings.titleTypography,
                      subtitleWeight: Number(event.target.value),
                    },
                  })
                }
              >
                {FONT_WEIGHT_OPTIONS.map((weight) => (
                  <option key={weight} value={weight}>
                    {weight}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="grid gap-2">
            <span className="text-xs font-medium tracking-[0.14em] text-slate-500">对齐</span>
            <select
              className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
              value={thematicSettings.titleLayout.align}
              onChange={(event) =>
                updateThematicSettings({
                  titleLayout: {
                    ...thematicSettings.titleLayout,
                    align: event.target.value as "left" | "center" | "right",
                  },
                })
              }
            >
              <option value="left">左对齐</option>
              <option value="center">居中</option>
              <option value="right">右对齐</option>
            </select>
          </label>

          <div className="grid gap-3 md:grid-cols-3">
            <LayoutSlider
              label="横向位置"
              value={thematicSettings.titleLayout.x}
              min={0}
              max={82}
              onChange={(value) =>
                updateThematicSettings({
                  titleLayout: { ...thematicSettings.titleLayout, x: value },
                })
              }
            />
            <LayoutSlider
              label="纵向位置"
              value={thematicSettings.titleLayout.y}
              min={0}
              max={88}
              onChange={(value) =>
                updateThematicSettings({
                  titleLayout: { ...thematicSettings.titleLayout, y: value },
                })
              }
            />
            <LayoutSlider
              label="标题区宽度"
              value={thematicSettings.titleLayout.width}
              min={16}
              max={82}
              onChange={(value) =>
                updateThematicSettings({
                  titleLayout: { ...thematicSettings.titleLayout, width: value },
                })
              }
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <EditorButton
              target="title"
              activeTarget={overlayEditorTarget}
              onToggle={setOverlayEditorTarget}
              label="在地图上调整标题"
            />
          </div>
        </div>
      </section>

      <section className="rounded-[28px] border border-white/10 bg-white/[0.03] p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold tracking-[0.24em] text-cyan-100/60">说明区</div>
            <h3 className="mt-2 text-lg font-semibold text-slate-100">右下角图例说明</h3>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              图例文字直接印在地图上，不再使用深色底板；容器宽度按内容自动生长。
            </p>
          </div>
          <Badge>{visibleLegendEntries.length} 项</Badge>
        </div>

        <div className="space-y-4">
          <label className="flex items-center justify-between rounded-2xl border border-white/10 bg-slate-950/48 px-3 py-3 text-sm text-slate-200">
            说明区显示
            <input
              className="h-4 w-4 accent-cyan-300"
              type="checkbox"
              checked={thematicSettings.showLegend}
              onChange={(event) => updateThematicSettings({ showLegend: event.target.checked })}
            />
          </label>

          <div className="grid gap-3 md:grid-cols-2">
            <ColorField
              label="图例文字颜色"
              value={thematicSettings.legendTextColor}
              onChange={(value) => updateThematicSettings({ legendTextColor: value })}
            />
            <ColorField
              label="图例文字光晕"
              value={thematicSettings.legendTextHaloColor}
              swatches={HALO_COLOR_OPTIONS}
              onChange={(value) => updateThematicSettings({ legendTextHaloColor: value })}
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <LayoutSlider
              label="横向位置"
              value={thematicSettings.legendLayout.x}
              min={0}
              max={88}
              onChange={(value) =>
                updateThematicSettings({
                  legendLayout: { ...thematicSettings.legendLayout, x: value },
                })
              }
            />
            <LayoutSlider
              label="纵向位置"
              value={thematicSettings.legendLayout.y}
              min={0}
              max={92}
              onChange={(value) =>
                updateThematicSettings({
                  legendLayout: { ...thematicSettings.legendLayout, y: value },
                })
              }
            />
            <LayoutSlider
              label="说明区宽度"
              value={thematicSettings.legendLayout.width}
              min={12}
              max={60}
              onChange={(value) =>
                updateThematicSettings({
                  legendLayout: { ...thematicSettings.legendLayout, width: value },
                })
              }
            />
            <LayoutSlider
              label="说明区高度"
              value={thematicSettings.legendLayout.height}
              min={6}
              max={60}
              onChange={(value) =>
                updateThematicSettings({
                  legendLayout: { ...thematicSettings.legendLayout, height: value },
                })
              }
            />
            <LayoutSlider
              label="项目间距"
              value={thematicSettings.legendItemGap}
              min={4}
              max={28}
              suffix="px"
              onChange={(value) => updateThematicSettings({ legendItemGap: value })}
            />
          </div>

          <LayoutSlider
            label="图例文字字号"
            value={thematicSettings.legendTextSize}
            min={12}
            max={28}
            suffix="px"
            onChange={(value) => updateThematicSettings({ legendTextSize: value })}
          />

          <div className="flex flex-wrap gap-2">
            <EditorButton
              target="legend"
              activeTarget={overlayEditorTarget}
              onToggle={setOverlayEditorTarget}
              label="在地图上拖动说明区"
            />
          </div>
        </div>
      </section>

      <section className="rounded-[28px] border border-white/10 bg-white/[0.03] p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold tracking-[0.24em] text-cyan-100/60">图例项</div>
            <h3 className="mt-2 text-lg font-semibold text-slate-100">说明项内容</h3>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              每项由样式样本和说明文字组成。文字与样式都可编辑，导出时会原样进入最终成图。
            </p>
          </div>
          <Badge>{visibleLegendEntries.length} 项</Badge>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => upsertLegendItem(createBaseLegendItem("icon"))}>
            <Star className="h-4 w-4" />
            图标项
          </Button>
          <Button variant="ghost" onClick={() => upsertLegendItem(createBaseLegendItem("number"))}>
            <Plus className="h-4 w-4" />
            数字项
          </Button>
          <Button variant="ghost" onClick={() => upsertLegendItem(createBaseLegendItem("line"))}>
            <ListPlus className="h-4 w-4" />
            线条项
          </Button>
          <Button variant="ghost" onClick={() => upsertLegendItem(createBaseLegendItem("area"))}>
            <ListPlus className="h-4 w-4" />
            面区项
          </Button>
          {selectedFeature ? (
            <Button variant="accent" onClick={() => upsertLegendItem(createLegendItemFromFeature(selectedFeature))}>
              <MapPinned className="h-4 w-4" />
              加入当前对象
            </Button>
          ) : null}
        </div>

        <div className="mt-4 space-y-3">
          {visibleLegendEntries.length === 0 ? (
            <div className="rounded-[24px] border border-dashed border-white/10 bg-slate-950/40 px-4 py-5 text-sm leading-6 text-slate-400">
              当前可见图层没有可显示的说明项。可手动添加，也可在选中地图对象后点击“加入当前对象”自动带入样式。
            </div>
          ) : (
            visibleLegendEntries.map(({ item, index }) => (
              <article
                key={item.id}
                draggable
                className={`rounded-[24px] border border-white/10 bg-slate-950/46 p-4 transition ${
                  draggingLegendId === item.id ? "opacity-55 ring-1 ring-cyan-200/40" : ""
                }`}
                onDragStart={(event) => {
                  setDraggingLegendId(item.id);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", item.id);
                }}
                onDragEnd={() => setDraggingLegendId(null)}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const sourceId = draggingLegendId ?? event.dataTransfer.getData("text/plain");
                  setDraggingLegendId(null);
                  if (sourceId && sourceId !== item.id) {
                    moveLegendItemToIndex(sourceId, index);
                  }
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <GripVertical className="h-5 w-5 shrink-0 cursor-grab text-slate-500" />
                    <div className="grid h-12 w-14 place-items-center rounded-[18px] border border-white/10 bg-white/[0.04]">
                      <LegendItemPreview item={item} />
                    </div>
                    <div>
                      <div className="text-sm font-medium text-slate-100">{item.label}</div>
                      <div className="mt-1 text-xs tracking-[0.14em] text-slate-500">
                        {item.type === "icon"
                          ? "图标"
                          : item.type === "number"
                            ? `数字 · ${
                                item.layerId
                                  ? getTaskLabel(tasks, item.layerId)
                                  : getTaskLabel(tasks, activeEditLayerId)
                              }`
                            : item.type === "line"
                              ? "线条"
                              : "面区"}
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={index === 0}
                      onClick={() => moveLegendItem(item.id, "up")}
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={index === legendItems.length - 1}
                      onClick={() => moveLegendItem(item.id, "down")}
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => removeLegendItem(item.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="mt-4 space-y-4">
                  <label className="grid gap-2">
                    <span className="text-xs font-medium tracking-[0.14em] text-slate-500">说明文字</span>
                    <Input
                      value={item.label}
                      onChange={(event) =>
                        updateLegendItem(upsertLegendItem, item, { label: event.target.value })
                      }
                    />
                  </label>

                  {item.type === "icon" ? (
                    <label className="grid gap-2">
                      <span className="text-xs font-medium tracking-[0.14em] text-slate-500">图标类别</span>
                      <select
                        className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                        value={item.category ?? "target"}
                        onChange={(event) =>
                          updateLegendItem(upsertLegendItem, item, {
                            category: event.target.value as FeatureCategory,
                            label: item.label || getCategoryLabel(event.target.value as FeatureCategory),
                          })
                        }
                      >
                        {LEGEND_CATEGORIES.map((category) => (
                          <option key={category} value={category}>
                            {getCategoryLabel(category)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}

                  {item.type === "number" ? (
                    <div className="space-y-4">
                      <label className="grid gap-2">
                        <span className="text-xs font-medium tracking-[0.14em] text-slate-500">地图编号</span>
                        <Input
                          value={item.sampleText ?? "1"}
                          onChange={(event) =>
                            updateLegendItem(upsertLegendItem, item, { sampleText: event.target.value })
                          }
                        />
                      </label>
                      {item.featureId ? (
                        <label className="grid gap-2">
                          <span className="text-xs font-medium tracking-[0.14em] text-slate-500">所属图层</span>
                          <select
                            className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                            value={item.layerId ?? activeEditLayerId}
                            onChange={(event) =>
                              updateLegendItem(upsertLegendItem, item, { layerId: event.target.value })
                            }
                          >
                            {layerOptions.map((layer) => (
                              <option key={layer.id} value={layer.id}>
                                {layer.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null}

                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="grid gap-2">
                          <span className="text-xs font-medium tracking-[0.14em] text-slate-500">文字颜色</span>
                          <ColorSwatchPicker
                            options={COLOR_SWATCH_OPTIONS}
                            value={item.textColor ?? NUMBER_LABEL_TEXT_COLOR}
                            className="gap-1.5"
                            onChange={(value) =>
                              updateLegendItem(upsertLegendItem, item, { textColor: value })
                            }
                          />
                        </div>
                        <div className="grid gap-2">
                          <span className="text-xs font-medium tracking-[0.14em] text-slate-500">描边颜色</span>
                          <ColorSwatchPicker
                            options={COLOR_SWATCH_OPTIONS}
                            value={item.textHaloColor ?? NUMBER_LABEL_TEXT_HALO_COLOR}
                            className="gap-1.5"
                            onChange={(value) =>
                              updateLegendItem(upsertLegendItem, item, { textHaloColor: value })
                            }
                          />
                        </div>
                      </div>

                      <label className="grid gap-2">
                        <span className="text-xs font-medium tracking-[0.14em] text-slate-500">字号</span>
                        <select
                          className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                          value={String(item.textSize ?? NUMBER_LABEL_TEXT_SIZE)}
                          onChange={(event) =>
                            updateLegendItem(upsertLegendItem, item, { textSize: Number(event.target.value) })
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

                  {item.type === "line" ? (
                    <div className="space-y-4">
                      <div className="grid gap-2">
                        <span className="text-xs font-medium tracking-[0.14em] text-slate-500">线条颜色</span>
                        <ColorSwatchPicker
                          options={COLOR_SWATCH_OPTIONS}
                          value={item.strokeColor ?? "#3b82f6"}
                          className="gap-1.5"
                          onChange={(value) =>
                            updateLegendItem(upsertLegendItem, item, { strokeColor: value })
                          }
                        />
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        <label className="grid gap-2">
                          <span className="text-xs font-medium tracking-[0.14em] text-slate-500">线宽</span>
                          <select
                            className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                            value={String(item.lineWidth ?? 3.6)}
                            onChange={(event) =>
                              updateLegendItem(upsertLegendItem, item, { lineWidth: Number(event.target.value) })
                            }
                          >
                            {LINE_WIDTH_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="grid gap-2">
                          <span className="text-xs font-medium tracking-[0.14em] text-slate-500">线型</span>
                          <select
                            className="h-11 rounded-2xl border border-white/10 bg-slate-950/70 px-3 text-sm text-slate-100 outline-none transition focus:border-cyan-400/40"
                            value={item.lineDash?.length ? "dashed" : "solid"}
                            onChange={(event) =>
                              updateLegendItem(upsertLegendItem, item, {
                                lineDash: event.target.value === "dashed" ? [2.2, 1.6] : [],
                              })
                            }
                          >
                            <option value="solid">实线</option>
                            <option value="dashed">虚线</option>
                          </select>
                        </label>
                      </div>
                    </div>
                  ) : null}

                  {item.type === "area" ? (
                    <div className="space-y-4">
                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="grid gap-2">
                          <span className="text-xs font-medium tracking-[0.14em] text-slate-500">边框颜色</span>
                          <ColorSwatchPicker
                            options={COLOR_SWATCH_OPTIONS}
                            value={item.strokeColor ?? "#3b82f6"}
                            className="gap-1.5"
                            onChange={(value) =>
                              updateLegendItem(upsertLegendItem, item, { strokeColor: value })
                            }
                          />
                        </div>
                        <div className="grid gap-2">
                          <span className="text-xs font-medium tracking-[0.14em] text-slate-500">填充颜色</span>
                          <ColorSwatchPicker
                            options={COLOR_SWATCH_OPTIONS}
                            value={item.fillColor ?? "#3b82f6"}
                            className="gap-1.5"
                            onChange={(value) =>
                              updateLegendItem(upsertLegendItem, item, { fillColor: value })
                            }
                          />
                        </div>
                      </div>
                      <label className="grid gap-2">
                        <span className="text-xs font-medium tracking-[0.14em] text-slate-500">透明度</span>
                        <div className="rounded-2xl border border-white/10 bg-slate-950/48 px-3 py-3">
                          <input
                            className="w-full accent-cyan-300"
                            type="range"
                            min="0"
                            max="0.8"
                            step="0.05"
                            value={item.fillOpacity ?? 0.22}
                            onChange={(event) =>
                              updateLegendItem(upsertLegendItem, item, {
                                fillOpacity: Number(event.target.value),
                              })
                            }
                          />
                          <div className="mt-2 text-sm text-slate-400">
                            当前透明度 {Math.round((item.fillOpacity ?? 0.22) * 100)}%
                          </div>
                        </div>
                      </label>
                    </div>
                  ) : null}
                </div>
              </article>
            ))
          )}
        </div>

        {selectedFeature ? (
          <div className="mt-4 rounded-[22px] border border-dashed border-white/10 bg-slate-950/36 px-4 py-4 text-sm leading-6 text-slate-400">
            当前已选对象：<span className="text-slate-200">{selectedFeature.properties.title || "未命名对象"}</span>
            ，类别为 {getCategoryLabel(selectedFeature.properties.category)}。点击“加入当前对象”会把当前样式带入说明区。
          </div>
        ) : (
          <div className="mt-4 rounded-[22px] border border-dashed border-white/10 bg-slate-950/36 px-4 py-4 text-sm leading-6 text-slate-400">
            没有选中对象时也可以手工维护说明项。需要快速带入地图对象样式时，先在地图上选中该对象。
          </div>
        )}
      </section>
    </div>
  );
}
