import type { GeoJSONSource, Map as MapLibreMap, StyleSpecification } from "maplibre-gl";
import { basemaps } from "../config/basemaps";
import type {
  AreaLabelCollection,
  BasemapConfig,
  DisplayLayerCollection,
  DisplayPointCollection,
  MeasurementLabelCollection,
} from "../types";

export const DISPLAY_SOURCE_ID = "display-features";
export const DISPLAY_POINT_SOURCE_ID = "display-points";
export const DISPLAY_FILL_LAYER_ID = "display-area-fill";
export const DISPLAY_AREA_STROKE_LAYER_ID = "display-area-stroke";
export const DISPLAY_AREA_HIT_LAYER_ID = "display-area-hit";
export const DISPLAY_LINE_LAYER_ID = "display-line";
export const DISPLAY_LINE_HIT_LAYER_ID = "display-line-hit";
export const DISPLAY_POINT_HALO_LAYER_ID = "display-point-halo";
export const DISPLAY_POINT_ICON_LAYER_ID = "display-point-icons";
export const DISPLAY_POINT_LABEL_LAYER_ID = "display-point-labels";
export const DISPLAY_POINT_HIT_LAYER_ID = "display-point-hit";
export const DISPLAY_MEASUREMENT_SOURCE_ID = "display-measurements";
export const DISPLAY_MEASUREMENT_LABEL_LAYER_ID = "display-measurement-label";
export const DISPLAY_AREA_LABEL_SOURCE_ID = "display-area-labels";
export const DISPLAY_AREA_LABEL_LAYER_ID = "display-area-label-center";
export const DISPLAY_AREA_LABEL_BELOW_LAYER_ID = "display-area-label-below";
export const DISPLAY_AREA_LABEL_RIGHT_LAYER_ID = "display-area-label-right";

const EMPTY_COLLECTION: DisplayLayerCollection = {
  type: "FeatureCollection",
  features: [],
};

const EMPTY_POINT_COLLECTION: DisplayPointCollection = {
  type: "FeatureCollection",
  features: [],
};

const EMPTY_MEASUREMENT_COLLECTION: MeasurementLabelCollection = {
  type: "FeatureCollection",
  features: [],
};

const EMPTY_AREA_LABEL_COLLECTION: AreaLabelCollection = {
  type: "FeatureCollection",
  features: [],
};

