import type { BasemapConfig } from "../types";

export const basemaps: BasemapConfig[] = [
  {
    id: "street",
    name: "明亮街道",
    type: "street",
    visible: true,
    metadata: {
      source: "Tencent Vector BaseMap",
      fallback: "腾讯矢量街道底图",
    },
  },
  {
    id: "satellite",
    name: "高清卫星",
    type: "satellite",
    visible: false,
    fallbackId: "street",
    metadata: {
      source: "Tencent Satellite BaseMap",
      fallback: "腾讯高清卫星底图",
    },
  },
  {
    id: "hybrid",
    name: "混合",
    type: "hybrid",
    visible: false,
    fallbackId: "street",
    metadata: {
      source: "Tencent Satellite + Label BaseMap",
      fallback: "腾讯卫星底图叠加路网标注",
    },
  },
];
