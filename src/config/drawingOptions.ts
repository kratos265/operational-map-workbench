import type { GmOptionsPartial } from "@geoman-io/maplibre-geoman-free";
import type { FeatureCategory, MapToolKey } from "../types";

export const categoryOptions: Array<{ id: FeatureCategory; label: string }> = [
  { id: "target", label: "目标" },
  { id: "support_unit", label: "协作单位" },
  { id: "dock", label: "码头" },
  { id: "risk_high", label: "高风险地区" },
  { id: "risk_medium", label: "中风险地区" },
  { id: "risk_low", label: "低风险地区" },
  { id: "flow_arrow", label: "流向箭头" },
  { id: "text_note", label: "文本说明" },
];

export const toolbarTools: Array<{
  id: MapToolKey;
  label: string;
  title: string;
}> = [
  { id: "box_select", label: "框选", title: "拖拽框选多个对象" },
  { id: "point", label: "点", title: "创建点标注" },
  { id: "line", label: "线", title: "创建线标注" },
  { id: "polygon", label: "面", title: "创建面标注" },
  { id: "circle", label: "圆", title: "创建圆形范围" },
  { id: "rectangle", label: "矩形", title: "创建矩形范围" },
  { id: "arrow_straight_single", label: "单向直箭头", title: "创建单向直线箭头" },
  { id: "arrow_straight_double", label: "双向直箭头", title: "创建双向直线箭头" },
  { id: "arrow_curve_single", label: "单向曲箭头", title: "创建单向曲线箭头" },
  { id: "arrow_curve_double", label: "双向曲箭头", title: "创建双向曲线箭头" },
  { id: "text_note", label: "文本框", title: "在地图上放置文本说明" },
];

const hiddenSymbol = [{ type: "symbol" as const, paint: { "icon-opacity": 0 } }];
const visibleSymbol = [{ type: "symbol" as const, paint: { "icon-opacity": 0.9 } }];
const hiddenLine = [{ type: "line" as const, paint: { "line-opacity": 0, "line-width": 2 } }];
const visibleLine = [
  {
    type: "line" as const,
    paint: {
      "line-color": "#6cc8ff",
      "line-opacity": 1,
      "line-width": 3,
    },
  },
];
const hiddenPolygon = [
  { type: "fill" as const, paint: { "fill-opacity": 0 } },
  { type: "line" as const, paint: { "line-opacity": 0, "line-width": 2 } },
];
const visiblePolygon = [
  {
    type: "fill" as const,
    paint: {
      "fill-color": "#1d4ed8",
      "fill-opacity": 0.16,
    },
  },
  {
    type: "line" as const,
    paint: {
      "line-color": "#7dd3fc",
      "line-opacity": 1,
      "line-width": 2.4,
    },
  },
];

export const geomanOptions: GmOptionsPartial = {
  settings: {
    useControlsUi: false,
    controlsUiEnabledByDefault: false,
    controlsCollapsible: false,
    awaitDataUpdatesOnEvents: true,
    snapDistance: 18,
    idGenerator: (shapeGeoJson) =>
      String(shapeGeoJson.properties?.id ?? `feature_${crypto.randomUUID()}`),
  },
  layerStyles: {
    marker: {
      gm_main: hiddenSymbol,
      gm_standby: hiddenSymbol,
      gm_temporary: visibleSymbol,
      gm_internal: visibleSymbol,
    },
    circle_marker: {
      gm_main: [
        {
          type: "circle" as const,
          paint: {
            "circle-opacity": 0,
            "circle-stroke-opacity": 0,
          },
        },
      ],
      gm_standby: [
        {
          type: "circle" as const,
          paint: {
            "circle-opacity": 0,
            "circle-stroke-opacity": 0,
          },
        },
      ],
      gm_temporary: [
        {
          type: "circle" as const,
          paint: {
            "circle-radius": 5.5,
            "circle-color": "#6cc8ff",
            "circle-opacity": 0.75,
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 1.4,
            "circle-stroke-opacity": 1,
          },
        },
      ],
    },
    line: {
      gm_main: hiddenLine,
      gm_standby: hiddenLine,
      gm_temporary: visibleLine,
      gm_internal: visibleLine,
    },
    rectangle: {
      gm_main: hiddenPolygon,
      gm_standby: hiddenPolygon,
      gm_temporary: visiblePolygon,
      gm_internal: visiblePolygon,
    },
    polygon: {
      gm_main: hiddenPolygon,
      gm_standby: hiddenPolygon,
      gm_temporary: visiblePolygon,
      gm_internal: visiblePolygon,
    },
    circle: {
      gm_main: hiddenPolygon,
      gm_standby: hiddenPolygon,
      gm_temporary: visiblePolygon,
      gm_internal: visiblePolygon,
    },
  },
};