export function buildMapStyle(): StyleSpecification {
  const style: StyleSpecification = {
    version: 8,
    name: "operational-map-workbench-overlay",
    glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf",
    sources: {
      [DISPLAY_SOURCE_ID]: {
        type: "geojson",
        data: EMPTY_COLLECTION,
      },
      [DISPLAY_POINT_SOURCE_ID]: {
        type: "geojson",
        data: EMPTY_POINT_COLLECTION,
      },
      [DISPLAY_MEASUREMENT_SOURCE_ID]: {
        type: "geojson",
        data: EMPTY_MEASUREMENT_COLLECTION,
      },
      [DISPLAY_AREA_LABEL_SOURCE_ID]: {
        type: "geojson",
        data: EMPTY_AREA_LABEL_COLLECTION,
      },
    },
    layers: [
      {
        id: "map-background",
        type: "background",
        paint: {
          "background-color": "rgba(0,0,0,0)",
          "background-opacity": 0,
        },
      },
      {
        id: DISPLAY_FILL_LAYER_ID,
        type: "fill",
        source: DISPLAY_SOURCE_ID,
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: {
          "fill-color": ["get", "renderFillColor"],
          "fill-opacity": ["get", "renderOpacity"],
        },
      },
      {
        id: DISPLAY_AREA_STROKE_LAYER_ID,
        type: "line",
        source: DISPLAY_SOURCE_ID,
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: {
          "line-color": ["get", "renderColor"],
          "line-width": ["get", "renderLineWidth"],
          "line-dasharray": [
            "match",
            ["get", "renderLineDashStyle"],
            "dashed",
            ["literal", [1.6, 1.2]],
            ["literal", [1, 0]],
          ],
          "line-opacity": 1,
        },
      },
      {
        id: DISPLAY_AREA_HIT_LAYER_ID,
        type: "fill",
        source: DISPLAY_SOURCE_ID,
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: {
          "fill-color": "#ffffff",
          "fill-opacity": 0.01,
        },
      },
      {
        id: DISPLAY_LINE_LAYER_ID,
        type: "line",
        source: DISPLAY_SOURCE_ID,
        filter: ["==", ["geometry-type"], "LineString"],
        paint: {
          "line-color": ["get", "renderColor"],
          "line-width": ["get", "renderLineWidth"],
          "line-dasharray": [
            "match",
            ["get", "renderLineDashStyle"],
            "dashed",
            ["literal", [1.6, 1.2]],
            ["literal", [1, 0]],
          ],
          "line-opacity": 1,
        },
      },
      {
        id: DISPLAY_LINE_HIT_LAYER_ID,
        type: "line",
        source: DISPLAY_SOURCE_ID,
        filter: ["==", ["geometry-type"], "LineString"],
        paint: {
          "line-color": "rgba(255,255,255,0)",
          "line-width": 16,
        },
      },
      {
        id: DISPLAY_POINT_HALO_LAYER_ID,
        type: "circle",
        source: DISPLAY_POINT_SOURCE_ID,
        filter: ["==", ["get", "pulse"], true],
        paint: {
          "circle-color": ["get", "haloColor"],
          "circle-radius": 12,
          "circle-opacity": 0.18,
          "circle-blur": 0.55,
        },
      },
      {
        id: DISPLAY_POINT_ICON_LAYER_ID,
        type: "symbol",
        source: DISPLAY_POINT_SOURCE_ID,
        filter: ["!=", ["get", "kind"], "arrow_label"],
        layout: {
          "icon-image": ["get", "iconId"],
          "icon-anchor": "center",
          "icon-size": ["coalesce", ["get", "iconScale"], 1],
          "icon-rotate": ["coalesce", ["get", "rotation"], 0],
          "icon-rotation-alignment": "map",
          "icon-pitch-alignment": "map",
          "icon-keep-upright": false,
          "icon-allow-overlap": true,
          "symbol-sort-key": ["coalesce", ["get", "renderPriority"], 0],
        },
      },
      {
        id: DISPLAY_POINT_LABEL_LAYER_ID,
        type: "symbol",
        source: DISPLAY_POINT_SOURCE_ID,
        filter: ["==", ["get", "showLabel"], true],
        layout: {
          "text-field": ["get", "labelText"],
          "text-size": ["coalesce", ["get", "textSize"], 12],
          "text-font": ["Noto Sans Regular"],
          "text-anchor": [
            "coalesce",
            ["get", "labelAnchor"],
            [
              "match",
              ["get", "kind"],
              "number_label",
              "center",
              "text_note",
              "left",
              "arrow_label",
              "bottom",
              "top",
            ],
          ],
          "text-offset": [
            "match",
            ["coalesce", ["get", "labelAnchor"], ""],
            "left",
            ["literal", [0.56, 0.05]],
            "top",
            ["literal", [0, 1.25]],
            [
              "match",
              ["get", "kind"],
              "number_label",
              ["literal", [0, 0]],
              "text_note",
              ["literal", [0.8, 0]],
              "arrow_label",
              ["literal", [0, -0.8]],
              ["literal", [0, 1.8]],
            ],
          ],
          "text-allow-overlap": true,
          "symbol-sort-key": ["coalesce", ["get", "renderPriority"], 0],
        },
        paint: {
          "text-color": ["coalesce", ["get", "textColor"], "#f8fafc"],
          "text-halo-color": ["coalesce", ["get", "textHaloColor"], "rgba(9, 15, 18, 0.94)"],
          "text-halo-width": ["coalesce", ["get", "textHaloWidth"], 1.6],
        },
      },
      {
        id: DISPLAY_POINT_HIT_LAYER_ID,
        type: "circle",
        source: DISPLAY_POINT_SOURCE_ID,
        paint: {
          "circle-radius": 18,
          "circle-color": "#ffffff",
          "circle-opacity": 0.01,
        },
      },
      {
        id: DISPLAY_AREA_LABEL_LAYER_ID,
        type: "symbol",
        source: DISPLAY_AREA_LABEL_SOURCE_ID,
        filter: ["==", ["get", "placement"], "center"],
        layout: {
          "text-field": ["get", "labelText"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 12,
          "text-anchor": "center",
          "text-allow-overlap": true,
          "text-offset": [0, 0.45],
        },
        paint: {
          "text-color": "#e5eef2",
          "text-halo-color": "rgba(9, 15, 18, 0.92)",
          "text-halo-width": 1.4,
        },
      },
      {
        id: DISPLAY_AREA_LABEL_BELOW_LAYER_ID,
        type: "symbol",
        source: DISPLAY_AREA_LABEL_SOURCE_ID,
        filter: ["==", ["get", "placement"], "below"],
        layout: {
          "text-field": ["get", "labelText"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 12,
          "text-anchor": "top",
          "text-allow-overlap": true,
          "text-offset": [0, 0.95],
        },
        paint: {
          "text-color": "#e5eef2",
          "text-halo-color": "rgba(9, 15, 18, 0.92)",
          "text-halo-width": 1.4,
        },
      },
      {
        id: DISPLAY_AREA_LABEL_RIGHT_LAYER_ID,
        type: "symbol",
        source: DISPLAY_AREA_LABEL_SOURCE_ID,
        filter: ["==", ["get", "placement"], "right"],
        layout: {
          "text-field": ["get", "labelText"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 12,
          "text-anchor": "left",
          "text-allow-overlap": true,
          "text-offset": [0.8, 0],
        },
        paint: {
          "text-color": "#e5eef2",
          "text-halo-color": "rgba(9, 15, 18, 0.92)",
          "text-halo-width": 1.4,
        },
      },
      {
        id: DISPLAY_MEASUREMENT_LABEL_LAYER_ID,
        type: "symbol",
        source: DISPLAY_MEASUREMENT_SOURCE_ID,
        layout: {
          "text-field": ["get", "labelText"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 12,
          "text-line-height": 1.15,
          "text-anchor": "bottom",
          "text-offset": [0, -0.7],
          "text-allow-overlap": true,
        },
        paint: {
          "text-color": "#f8fafc",
          "text-halo-color": "rgba(9, 15, 18, 0.96)",
          "text-halo-width": 1.4,
        },
      },
    ],
  };

  return style;
}

export function setActiveBasemap(): void {
  // Tencent base map lives under the transparent MapLibre overlay.
}

export function setDisplayCollection(
  map: MapLibreMap,
  collection: DisplayLayerCollection,
): void {
  const source = map.getSource(DISPLAY_SOURCE_ID) as GeoJSONSource | undefined;
  source?.setData(collection);
}

export function setPointCollection(
  map: MapLibreMap,
  collection: DisplayPointCollection,
): void {
  const source = map.getSource(DISPLAY_POINT_SOURCE_ID) as GeoJSONSource | undefined;
  source?.setData(collection);
}

export function setMeasurementCollection(
  map: MapLibreMap,
  collection: MeasurementLabelCollection,
): void {
  const source = map.getSource(DISPLAY_MEASUREMENT_SOURCE_ID) as GeoJSONSource | undefined;
  source?.setData(collection);
}

export function setAreaLabelCollection(
  map: MapLibreMap,
  collection: AreaLabelCollection,
): void {
  const source = map.getSource(DISPLAY_AREA_LABEL_SOURCE_ID) as GeoJSONSource | undefined;
  source?.setData(collection);
}

export function getInteractiveDisplayLayerIds(): string[] {
  return [DISPLAY_POINT_HIT_LAYER_ID, DISPLAY_AREA_HIT_LAYER_ID, DISPLAY_LINE_HIT_LAYER_ID];
}

export function getInitialBasemapId(): string {
  const preferred = basemaps.find((item) => item.visible);
  return preferred?.id ?? basemaps[0]?.id ?? "street";
}

export function getBasemapById(id: string): BasemapConfig | null {
  return basemaps.find((item) => item.id === id) ?? null;
}

export function getBasemapSourceIds(): string[] {
  return [];
}

export function getBasemapLayerIds(): string[] {
  return [];
}

export function getBasemapFallbackId(id: string): string {
  return getBasemapById(id)?.fallbackId ?? getInitialBasemapId();
}
