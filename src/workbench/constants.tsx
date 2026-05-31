import {
  Circle,
  Crosshair,
  Hash,
  MousePointer2,
  Pentagon,
  ScanSearch,
  Square,
  Type,
} from "lucide-react";
import type { ComponentType, SVGProps } from "react";
import type { FeatureCategory, MapToolKey } from "../types";

export type TargetCategory =
  | "target"
  | "own_unit"
  | "support_unit"
  | "dock"
  | "risk_high"
  | "risk_medium"
  | "risk_low";

export type DrawingCategory = TargetCategory | "number_label";

export const BUSINESS_CATEGORY_OPTIONS: Array<{ value: TargetCategory; label: string }> = [
  { value: "target", label: "目标" },
  { value: "own_unit", label: "本单位" },
  { value: "support_unit", label: "协作单位" },
  { value: "dock", label: "码头" },
  { value: "risk_high", label: "高风险地区" },
  { value: "risk_medium", label: "中风险地区" },
  { value: "risk_low", label: "低风险地区" },
];

export const AREA_CATEGORY_OPTIONS: Array<{ value: DrawingCategory; label: string }> = [
  ...BUSINESS_CATEGORY_OPTIONS,
  { value: "number_label", label: "数字标注" },
];

export const LEGEND_CATEGORIES: FeatureCategory[] = [
  "target",
  "own_unit",
  "support_unit",
  "dock",
  "risk_high",
  "risk_medium",
  "risk_low",
  "flow_arrow",
  "number_label",
  "text_note",
];

export const COLOR_SWATCH_OPTIONS = [
  { label: "琥珀橙", value: "#f97316" },
  { label: "重点红", value: "#ef4444" },
  { label: "警戒黄", value: "#eab308" },
  { label: "监控青", value: "#06b6d4" },
  { label: "指挥蓝", value: "#3b82f6" },
  { label: "战术绿", value: "#22c55e" },
  { label: "灰白", value: "#e2e8f0" },
] as const;

export const LINE_COLOR_OPTIONS = COLOR_SWATCH_OPTIONS.filter((option) => option.value !== "#e2e8f0");

export const LINE_WIDTH_OPTIONS = [
  { label: "细", value: 2.5 },
  { label: "中", value: 3.6 },
  { label: "粗", value: 5 },
] as const;

type ToolIcon = ComponentType<SVGProps<SVGSVGElement>>;

function SingleArrowLineIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M4 12H17" strokeLinecap="round" />
      <path d="M13 7L20 12L13 17" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function LineToolIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M5 18L19 6" strokeLinecap="round" />
      <circle cx="5" cy="18" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="19" cy="6" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

function DoubleArrowLineIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M6 12H18" strokeLinecap="round" />
      <path d="M10 7L3 12L10 17" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 7L21 12L14 17" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SingleCurveArrowIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" {...props}>
      <path d="M5.7 18.4C5.9 10.4 10.2 6 18.2 6" strokeLinecap="round" />
      <path d="M15 3.9L20.2 6L15.9 10.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function DoubleCurveArrowIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" {...props}>
      <path d="M5.7 18.4C5.9 10.4 10.2 6 18.2 6" strokeLinecap="round" />
      <path d="M15 3.9L20.2 6L15.9 10.1" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3.9 15L6 20.2L10.1 15.9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const TOOL_OPTIONS: Array<{
  value: Exclude<MapToolKey, "measure_distance" | "measure_area">;
  label: string;
  hint: string;
  icon: ToolIcon;
}> = [
  { value: "select", label: "选择", hint: "单选对象", icon: MousePointer2 },
  { value: "box_select", label: "框选", hint: "批量选择", icon: ScanSearch },
  { value: "point", label: "点标注", hint: "标记点位", icon: Crosshair },
  { value: "number_label", label: "数字标注", hint: "放置编号", icon: Hash },
  { value: "line", label: "线标注", hint: "绘制线段", icon: LineToolIcon },
  { value: "polygon", label: "面标注", hint: "绘制区域", icon: Pentagon },
  { value: "circle", label: "圆形范围", hint: "圆形范围", icon: Circle },
  { value: "rectangle", label: "矩形范围", hint: "矩形范围", icon: Square },
  { value: "arrow_straight_single", label: "单向直箭头", hint: "单向流向", icon: SingleArrowLineIcon },
  { value: "arrow_straight_double", label: "双向直箭头", hint: "双向流向", icon: DoubleArrowLineIcon },
  { value: "arrow_curve_single", label: "单向曲箭头", hint: "曲线流向", icon: SingleCurveArrowIcon },
  { value: "arrow_curve_double", label: "双向曲箭头", hint: "双向曲流", icon: DoubleCurveArrowIcon },
  { value: "text_note", label: "文本说明", hint: "放置文字说明", icon: Type },
];

export function isLineTool(tool: MapToolKey): boolean {
  return (
    tool === "line" ||
    tool === "arrow_straight_single" ||
    tool === "arrow_straight_double" ||
    tool === "arrow_curve_single" ||
    tool === "arrow_curve_double"
  );
}

export function isArrowTool(tool: MapToolKey): boolean {
  return (
    tool === "arrow_straight_single" ||
    tool === "arrow_straight_double" ||
    tool === "arrow_curve_single" ||
    tool === "arrow_curve_double"
  );
}

export function isCategoryTool(tool: MapToolKey): boolean {
  return tool === "point" || tool === "polygon" || tool === "circle" || tool === "rectangle";
}

export function isAreaCategoryTool(tool: MapToolKey): boolean {
  return tool === "polygon" || tool === "circle" || tool === "rectangle";
}

export function isCustomDrawingTool(tool: MapToolKey): boolean {
  return isArrowTool(tool) || tool === "text_note" || tool === "number_label";
}
