import type { OverlayLayerConfig } from "../types";

export const overlayLayers: OverlayLayerConfig[] = [
  {
    id: "details",
    name: "详细信息",
    type: "display",
    sourceType: "geojson",
    source: "detail-cards",
    visible: false,
    opacity: 1,
    zIndex: 130,
    metadata: {
      description: "地图上的图片、视频与说明卡片",
    },
  },
];
