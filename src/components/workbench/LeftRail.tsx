import { ChevronRight } from "lucide-react";
import { cn } from "../../lib/utils";
import {
  AREA_CATEGORY_OPTIONS,
  BUSINESS_CATEGORY_OPTIONS,
  LINE_COLOR_OPTIONS,
  LINE_WIDTH_OPTIONS,
  TOOL_OPTIONS,
  isAreaCategoryTool,
  isCategoryTool,
  isLineTool,
} from "../../workbench/constants";
import { useWorkbenchStore } from "../../workbench/store";
import { CategoryOptionList, ColorSwatchPicker, LineWidthPicker } from "./StylePickers";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

export function LeftRail({
  onActivateTool,
}: {
  onActivateTool: (tool: (typeof TOOL_OPTIONS)[number]["value"]) => void | Promise<void>;
}) {
  const activeTool = useWorkbenchStore((state) => state.activeTool);
  const toolConfig = useWorkbenchStore((state) => state.toolConfig);
  const isExpanded = useWorkbenchStore((state) => state.isLeftRailExpanded);
  const setExpanded = useWorkbenchStore((state) => state.setLeftRailExpanded);
  const setCategory = useWorkbenchStore((state) => state.setToolCategory);
  const setLineColor = useWorkbenchStore((state) => state.setLineColor);
  const setLineWidth = useWorkbenchStore((state) => state.setLineWidth);

  const showCategoryContext = isCategoryTool(activeTool);
  const showLineContext = isLineTool(activeTool);
  const activeToolLabel = TOOL_OPTIONS.find((tool) => tool.value === activeTool)?.label ?? "选择工具";
  const categoryOptions = isAreaCategoryTool(activeTool)
    ? AREA_CATEGORY_OPTIONS
    : BUSINESS_CATEGORY_OPTIONS;
  const categoryValue = categoryOptions.some((option) => option.value === toolConfig.category)
    ? toolConfig.category
    : BUSINESS_CATEGORY_OPTIONS[0].value;

  return (
    <aside
      className="relative z-30 flex w-full shrink-0 overflow-visible border-b border-white/8 bg-slate-950/84 backdrop-blur-xl xl:h-full xl:w-[88px] xl:border-b-0 xl:border-r"
    >
      <div className="flex w-full items-start gap-2 overflow-x-auto px-4 py-3 xl:flex-col xl:overflow-visible xl:px-5 xl:py-4">
        <Button
          size="icon"
          variant="ghost"
          className={cn("rail-tool shrink-0", isExpanded && "bg-white/10")}
          aria-label={isExpanded ? "收起工具栏" : "展开工具栏"}
          onClick={() => setExpanded(!isExpanded)}
        >
          <ChevronRight className={cn("h-5 w-5 transition-transform", isExpanded && "rotate-180")} />
        </Button>

        <div className="hidden h-px w-11 bg-white/10 xl:block" />

        {TOOL_OPTIONS.map((tool) => {
          const Icon = tool.icon;
          const active = activeTool === tool.value;
          return (
            <button
              key={tool.value}
              type="button"
              className={cn("rail-tool shrink-0", active && "rail-tool--active")}
              title={`${tool.label} · ${tool.hint}`}
              aria-label={tool.label}
              onClick={() => {
                void onActivateTool(tool.value);
              }}
            >
              <Icon className="h-5 w-5" />
            </button>
          );
        })}
      </div>

      {isExpanded ? (
        <section className="w-full px-4 pb-4 xl:pointer-events-none xl:absolute xl:left-[calc(100%-8px)] xl:top-4 xl:w-[292px] xl:px-0 xl:pb-0">
          <div className="rounded-[28px] border border-white/10 bg-slate-950/96 p-4 shadow-[0_22px_50px_rgba(0,0,0,0.42)] backdrop-blur-xl xl:pointer-events-auto">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-semibold tracking-[0.18em] text-slate-400">工具配置</div>
                <h2 className="mt-2 text-lg font-semibold text-slate-100">{activeToolLabel}</h2>
              </div>
              <Badge>{showCategoryContext ? "目标类别" : showLineContext ? "线样式" : "通用"}</Badge>
            </div>

            {showCategoryContext ? (
              <div className="space-y-3">
                <p className="text-sm leading-6 text-slate-400">
                  点、面、圆和矩形对象会写入当前激活编辑图层；面、圆和矩形可选择数字标注。
                </p>
                <div className="grid gap-2">
                  <span className="text-xs font-medium tracking-[0.18em] text-slate-500">目标类别</span>
                  <CategoryOptionList
                    options={categoryOptions}
                    value={categoryValue}
                    onChange={setCategory}
                  />
                </div>
              </div>
            ) : null}

            {showLineContext ? (
              <div className="space-y-3">
                <p className="text-sm leading-6 text-slate-400">
                  线标注、直箭头和曲箭头统一从这里设置线色与线宽。
                </p>
                <div className="grid gap-2">
                  <span className="text-xs font-medium tracking-[0.18em] text-slate-500">线色</span>
                  <ColorSwatchPicker
                    options={LINE_COLOR_OPTIONS}
                    value={toolConfig.lineColor}
                    onChange={setLineColor}
                  />
                </div>
                <div className="grid gap-2">
                  <span className="text-xs font-medium tracking-[0.18em] text-slate-500">线宽</span>
                  <LineWidthPicker
                    options={LINE_WIDTH_OPTIONS}
                    value={toolConfig.lineWidth}
                    onChange={setLineWidth}
                  />
                </div>
              </div>
            ) : null}

            {!showCategoryContext && !showLineContext ? (
              <p className="text-sm leading-6 text-slate-400">
                当前工具没有附加配置。直接在地图中选择对象，或切换到标绘工具开始绘制。
              </p>
            ) : null}
          </div>
        </section>
      ) : null}
    </aside>
  );
}
