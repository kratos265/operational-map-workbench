import { bbox, booleanPointInPolygon, point as turfPoint } from "@turf/turf";
import maplibregl, { AttributionControl, ScaleControl } from "maplibre-gl";
import type {
  AreaLabelCollection,
  BusinessFeature,
  BusinessFeatureCollection,
  DisplayLayerCollection,
  DisplayPointCollection,
  MeasurementLabelCollection,
  RectangleTransformMode,
} from "../types";
import { gcj02ToWgs84, wgs84ToGcj02 } from "../utils/coordTransform";
import { normalizeFeature, rotatePolygonFeature } from "../utils/geojson";
import { getCategorySpriteDefinitions } from "./featureStyles";
import {
  buildMapStyle,
  DISPLAY_AREA_LABEL_BELOW_LAYER_ID,
  DISPLAY_AREA_LABEL_LAYER_ID,
  DISPLAY_AREA_LABEL_RIGHT_LAYER_ID,
  DISPLAY_AREA_HIT_LAYER_ID,
  DISPLAY_AREA_STROKE_LAYER_ID,
  DISPLAY_FILL_LAYER_ID,
  DISPLAY_LINE_LAYER_ID,
  DISPLAY_POINT_HALO_LAYER_ID,
  DISPLAY_POINT_HIT_LAYER_ID,
  DISPLAY_POINT_ICON_LAYER_ID,
  DISPLAY_POINT_LABEL_LAYER_ID,
  DISPLAY_MEASUREMENT_LABEL_LAYER_ID,
  getInteractiveDisplayLayerIds,
  setAreaLabelCollection,
  setDisplayCollection,
  setMeasurementCollection,
  setPointCollection,
} from "./layerRegistry";
import { loadQQMapSdk } from "../services/qqMapSdk";
import {
  captureCompositeCanvas,
  createTencentCommittedRenderer,
  type TencentCommittedRenderer,
} from "./tencentCommittedRenderer";
import { isJurisdictionBoundaryFeature, isManagedDemoFeature } from "../workbench/taskPresets";

type ScreenPoint = { x: number; y: number };

type RectangleTransformHandlers = {
  onStart: (feature: BusinessFeature, mode: RectangleTransformMode, handleIndex: number | null) => void;
  onPreview: (feature: BusinessFeature, mode: RectangleTransformMode, handleIndex: number | null) => void;
  onCommit: (feature: BusinessFeature, mode: RectangleTransformMode, handleIndex: number | null) => void;
  onCancel: (feature: BusinessFeature, mode: RectangleTransformMode, handleIndex: number | null) => void;
};

type AreaDragHandlers = {
  onStart: (feature: BusinessFeature) => void;
  onPreview: (feature: BusinessFeature) => void;
  onCommit: (feature: BusinessFeature) => void;
  onCancel: (feature: BusinessFeature) => void;
};

type PointDragHandlers = {
  onStart: (feature: BusinessFeature) => void;
  onPreview: (feature: BusinessFeature) => void;
  onCommit: (feature: BusinessFeature) => void;
  onCancel: (feature: BusinessFeature) => void;
};

type PrimaryPointerHandlers = {
  onMove: (lngLat: [number, number] | null) => void;
  onClick: (lngLat: [number, number]) => void;
};

export type ScreenViewportPoint = { x: number; y: number };

export interface MapViewportHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  setZoom: (zoom: number) => void;
  getZoom: () => number;
  project: (lngLat: [number, number]) => ScreenViewportPoint;
  isInView: (lngLat: [number, number]) => boolean;
  onViewportChange: (handler: () => void) => () => void;
}

export interface MapBridge extends MapViewportHandle {
  map: maplibregl.Map;
  ready: Promise<void>;
  setBasemap: (id: string) => void;
  setEditOverlayActive: (active: boolean) => void;
  setDisplayData: (collection: DisplayLayerCollection) => void;
  setPointData: (collection: DisplayPointCollection) => void;
  setMeasurementData: (collection: MeasurementLabelCollection) => void;
  setAreaLabelData: (collection: AreaLabelCollection) => void;
  setSelectionEnabled: (enabled: boolean) => void;
  setBoxSelectionEnabled: (enabled: boolean) => void;
  setFeatureSelectHandler: (handler: (ids: string[]) => void) => void;
  setBlankClickHandler: (handler: () => void) => void;
  setCoordinateHandler: (handler: (value: [number, number] | null) => void) => void;
  setPrimaryPointerHandlers: (handlers: Partial<PrimaryPointerHandlers>) => void;
  setRectangleTransformHandlers: (handlers: Partial<RectangleTransformHandlers>) => void;
  setAreaDragHandlers: (handlers: Partial<AreaDragHandlers>) => void;
  setPointDragHandlers: (handlers: Partial<PointDragHandlers>) => void;
  clearAreaEditOverlay: () => void;
  setCustomAreaTarget: (feature: BusinessFeature | null) => void;
  setRectangleTransformTarget: (feature: BusinessFeature | null) => void;
  setAreaDragTarget: (feature: BusinessFeature | null) => void;
  setPointDragTarget: (feature: BusinessFeature | null) => void;
  cancelActiveInteraction: () => void;
  toEditFeature: (feature: BusinessFeature) => BusinessFeature;
  fromEditFeature: (feature: BusinessFeature) => BusinessFeature;
  flyTo: (lngLat: [number, number], zoom?: number) => void;
  jumpTo: (lngLat: [number, number], zoom?: number) => void;
  fitToCollection: (collection: BusinessFeatureCollection) => void;
  ensureDragPanEnabled: () => void;
  getCenter: () => [number, number];
  resize: () => void;
  destroy: () => void;
  getBounds: () => [number, number, number, number] | null;
  getBasemapCanvas: () => HTMLCanvasElement | null;
}

type CreateMapOptions = {
  interactive?: boolean;
  initialCenter?: [number, number];
  initialZoom?: number;
  showCommittedOverlay?: boolean;
  disableNativeCommittedRenderer?: boolean;
  renderAllFeaturesInMapLibre?: boolean;
  pixelRatio?: number;
};

function toGcjPair(lngLat: [number, number]): [number, number] {
  return wgs84ToGcj02(lngLat[0], lngLat[1]);
}

function toWgsPair(lngLat: [number, number]): [number, number] {
  return gcj02ToWgs84(lngLat[0], lngLat[1]);
}

function transformGeometryCoordinates(
  geometry: BusinessFeature["geometry"],
  transform: (lngLat: [number, number]) => [number, number],
): BusinessFeature["geometry"] {
  if (geometry.type === "Point") {
    return {
      ...geometry,
      coordinates: transform(geometry.coordinates as [number, number]),
    };
  }

  if (geometry.type === "LineString") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((coordinates) => transform(coordinates as [number, number])),
    };
  }

  if (geometry.type === "Polygon") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((ring) =>
        ring.map((coordinates) => transform(coordinates as [number, number])),
      ),
    };
  }

  if (geometry.type === "MultiLineString") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((line) =>
        line.map((coordinates) => transform(coordinates as [number, number])),
      ),
    };
  }

  if (geometry.type === "MultiPolygon") {
    return {
      ...geometry,
      coordinates: geometry.coordinates.map((polygon) =>
        polygon.map((ring) =>
          ring.map((coordinates) => transform(coordinates as [number, number])),
        ),
      ),
    };
  }

  return geometry;
}

function transformFeature(
  feature: BusinessFeature,
  transform: (lngLat: [number, number]) => [number, number],
): BusinessFeature {
  return {
    ...feature,
    geometry: transformGeometryCoordinates(feature.geometry, transform),
    properties: {
      ...feature.properties,
      numberLabelPosition: feature.properties.numberLabelPosition
        ? transform(feature.properties.numberLabelPosition)
        : undefined,
    },
  };
}

function transformBusinessFeatureCollection(
  collection: BusinessFeatureCollection,
  transform: (lngLat: [number, number]) => [number, number],
): BusinessFeatureCollection {
  return {
    ...collection,
    features: collection.features.map((feature) => transformFeature(feature, transform)),
  };
}

function transformDisplayLayerCollection(
  collection: DisplayLayerCollection,
  transform: (lngLat: [number, number]) => [number, number],
): DisplayLayerCollection {
  return {
    ...collection,
    features: collection.features.map((feature) => ({
      ...feature,
      geometry: transformGeometryCoordinates(feature.geometry as BusinessFeature["geometry"], transform) as typeof feature.geometry,
    })),
  };
}

function transformDisplayPointCollection(
  collection: DisplayPointCollection,
  transform: (lngLat: [number, number]) => [number, number],
): DisplayPointCollection {
  return {
    ...collection,
    features: collection.features.map((feature) => ({
      ...feature,
      geometry: {
        ...feature.geometry,
        coordinates: transform(feature.geometry.coordinates as [number, number]),
      },
    })),
  };
}

function transformMeasurementCollection(
  collection: MeasurementLabelCollection,
  transform: (lngLat: [number, number]) => [number, number],
): MeasurementLabelCollection {
  return {
    ...collection,
    features: collection.features.map((feature) => ({
      ...feature,
      geometry: {
        ...feature.geometry,
        coordinates: transform(feature.geometry.coordinates as [number, number]),
      },
    })),
  };
}

function transformAreaLabelCollection(
  collection: AreaLabelCollection,
  transform: (lngLat: [number, number]) => [number, number],
): AreaLabelCollection {
  return {
    ...collection,
    features: collection.features.map((feature) => ({
      ...feature,
      geometry: {
        ...feature.geometry,
        coordinates: transform(feature.geometry.coordinates as [number, number]),
      },
    })),
  };
}

function filterManagedDisplayCollection(
  collection: DisplayLayerCollection,
): DisplayLayerCollection {
  return {
    ...collection,
    features: collection.features.filter((feature) => {
      const targetId = String(feature.properties.parentId ?? feature.id ?? feature.properties.id);
      return !isManagedDemoFeature(targetId) && !isJurisdictionBoundaryFeature(targetId);
    }),
  };
}

function filterManagedPointCollection(
  collection: DisplayPointCollection,
): DisplayPointCollection {
  return {
    ...collection,
    features: collection.features.filter((feature) => {
      const targetId = feature.properties.parentId ?? feature.properties.id;
      return !isManagedDemoFeature(targetId) && !isJurisdictionBoundaryFeature(targetId);
    }),
  };
}

function hideCommittedDisplayLayers(map: maplibregl.Map): void {
  [
    DISPLAY_FILL_LAYER_ID,
    DISPLAY_AREA_STROKE_LAYER_ID,
    DISPLAY_LINE_LAYER_ID,
    DISPLAY_POINT_HALO_LAYER_ID,
    DISPLAY_POINT_ICON_LAYER_ID,
    DISPLAY_POINT_LABEL_LAYER_ID,
    DISPLAY_MEASUREMENT_LABEL_LAYER_ID,
    DISPLAY_AREA_LABEL_LAYER_ID,
    DISPLAY_AREA_LABEL_BELOW_LAYER_ID,
    DISPLAY_AREA_LABEL_RIGHT_LAYER_ID,
  ].forEach((layerId) => {
    if (map.getLayer(layerId)) {
      map.setLayoutProperty(layerId, "visibility", "none");
    }
  });
}

function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("无法加载 SVG sprite"));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

function pointFromClient(container: HTMLElement, event: MouseEvent): [number, number] {
  const rect = container.getBoundingClientRect();
  return [event.clientX - rect.left, event.clientY - rect.top];
}

function getPolygonRing(feature: BusinessFeature): [number, number][] | null {
  if (feature.geometry.type !== "Polygon") return null;
  const [ring = []] = feature.geometry.coordinates;
  return ring.length >= 4 ? ring.map((point) => [point[0], point[1]]) : null;
}

function getPolygonCorners(feature: BusinessFeature): [number, number][] | null {
  const ring = getPolygonRing(feature);
  if (!ring || ring.length < 5) return null;
  return ring.slice(0, -1).slice(0, 4);
}

function projectLngLat(map: maplibregl.Map, coordinates: [number, number]): ScreenPoint {
  const point = map.project({ lng: coordinates[0], lat: coordinates[1] });
  return { x: point.x, y: point.y };
}

function unprojectPoint(map: maplibregl.Map, point: ScreenPoint): [number, number] {
  const lngLat = map.unproject([point.x, point.y]);
  return [lngLat.lng, lngLat.lat];
}

function addPoint(a: ScreenPoint, b: ScreenPoint): ScreenPoint {
  return { x: a.x + b.x, y: a.y + b.y };
}

function subtractPoint(a: ScreenPoint, b: ScreenPoint): ScreenPoint {
  return { x: a.x - b.x, y: a.y - b.y };
}

function scalePoint(point: ScreenPoint, scalar: number): ScreenPoint {
  return { x: point.x * scalar, y: point.y * scalar };
}

function pointLength(point: ScreenPoint): number {
  return Math.hypot(point.x, point.y);
}

function normalizePoint(point: ScreenPoint): ScreenPoint {
  const length = pointLength(point);
  if (length <= 0.0001) return { x: 1, y: 0 };
  return { x: point.x / length, y: point.y / length };
}

function dotPoint(a: ScreenPoint, b: ScreenPoint): number {
  return a.x * b.x + a.y * b.y;
}

function averagePoints(points: ScreenPoint[]): ScreenPoint {
  if (points.length === 0) return { x: 0, y: 0 };
  const sum = points.reduce((acc, point) => addPoint(acc, point), { x: 0, y: 0 });
  return scalePoint(sum, 1 / points.length);
}

function featureFromPolygonPoints(
  map: maplibregl.Map,
  sourceFeature: BusinessFeature,
  points: ScreenPoint[],
): BusinessFeature {
  const ring = points.map((point) => unprojectPoint(map, point));
  const closedRing = [...ring, [...ring[0]] as [number, number]];
  return normalizeFeature(
    {
      ...sourceFeature,
      geometry: {
        type: "Polygon",
        coordinates: [closedRing],
      },
      properties: {
        ...sourceFeature.properties,
        updatedAt: new Date().toISOString(),
      },
    },
    sourceFeature.properties.category,
  );
}

function rotateFeatureToAngle(
  feature: BusinessFeature,
  centerPx: ScreenPoint,
  startAngleRad: number,
  currentPointerPx: ScreenPoint,
): BusinessFeature {
  const currentAngle = Math.atan2(currentPointerPx.y - centerPx.y, currentPointerPx.x - centerPx.x);
  const deltaDeg = ((currentAngle - startAngleRad) * 180) / Math.PI;
  return rotatePolygonFeature(feature, deltaDeg);
}

function scaleRectangleFromCorner(
  map: maplibregl.Map,
  feature: BusinessFeature,
  handleIndex: number,
  pointerPx: ScreenPoint,
): BusinessFeature | null {
  const corners = getPolygonCorners(feature);
  if (!corners || handleIndex < 0 || handleIndex > 3) return null;

  const cornersPx = corners.map((coordinates) => projectLngLat(map, coordinates));
  const oppositeIndex = (handleIndex + 2) % 4;
  const adjacentAIndex = (oppositeIndex + 1) % 4;
  const adjacentBIndex = (oppositeIndex + 3) % 4;

  const opposite = cornersPx[oppositeIndex];
  const axisA = normalizePoint(subtractPoint(cornersPx[adjacentAIndex], opposite));
  const axisB = normalizePoint(subtractPoint(cornersPx[adjacentBIndex], opposite));
  const relative = subtractPoint(pointerPx, opposite);
  const edgeAMin = Math.max(pointLength(subtractPoint(cornersPx[adjacentAIndex], opposite)) * 0.18, 18);
  const edgeBMin = Math.max(pointLength(subtractPoint(cornersPx[adjacentBIndex], opposite)) * 0.18, 18);

  const edgeA = Math.max(dotPoint(relative, axisA), edgeAMin);
  const edgeB = Math.max(dotPoint(relative, axisB), edgeBMin);

  const nextCorners: ScreenPoint[] = new Array(4);
  nextCorners[oppositeIndex] = opposite;
  nextCorners[adjacentAIndex] = addPoint(opposite, scalePoint(axisA, edgeA));
  nextCorners[handleIndex] = addPoint(nextCorners[adjacentAIndex], scalePoint(axisB, edgeB));
  nextCorners[adjacentBIndex] = addPoint(opposite, scalePoint(axisB, edgeB));

  return featureFromPolygonPoints(map, feature, nextCorners);
}

function translatePolygonByPixels(
  map: maplibregl.Map,
  feature: BusinessFeature,
  deltaPx: ScreenPoint,
): BusinessFeature | null {
  const ring = getPolygonRing(feature);
  if (!ring) return null;

  const translatedRing = ring.map((coordinates) => {
    const current = map.project({ lng: coordinates[0], lat: coordinates[1] });
    const next = map.unproject([current.x + deltaPx.x, current.y + deltaPx.y]);
    return [next.lng, next.lat] as [number, number];
  });
  const translatedLabelPosition = feature.properties.numberLabelPosition
    ? (() => {
        const current = map.project({
          lng: feature.properties.numberLabelPosition![0],
          lat: feature.properties.numberLabelPosition![1],
        });
        const next = map.unproject([current.x + deltaPx.x, current.y + deltaPx.y]);
        return [next.lng, next.lat] as [number, number];
      })()
    : undefined;

  return normalizeFeature(
    {
      ...feature,
      geometry: {
        type: "Polygon",
        coordinates: [translatedRing],
      },
      properties: {
        ...feature.properties,
        numberLabelPosition: translatedLabelPosition,
        updatedAt: new Date().toISOString(),
      },
    },
    feature.properties.category,
  );
}

function getRectangleOverlayGeometry(map: maplibregl.Map, feature: BusinessFeature): {
  cornersPx: ScreenPoint[];
  centerPx: ScreenPoint;
  rotationAnchorPx: ScreenPoint;
} | null {
  const corners = getPolygonCorners(feature);
  if (!corners || corners.length !== 4) return null;

  const cornersPx = corners.map((coordinates) => projectLngLat(map, coordinates));
  const centerPx = averagePoints(cornersPx);
  const minX = Math.min(...cornersPx.map((point) => point.x));
  const maxX = Math.max(...cornersPx.map((point) => point.x));
  const maxY = Math.max(...cornersPx.map((point) => point.y));

  return {
    cornersPx,
    centerPx,
    rotationAnchorPx: { x: (minX + maxX) / 2, y: maxY },
  };
}

function getCircleOverlayGeometry(map: maplibregl.Map, feature: BusinessFeature): {
  centerPx: ScreenPoint;
  radiusPx: number;
  radiusHandlePx: ScreenPoint;
} | null {
  const ring = getPolygonRing(feature);
  if (!ring || ring.length < 4) return null;

  const pointsPx = ring
    .slice(0, -1)
    .map((coordinates) => projectLngLat(map, coordinates));
  if (pointsPx.length === 0) return null;

  const centerPx = averagePoints(pointsPx);
  const radiusPx = Math.max(
    pointsPx.reduce((acc, point) => acc + pointLength(subtractPoint(point, centerPx)), 0) /
      pointsPx.length,
    18,
  );

  return {
    centerPx,
    radiusPx,
    radiusHandlePx: { x: centerPx.x + radiusPx, y: centerPx.y },
  };
}

function scaleCircleFromHandle(
  map: maplibregl.Map,
  feature: BusinessFeature,
  pointerPx: ScreenPoint,
): BusinessFeature | null {
  const ring = getPolygonRing(feature);
  if (!ring || ring.length < 4) return null;

  const pointsPx = ring
    .slice(0, -1)
    .map((coordinates) => projectLngLat(map, coordinates));
  if (pointsPx.length === 0) return null;

  const centerPx = averagePoints(pointsPx);
  const baseRadiusPx = Math.max(
    pointsPx.reduce((acc, point) => acc + pointLength(subtractPoint(point, centerPx)), 0) /
      pointsPx.length,
    18,
  );
  const nextRadiusPx = Math.max(pointLength(subtractPoint(pointerPx, centerPx)), 18);
  const scaleFactor = nextRadiusPx / baseRadiusPx;

  const nextPoints = pointsPx.map((point) =>
    addPoint(centerPx, scalePoint(subtractPoint(point, centerPx), scaleFactor)),
  );

  return featureFromPolygonPoints(map, feature, nextPoints);
}

function isAreaNumberLabelFeature(feature: BusinessFeature): boolean {
  return (
    feature.properties.category === "number_label" &&
    (feature.geometry.type === "Polygon" || feature.geometry.type === "MultiPolygon")
  );
}

function movePointFeature(
  map: maplibregl.Map,
  feature: BusinessFeature,
  point: ScreenPoint,
): BusinessFeature | null {
  const lngLat = map.unproject([point.x, point.y]);
  if (isAreaNumberLabelFeature(feature)) {
    const nextPosition: [number, number] = [lngLat.lng, lngLat.lat];
    const inside = booleanPointInPolygon(turfPoint(nextPosition), feature as never);
    if (!inside) return null;
    return normalizeFeature(
      {
        ...feature,
        properties: {
          ...feature.properties,
          numberLabelPosition: nextPosition,
          updatedAt: new Date().toISOString(),
        },
      },
      feature.properties.category,
    );
  }

  if (feature.geometry.type !== "Point") return null;
  return normalizeFeature(
    {
      ...feature,
      geometry: {
        type: "Point",
        coordinates: [lngLat.lng, lngLat.lat],
      },
      properties: {
        ...feature.properties,
        updatedAt: new Date().toISOString(),
      },
    },
    feature.properties.category,
  );
}

function buildTencentBaseMap(id: string) {
  if (id === "satellite") {
    return {
      type: "satellite",
      features: ["base"],
    };
  }

  if (id === "hybrid") {
    return {
      type: "satellite",
      features: ["base", "point", "label", "arrow"],
    };
  }

  return {
    type: "vector",
    features: ["base", "building3d", "point", "label", "arrow"],
  };
}

function toTencentLatLng(TMapRef: any, lngLat: [number, number]): any {
  return new TMapRef.LatLng(lngLat[1], lngLat[0]);
}

  function fromTencentLatLng(value: any): [number, number] | null {
    if (!value) return null;
    const lng =
      typeof value.getLng === "function"
      ? value.getLng()
      : typeof value.lng === "number"
        ? value.lng
        : typeof value.longitude === "number"
          ? value.longitude
          : null;
  const lat =
    typeof value.getLat === "function"
      ? value.getLat()
      : typeof value.lat === "number"
        ? value.lat
        : typeof value.latitude === "number"
          ? value.latitude
          : null;
  return typeof lng === "number" && typeof lat === "number" ? [lng, lat] : null;
}

function fromTencentPoint(value: any): ScreenPoint | null {
  if (!value) return null;
  const x =
    typeof value.getX === "function"
      ? value.getX()
      : typeof value.x === "number"
        ? value.x
        : null;
  const y =
    typeof value.getY === "function"
      ? value.getY()
      : typeof value.y === "number"
        ? value.y
        : null;
  return typeof x === "number" && typeof y === "number" ? { x, y } : null;
}

function getTencentEventLngLat(event: any): [number, number] | null {
  const candidates = [
    event?.latLng,
    event?.lngLat,
    event?.detail?.latLng,
    event?.geometry?.position,
  ];
  for (const candidate of candidates) {
    const lngLat = fromTencentLatLng(candidate);
    if (lngLat) return lngLat;
  }
  return null;
}

export function createMap(
  container: HTMLElement,
  activeBasemapId: string,
  options: CreateMapOptions = {},
): MapBridge {
  const initialCenterWgs = options.initialCenter ?? [0.06, 0.03];
  const initialCenterGcj = toGcjPair(initialCenterWgs);
  const initialZoom = options.initialZoom ?? 10.8;
  const interactive = options.interactive !== false;

  container.style.position = "relative";
  container.style.overflow = "hidden";

  const tencentPane = document.createElement("div");
  tencentPane.className = "map-tencent-base";
  tencentPane.style.position = "absolute";
  tencentPane.style.inset = "0";
  tencentPane.style.zIndex = "0";
  tencentPane.style.pointerEvents = interactive ? "auto" : "none";
  if (!container.contains(tencentPane)) {
    container.prepend(tencentPane);
  }

  const overlayPane = document.createElement("div");
  overlayPane.className = "map-edit-overlay";
  overlayPane.style.position = "absolute";
  overlayPane.style.inset = "0";
  overlayPane.style.zIndex = "1";
  overlayPane.style.opacity = "0";
  overlayPane.style.visibility = "hidden";
  overlayPane.style.pointerEvents = "none";
  if (!container.contains(overlayPane)) {
    container.append(overlayPane);
  }

  const map = new maplibregl.Map({
    container: overlayPane,
    style: buildMapStyle(),
    center: initialCenterGcj,
    zoom: initialZoom,
    pitch: 0,
    bearing: 0,
    attributionControl: false,
    dragRotate: false,
    touchPitch: false,
    renderWorldCopies: false,
    maxPitch: 0,
    interactive,
    pixelRatio: options.pixelRatio,
    canvasContextAttributes: {
      preserveDrawingBuffer: true,
    },
  });

  let featureSelectHandler: (ids: string[]) => void = () => undefined;
  let blankClickHandler: () => void = () => undefined;
  let coordinateHandler: (value: [number, number] | null) => void = () => undefined;
  let primaryPointerHandlers: PrimaryPointerHandlers = {
    onMove: () => undefined,
    onClick: () => undefined,
  };
  let selectionEnabled = true;
  let boxSelectionEnabled = false;
  let destroyed = false;
  let haloAnimationFrame = 0;
  let suppressNextClick = false;
  let rectangleTransformTarget: BusinessFeature | null = null;
  let areaDragTarget: BusinessFeature | null = null;
  let pointDragTarget: BusinessFeature | null = null;
  let tencentMap: any = null;
  let TMapRef: any = null;
  let tencentRenderer: TencentCommittedRenderer | null = null;
  let syncRaf = 0;
  let editOverlayActive = false;
  let suppressTencentBlankClick = false;
  let latestDisplayCollection: DisplayLayerCollection = { type: "FeatureCollection", features: [] };
  let latestPointCollection: DisplayPointCollection = { type: "FeatureCollection", features: [] };
  let latestMeasurementCollection: MeasurementLabelCollection = {
    type: "FeatureCollection",
    features: [],
  };
  let latestAreaLabelCollection: AreaLabelCollection = {
    type: "FeatureCollection",
    features: [],
  };
  const viewportChangeHandlers = new Set<() => void>();

  let rectangleTransformHandlers: RectangleTransformHandlers = {
    onStart: () => undefined,
    onPreview: () => undefined,
    onCommit: () => undefined,
    onCancel: () => undefined,
  };
  let areaDragHandlers: AreaDragHandlers = {
    onStart: () => undefined,
    onPreview: () => undefined,
    onCommit: () => undefined,
    onCancel: () => undefined,
  };
  let pointDragHandlers: PointDragHandlers = {
    onStart: () => undefined,
    onPreview: () => undefined,
    onCommit: () => undefined,
    onCancel: () => undefined,
  };

  let rectangleGesture:
    | {
        mode: RectangleTransformMode;
        handleIndex: number | null;
        originalFeature: BusinessFeature;
        latestFeature: BusinessFeature;
        centerPx: ScreenPoint;
        startAngleRad: number;
        dragPanWasEnabled: boolean;
      }
    | null = null;

  let circleScaleGesture:
    | {
        originalFeature: BusinessFeature;
        latestFeature: BusinessFeature;
        dragPanWasEnabled: boolean;
      }
    | null = null;

  let areaDragGesture:
    | {
        originalFeature: BusinessFeature;
        latestFeature: BusinessFeature;
        startPointPx: ScreenPoint;
        dragPanWasEnabled: boolean;
      }
    | null = null;

  let pointDragGesture:
    | {
        originalFeature: BusinessFeature;
        latestFeature: BusinessFeature;
        dragPanWasEnabled: boolean;
      }
    | null = null;

  const interactiveLayerIds = getInteractiveDisplayLayerIds();

  const selectionBox = document.createElement("div");
  selectionBox.className = "map-selection-box";
  selectionBox.hidden = true;

  const transformWidget = document.createElement("div");
  transformWidget.className = "map-rotation-widget";
  transformWidget.hidden = true;

  const rotationLine = document.createElement("div");
  rotationLine.className = "map-rotation-widget__line";
  const rotationButton = document.createElement("button");
  rotationButton.type = "button";
  rotationButton.className = "map-rotation-widget__button";
  rotationButton.title = "拖拽旋转矩形";
  rotationButton.setAttribute("aria-label", "拖拽旋转矩形");
  rotationButton.textContent = "↻";

  const scaleHandles = Array.from({ length: 4 }, (_, index) => {
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "map-scale-handle";
    handle.title = "拖拽缩放矩形";
    handle.setAttribute("aria-label", `拖拽缩放矩形角点 ${index + 1}`);
    handle.dataset.handleIndex = String(index);
    return handle;
  });

  const circleRadiusHandle = document.createElement("button");
  circleRadiusHandle.type = "button";
  circleRadiusHandle.className = "map-scale-handle map-scale-handle--circle";
  circleRadiusHandle.title = "拖拽调整圆形半径";
  circleRadiusHandle.setAttribute("aria-label", "拖拽调整圆形半径");

  transformWidget.append(rotationLine, rotationButton, ...scaleHandles, circleRadiusHandle);
  container.append(selectionBox, transformWidget);

  map.addControl(new ScaleControl({ unit: "metric", maxWidth: 140 }), "bottom-left");
  map.addControl(new AttributionControl({ compact: true }), "bottom-left");
  container.addEventListener("mouseleave", () => {
    if (!editOverlayActive) {
      coordinateHandler(null);
      primaryPointerHandlers.onMove(null);
    }
  });

  function notifyViewportChange(): void {
    updateTransformWidget();
    viewportChangeHandlers.forEach((handler) => handler());
  }

  function getOverlayCenterGcj(): [number, number] {
    const center = map.getCenter();
    return [center.lng, center.lat];
  }

  function getTencentCenterGcj(): [number, number] {
    if (!tencentMap) {
      return getOverlayCenterGcj();
    }

    return fromTencentLatLng(tencentMap.getCenter?.()) ?? getOverlayCenterGcj();
  }

  function getTencentZoom(): number {
    if (!tencentMap || typeof tencentMap.getZoom !== "function") {
      return map.getZoom();
    }
    return Number(tencentMap.getZoom());
  }

  function getPrimaryCenterGcj(): [number, number] {
    if (editOverlayActive || !tencentMap) {
      return getOverlayCenterGcj();
    }
    return getTencentCenterGcj();
  }

  function getPrimaryZoom(): number {
    if (editOverlayActive || !tencentMap || typeof tencentMap.getZoom !== "function") {
      return map.getZoom();
    }
    return getTencentZoom();
  }

  function syncTencentFromOverlay(): void {
    if (!tencentMap || !TMapRef || destroyed) return;
    const [lng, lat] = getOverlayCenterGcj();
    const zoom = map.getZoom();
    const tencentCenter = toTencentLatLng(TMapRef, [lng, lat]);
    tencentMap.setCenter?.(tencentCenter);
    tencentMap.setZoom?.(zoom);
  }

  function syncOverlayFromTencent(): void {
    if (!tencentMap || destroyed) return;
    const center = getTencentCenterGcj();
    const zoom = getTencentZoom();
    map.jumpTo({
      center,
      zoom,
      pitch: 0,
      bearing: 0,
    });
  }

  function scheduleTencentSync(): void {
    if (!editOverlayActive) return;
    if (syncRaf !== 0) cancelAnimationFrame(syncRaf);
    syncRaf = requestAnimationFrame(() => {
      syncRaf = 0;
      syncTencentFromOverlay();
      notifyViewportChange();
    });
  }

  function setEditOverlayVisibility(active: boolean): void {
    editOverlayActive = active;
    overlayPane.style.opacity = active ? "1" : "0";
    overlayPane.style.visibility = active ? "visible" : "hidden";
    overlayPane.style.pointerEvents = active ? "auto" : "none";
    tencentPane.style.pointerEvents = active ? "none" : "auto";
    tencentRenderer?.setFeatureClickEnabled(selectionEnabled && !boxSelectionEnabled && !active);
    if (active) {
      syncOverlayFromTencent();
      map.resize();
    } else {
      clearAreaEditOverlay();
    }
    refreshMapLibreCollections();
    notifyViewportChange();
  }

  function projectViewportPoint(lngLat: [number, number]): ScreenViewportPoint {
    if (editOverlayActive) {
      const point = map.project(wgsToEditPair(lngLat));
      return { x: point.x, y: point.y };
    }

    const gcj = toGcjPair(lngLat);
    const tencentPoint = tencentMap?.projectToContainer?.(toTencentLatLng(TMapRef, gcj));
    const x =
      typeof tencentPoint?.x === "number"
        ? tencentPoint.x
        : typeof tencentPoint?.getX === "function"
          ? tencentPoint.getX()
          : null;
    const y =
      typeof tencentPoint?.y === "number"
        ? tencentPoint.y
        : typeof tencentPoint?.getY === "function"
          ? tencentPoint.getY()
          : null;

    if (typeof x === "number" && typeof y === "number") {
      return { x, y };
    }

    const point = map.project(gcj);
    return { x: point.x, y: point.y };
  }

  function createTencentPoint(point: ScreenPoint): any {
    if (TMapRef?.Point) {
      return new TMapRef.Point(point.x, point.y);
    }
    return { x: point.x, y: point.y };
  }

  function projectTencentGcjToContainer(lngLat: [number, number]): ScreenPoint | null {
    if (!tencentMap || !TMapRef || typeof tencentMap.projectToContainer !== "function") {
      return null;
    }

    try {
      return fromTencentPoint(tencentMap.projectToContainer(toTencentLatLng(TMapRef, lngLat)));
    } catch {
      return null;
    }
  }

  function unprojectTencentContainerToGcj(point: ScreenPoint): [number, number] | null {
    if (!tencentMap || typeof tencentMap.unprojectFromContainer !== "function") {
      return null;
    }

    const candidates = [createTencentPoint(point), { x: point.x, y: point.y }];
    for (const candidate of candidates) {
      try {
        const lngLat = fromTencentLatLng(tencentMap.unprojectFromContainer(candidate));
        if (lngLat) return lngLat;
      } catch {
        // Try the next supported point shape.
      }
    }
    return null;
  }

  function wgsToEditPair(lngLat: [number, number]): [number, number] {
    const gcj = toGcjPair(lngLat);
    const tencentPoint = projectTencentGcjToContainer(gcj);
    if (!tencentPoint) return gcj;

    const overlayLngLat = map.unproject([tencentPoint.x, tencentPoint.y]);
    return [overlayLngLat.lng, overlayLngLat.lat];
  }

  function editToWgsPair(lngLat: [number, number]): [number, number] {
    const point = map.project({ lng: lngLat[0], lat: lngLat[1] });
    const gcj = unprojectTencentContainerToGcj({ x: point.x, y: point.y });
    return toWgsPair(gcj ?? lngLat);
  }

  function getMapLibreCoordinateTransform(): (lngLat: [number, number]) => [number, number] {
    return editOverlayActive ? wgsToEditPair : toGcjPair;
  }

  function toEditFeature(feature: BusinessFeature): BusinessFeature {
    return transformFeature(feature, wgsToEditPair);
  }

  function fromEditFeature(feature: BusinessFeature): BusinessFeature {
    return normalizeFeature(
      transformFeature(feature, editToWgsPair),
      feature.properties.category,
    );
  }

  function refreshMapLibreCollections(): void {
    const transform = getMapLibreCoordinateTransform();
    const displayCollection = options.renderAllFeaturesInMapLibre
      ? latestDisplayCollection
      : filterManagedDisplayCollection(latestDisplayCollection);
    const pointCollection = options.renderAllFeaturesInMapLibre
      ? latestPointCollection
      : filterManagedPointCollection(latestPointCollection);

    setDisplayCollection(
      map,
      transformDisplayLayerCollection(displayCollection, transform),
    );
    setPointCollection(
      map,
      transformDisplayPointCollection(pointCollection, transform),
    );
    setMeasurementCollection(map, transformMeasurementCollection(latestMeasurementCollection, transform));
    setAreaLabelCollection(map, transformAreaLabelCollection(latestAreaLabelCollection, transform));
  }

  async function ensurePointSprites(): Promise<void> {
    const definitions = getCategorySpriteDefinitions();
    await Promise.all(
      definitions.map(async ({ id, svg }) => {
        if (map.hasImage(id)) return;
        const image = await loadSvgImage(svg);
        if (!map.hasImage(id)) {
          map.addImage(id, image, { pixelRatio: 2 });
        }
      }),
    );
  }

  function animatePointHalo(timestamp = 0): void {
    if (destroyed) return;
    if (map.isStyleLoaded() && map.getLayer(DISPLAY_POINT_HALO_LAYER_ID)) {
      const cycle = (timestamp % 1800) / 1800;
      const radius = 10 + cycle * 16;
      const opacity = 0.28 * (1 - cycle);
      map.setPaintProperty(DISPLAY_POINT_HALO_LAYER_ID, "circle-radius", radius);
      map.setPaintProperty(DISPLAY_POINT_HALO_LAYER_ID, "circle-opacity", opacity);
    }
    haloAnimationFrame = requestAnimationFrame(animatePointHalo);
  }

  function updateCursor(): void {
    const cursor =
      !selectionEnabled ? "" : boxSelectionEnabled && editOverlayActive ? "crosshair" : "";
    if (!selectionEnabled) {
      map.getCanvas().style.cursor = "";
      tencentPane.style.cursor = "";
      return;
    }
    map.getCanvas().style.cursor = editOverlayActive ? cursor : "";
    tencentPane.style.cursor = editOverlayActive ? "" : cursor;
  }

  function setTransformWidgetMode(mode: "hidden" | "rectangle" | "circle"): void {
    const showRectangle = mode === "rectangle";
    const showCircle = mode === "circle";
    rotationLine.hidden = !showRectangle;
    rotationButton.hidden = !showRectangle;
    scaleHandles.forEach((handle) => {
      handle.hidden = !showRectangle;
    });
    circleRadiusHandle.hidden = !showCircle;
  }

  function updateTransformWidget(): void {
    if (!editOverlayActive || !rectangleTransformTarget || !selectionEnabled || boxSelectionEnabled) {
      transformWidget.hidden = true;
      setTransformWidgetMode("hidden");
      return;
    }

    const preset = rectangleTransformTarget.properties.style.preset;
    if (preset === "rectangle") {
      const geometry = getRectangleOverlayGeometry(map, rectangleTransformTarget);
      if (!geometry) {
        transformWidget.hidden = true;
        setTransformWidgetMode("hidden");
        return;
      }

      transformWidget.hidden = false;
      setTransformWidgetMode("rectangle");
      rotationLine.style.left = `${geometry.rotationAnchorPx.x}px`;
      rotationLine.style.top = `${geometry.rotationAnchorPx.y}px`;
      rotationButton.style.left = `${geometry.rotationAnchorPx.x}px`;
      rotationButton.style.top = `${geometry.rotationAnchorPx.y + 28}px`;

      geometry.cornersPx.forEach((point, index) => {
        const handle = scaleHandles[index];
        handle.style.left = `${point.x}px`;
        handle.style.top = `${point.y}px`;
      });
      return;
    }

    if (preset === "circle") {
      const geometry = getCircleOverlayGeometry(map, rectangleTransformTarget);
      if (!geometry) {
        transformWidget.hidden = true;
        setTransformWidgetMode("hidden");
        return;
      }

      transformWidget.hidden = false;
      setTransformWidgetMode("circle");
      circleRadiusHandle.style.left = `${geometry.radiusHandlePx.x}px`;
      circleRadiusHandle.style.top = `${geometry.radiusHandlePx.y}px`;
      return;
    }

    transformWidget.hidden = true;
    setTransformWidgetMode("hidden");
  }

  function clearAreaEditOverlay(): void {
    cleanupRectangleGesture();
    cleanupCircleScaleGesture();
    cleanupAreaDragGesture();
    cleanupPointDragGesture();
    rectangleTransformTarget = null;
    areaDragTarget = null;
    pointDragTarget = null;
    transformWidget.hidden = true;
    setTransformWidgetMode("hidden");
    rotationLine.style.left = "-9999px";
    rotationLine.style.top = "-9999px";
    rotationButton.style.left = "-9999px";
    rotationButton.style.top = "-9999px";
    scaleHandles.forEach((handle) => {
      handle.style.left = "-9999px";
      handle.style.top = "-9999px";
      handle.hidden = true;
    });
    circleRadiusHandle.style.left = "-9999px";
    circleRadiusHandle.style.top = "-9999px";
    circleRadiusHandle.hidden = true;
  }

  function cleanupRectangleGesture(): void {
    if (rectangleGesture?.dragPanWasEnabled && !map.dragPan.isEnabled()) {
      map.dragPan.enable();
    }
    rectangleGesture = null;
    document.removeEventListener("mousemove", handleRectangleGestureMove);
    document.removeEventListener("mouseup", handleRectangleGestureUp);
  }

  function cleanupCircleScaleGesture(): void {
    if (circleScaleGesture?.dragPanWasEnabled && !map.dragPan.isEnabled()) {
      map.dragPan.enable();
    }
    circleScaleGesture = null;
    document.removeEventListener("mousemove", handleCircleScaleMove);
    document.removeEventListener("mouseup", handleCircleScaleUp);
  }

  function cleanupAreaDragGesture(): void {
    if (areaDragGesture?.dragPanWasEnabled && !map.dragPan.isEnabled()) {
      map.dragPan.enable();
    }
    areaDragGesture = null;
    document.removeEventListener("mousemove", handleAreaDragMove);
    document.removeEventListener("mouseup", handleAreaDragUp);
  }

  function cleanupPointDragGesture(): void {
    if (pointDragGesture?.dragPanWasEnabled && !map.dragPan.isEnabled()) {
      map.dragPan.enable();
    }
    pointDragGesture = null;
    document.removeEventListener("mousemove", handlePointDragMove);
    document.removeEventListener("mouseup", handlePointDragUp);
  }

  function emitRectangleFeature(
    feature: BusinessFeature,
    emit: (feature: BusinessFeature, mode: RectangleTransformMode, handleIndex: number | null) => void,
    mode: RectangleTransformMode,
    handleIndex: number | null,
  ): void {
    emit(fromEditFeature(feature), mode, handleIndex);
  }

  function emitAreaFeature(
    feature: BusinessFeature,
    emit: (feature: BusinessFeature) => void,
  ): void {
    emit(fromEditFeature(feature));
  }

  function handleRectangleGestureMove(event: MouseEvent): void {
    if (!rectangleGesture) return;
    const pointerPx = (() => {
      const [x, y] = pointFromClient(container, event);
      return { x, y };
    })();

    const nextFeature =
      rectangleGesture.mode === "rotate"
        ? rotateFeatureToAngle(
            rectangleGesture.originalFeature,
            rectangleGesture.centerPx,
            rectangleGesture.startAngleRad,
            pointerPx,
          )
        : scaleRectangleFromCorner(
            map,
            rectangleGesture.originalFeature,
            rectangleGesture.handleIndex ?? 0,
            pointerPx,
          );

    if (!nextFeature) return;

    rectangleGesture.latestFeature = nextFeature;
    rectangleTransformTarget = nextFeature;
    emitRectangleFeature(
      nextFeature,
      rectangleTransformHandlers.onPreview,
      rectangleGesture.mode,
      rectangleGesture.handleIndex,
    );
    updateTransformWidget();
  }

  function handleRectangleGestureUp(): void {
    if (!rectangleGesture) return;
    const committedFeature = rectangleGesture.latestFeature;
    const { mode, handleIndex } = rectangleGesture;
    cleanupRectangleGesture();
    suppressNextClick = true;
    emitRectangleFeature(committedFeature, rectangleTransformHandlers.onCommit, mode, handleIndex);
  }

  function handleCircleScaleMove(event: MouseEvent): void {
    if (!circleScaleGesture) return;
    const [x, y] = pointFromClient(container, event);
    const nextFeature = scaleCircleFromHandle(map, circleScaleGesture.originalFeature, { x, y });
    if (!nextFeature) return;

    circleScaleGesture.latestFeature = nextFeature;
    rectangleTransformTarget = nextFeature;
    emitRectangleFeature(nextFeature, rectangleTransformHandlers.onPreview, "scale", null);
    updateTransformWidget();
  }

  function handleCircleScaleUp(): void {
    if (!circleScaleGesture) return;
    const committedFeature = circleScaleGesture.latestFeature;
    cleanupCircleScaleGesture();
    suppressNextClick = true;
    emitRectangleFeature(committedFeature, rectangleTransformHandlers.onCommit, "scale", null);
  }

  function beginRectangleGesture(
    event: MouseEvent,
    mode: RectangleTransformMode,
    handleIndex: number | null,
  ): void {
    if (!rectangleTransformTarget) return;
    const geometry = getRectangleOverlayGeometry(map, rectangleTransformTarget);
    if (!geometry) return;

    event.preventDefault();
    event.stopPropagation();

    const [mouseX, mouseY] = pointFromClient(container, event);
    rectangleGesture = {
      mode,
      handleIndex,
      originalFeature: rectangleTransformTarget,
      latestFeature: rectangleTransformTarget,
      centerPx: geometry.centerPx,
      startAngleRad: Math.atan2(mouseY - geometry.centerPx.y, mouseX - geometry.centerPx.x),
      dragPanWasEnabled: map.dragPan.isEnabled(),
    };
    if (rectangleGesture.dragPanWasEnabled) {
      map.dragPan.disable();
    }

    emitRectangleFeature(rectangleTransformTarget, rectangleTransformHandlers.onStart, mode, handleIndex);
    document.addEventListener("mousemove", handleRectangleGestureMove);
    document.addEventListener("mouseup", handleRectangleGestureUp);
  }

  function beginCircleScaleGesture(event: MouseEvent): void {
    if (!rectangleTransformTarget || rectangleTransformTarget.properties.style.preset !== "circle") {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    circleScaleGesture = {
      originalFeature: rectangleTransformTarget,
      latestFeature: rectangleTransformTarget,
      dragPanWasEnabled: map.dragPan.isEnabled(),
    };
    if (circleScaleGesture.dragPanWasEnabled) {
      map.dragPan.disable();
    }

    emitRectangleFeature(rectangleTransformTarget, rectangleTransformHandlers.onStart, "scale", null);
    document.addEventListener("mousemove", handleCircleScaleMove);
    document.addEventListener("mouseup", handleCircleScaleUp);
  }

  function handleAreaDragMove(event: MouseEvent): void {
    if (!areaDragGesture) return;
    const [x, y] = pointFromClient(container, event);
    const deltaPx = {
      x: x - areaDragGesture.startPointPx.x,
      y: y - areaDragGesture.startPointPx.y,
    };
    const translated = translatePolygonByPixels(map, areaDragGesture.originalFeature, deltaPx);
    if (!translated) return;

    areaDragGesture.latestFeature = translated;
    areaDragTarget = translated;
    if (translated.properties.style.preset === "rectangle" || translated.properties.style.preset === "circle") {
      rectangleTransformTarget = translated;
      updateTransformWidget();
    }
    emitAreaFeature(translated, areaDragHandlers.onPreview);
  }

  function handleAreaDragUp(): void {
    if (!areaDragGesture) return;
    const committedFeature = areaDragGesture.latestFeature;
    cleanupAreaDragGesture();
    suppressNextClick = true;
    emitAreaFeature(committedFeature, areaDragHandlers.onCommit);
  }

  function handlePointDragMove(event: MouseEvent): void {
    if (!pointDragGesture) return;
    const [x, y] = pointFromClient(container, event);
    const movedFeature = movePointFeature(map, pointDragGesture.originalFeature, { x, y });
    if (!movedFeature) return;
    pointDragGesture.latestFeature = movedFeature;
    pointDragTarget = movedFeature;
    emitAreaFeature(movedFeature, pointDragHandlers.onPreview);
  }

  function handlePointDragUp(): void {
    if (!pointDragGesture) return;
    const committedFeature = pointDragGesture.latestFeature;
    cleanupPointDragGesture();
    suppressNextClick = true;
    emitAreaFeature(committedFeature, pointDragHandlers.onCommit);
  }

  function beginAreaDrag(event: maplibregl.MapLayerMouseEvent, feature: BusinessFeature): void {
    const originalEvent = event.originalEvent as MouseEvent | undefined;
    if (!originalEvent) return;
    originalEvent.preventDefault();

    const [x, y] = pointFromClient(container, originalEvent);
    areaDragGesture = {
      originalFeature: feature,
      latestFeature: feature,
      startPointPx: { x, y },
      dragPanWasEnabled: map.dragPan.isEnabled(),
    };
    if (areaDragGesture.dragPanWasEnabled) {
      map.dragPan.disable();
    }

    emitAreaFeature(feature, areaDragHandlers.onStart);
    document.addEventListener("mousemove", handleAreaDragMove);
    document.addEventListener("mouseup", handleAreaDragUp);
  }

  function beginPointDrag(event: maplibregl.MapLayerMouseEvent, feature: BusinessFeature): void {
    const originalEvent = event.originalEvent as MouseEvent | undefined;
    if (!originalEvent || (feature.geometry.type !== "Point" && !isAreaNumberLabelFeature(feature))) return;
    originalEvent.preventDefault();
    originalEvent.stopPropagation();

    pointDragGesture = {
      originalFeature: feature,
      latestFeature: feature,
      dragPanWasEnabled: map.dragPan.isEnabled(),
    };
    if (pointDragGesture.dragPanWasEnabled) {
      map.dragPan.disable();
    }

    emitAreaFeature(feature, pointDragHandlers.onStart);
    document.addEventListener("mousemove", handlePointDragMove);
    document.addEventListener("mouseup", handlePointDragUp);
  }

  function cancelInteractionSession(): void {
    if (rectangleGesture) {
      const original = rectangleGesture.originalFeature;
      const mode = rectangleGesture.mode;
      const handleIndex = rectangleGesture.handleIndex;
      cleanupRectangleGesture();
      rectangleTransformTarget = original;
      emitRectangleFeature(original, rectangleTransformHandlers.onCancel, mode, handleIndex);
      updateTransformWidget();
      return;
    }

    if (circleScaleGesture) {
      const original = circleScaleGesture.originalFeature;
      cleanupCircleScaleGesture();
      rectangleTransformTarget = original;
      emitRectangleFeature(original, rectangleTransformHandlers.onCancel, "scale", null);
      updateTransformWidget();
      return;
    }

    if (areaDragGesture) {
      const original = areaDragGesture.originalFeature;
      cleanupAreaDragGesture();
      areaDragTarget = original;
      if (original.properties.style.preset === "rectangle" || original.properties.style.preset === "circle") {
        rectangleTransformTarget = original;
        updateTransformWidget();
      }
      emitAreaFeature(original, areaDragHandlers.onCancel);
      return;
    }

    if (pointDragGesture) {
      const original = pointDragGesture.originalFeature;
      cleanupPointDragGesture();
      pointDragTarget = original;
      emitAreaFeature(original, pointDragHandlers.onCancel);
    }
  }

  function setupBoxSelection(): void {
    let startPoint: [number, number] | null = null;
    let dragPanWasEnabled = false;
    let dragging = false;

    const handleMove = (event: MouseEvent) => {
      if (!startPoint || !boxSelectionEnabled || !selectionEnabled) return;
      const current = pointFromClient(container, event);
      const deltaX = Math.abs(current[0] - startPoint[0]);
      const deltaY = Math.abs(current[1] - startPoint[1]);

      if (!dragging && Math.max(deltaX, deltaY) < 6) return;

      if (!dragging) {
        dragging = true;
        dragPanWasEnabled = map.dragPan.isEnabled();
        if (dragPanWasEnabled) map.dragPan.disable();
        selectionBox.hidden = false;
      }

      const left = Math.min(startPoint[0], current[0]);
      const top = Math.min(startPoint[1], current[1]);
      const width = Math.abs(current[0] - startPoint[0]);
      const height = Math.abs(current[1] - startPoint[1]);
      selectionBox.style.left = `${left}px`;
      selectionBox.style.top = `${top}px`;
      selectionBox.style.width = `${width}px`;
      selectionBox.style.height = `${height}px`;
    };

    const handleUp = (event: MouseEvent) => {
      document.removeEventListener("mousemove", handleMove);
      document.removeEventListener("mouseup", handleUp);

      if (!startPoint) return;

      const endPoint = pointFromClient(container, event);
      const wasDragging = dragging;
      const selectionStart = startPoint;

      startPoint = null;
      dragging = false;
      selectionBox.hidden = true;
      selectionBox.style.width = "0px";
      selectionBox.style.height = "0px";

      if (dragPanWasEnabled && !map.dragPan.isEnabled()) {
        map.dragPan.enable();
      }

      if (!wasDragging) return;

      suppressNextClick = true;
      const hits = map.queryRenderedFeatures([selectionStart, endPoint], {
        layers: interactiveLayerIds,
      });
      const ids = Array.from(
        new Set(
          hits
            .map((hit) => String(hit.properties?.parentId ?? hit.properties?.id ?? ""))
            .filter(Boolean),
        ),
      );

      if (ids.length > 0) {
        featureSelectHandler(ids);
      } else {
        blankClickHandler();
      }
    };

    container.addEventListener("mousedown", (event) => {
      if (!editOverlayActive || !selectionEnabled || !boxSelectionEnabled || event.button !== 0) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(".maplibregl-ctrl") ||
        target?.closest(".map-rotation-widget") ||
        target?.closest(".map-scale-handle")
      ) {
        return;
      }

      startPoint = pointFromClient(container, event);
      document.addEventListener("mousemove", handleMove);
      document.addEventListener("mouseup", handleUp);
    });
  }

  rotationButton.addEventListener("mousedown", (event) => beginRectangleGesture(event, "rotate", null));
  scaleHandles.forEach((handle, index) => {
    handle.addEventListener("mousedown", (event) => beginRectangleGesture(event, "scale", index));
  });
  circleRadiusHandle.addEventListener("mousedown", (event) => beginCircleScaleGesture(event));

  const tencentReady = (async () => {
    TMapRef = await loadQQMapSdk();
    if (destroyed) return;
    tencentMap = new TMapRef.Map(tencentPane, {
      center: toTencentLatLng(TMapRef, initialCenterGcj),
      zoom: initialZoom,
      showControl: false,
      viewMode: "2D",
      pitchable: false,
      rotatable: false,
    });
    tencentMap.setBaseMap(buildTencentBaseMap(activeBasemapId));
    if (!options.disableNativeCommittedRenderer) {
      tencentRenderer = createTencentCommittedRenderer({
        TMapRef,
        map: tencentMap,
        host: tencentPane,
        transform: toGcjPair,
        onFeatureClick: (featureId) => {
          if (!selectionEnabled || boxSelectionEnabled || editOverlayActive) return;
          suppressTencentBlankClick = true;
          featureSelectHandler([featureId]);
        },
      });
      tencentRenderer.setDisplayData(latestDisplayCollection);
      tencentRenderer.setPointData(latestPointCollection);
      tencentRenderer.setMeasurementData(latestMeasurementCollection);
      tencentRenderer.setAreaLabelData(latestAreaLabelCollection);
    }

    const emitTencentCoordinate = (event: any) => {
      if (editOverlayActive) return;
      const lngLat = getTencentEventLngLat(event);
      const wgsLngLat = lngLat ? toWgsPair(lngLat) : null;
      coordinateHandler(wgsLngLat);
      primaryPointerHandlers.onMove(wgsLngLat);
    };

    tencentMap.on?.("mousemove", emitTencentCoordinate);
    tencentMap.on?.("click", (event: any) => {
      if (editOverlayActive) return;
      const lngLat = getTencentEventLngLat(event);
      if (lngLat) {
        primaryPointerHandlers.onClick(toWgsPair(lngLat));
      }
      if (!selectionEnabled || boxSelectionEnabled) return;
      if (suppressTencentBlankClick) {
        suppressTencentBlankClick = false;
        return;
      }
      blankClickHandler();
    });
    ["drag", "zoom", "resize"].forEach((eventName) => {
      tencentMap.on?.(eventName, () => {
        if (!editOverlayActive) {
          notifyViewportChange();
        }
      });
    });
  })();

  const ready = new Promise<void>((resolve, reject) => {
    map.on("load", async () => {
      try {
        await ensurePointSprites();
        if (!options.showCommittedOverlay) {
          hideCommittedDisplayLayers(map);
        }
        await tencentReady;

        interactiveLayerIds.forEach((layerId) => {
          map.on("mouseenter", layerId, () => {
            if (!editOverlayActive || !selectionEnabled) {
              map.getCanvas().style.cursor = "";
              return;
            }
            map.getCanvas().style.cursor = boxSelectionEnabled ? "crosshair" : "pointer";
          });
          map.on("mouseleave", layerId, () => {
            updateCursor();
          });
          map.on("click", layerId, (event) => {
            if (!editOverlayActive) return;
            if (!selectionEnabled || boxSelectionEnabled) return;
            if (suppressNextClick) {
              suppressNextClick = false;
              return;
            }
            const hit = event.features?.[0];
            const id = hit?.properties?.parentId ?? hit?.properties?.id;
            if (id) featureSelectHandler([String(id)]);
          });
        });

        map.on("mousedown", DISPLAY_AREA_HIT_LAYER_ID, (event) => {
          if (!editOverlayActive) return;
          if (!selectionEnabled || boxSelectionEnabled || !areaDragTarget) return;
          if (areaDragGesture || rectangleGesture || circleScaleGesture) return;
          if (pointDragTarget && !pointDragGesture) {
            const pointHits = map.queryRenderedFeatures(event.point, {
              layers: [DISPLAY_POINT_HIT_LAYER_ID],
            });
            const pointTargetId = String(
              pointHits[0]?.properties?.parentId ?? pointHits[0]?.properties?.id ?? "",
            );
            if (pointTargetId === pointDragTarget.properties.id) {
              beginPointDrag(event, pointDragTarget);
              return;
            }
          }
          const targetId = String(
            event.features?.[0]?.properties?.parentId ??
              event.features?.[0]?.properties?.id ??
              "",
          );
          if (!targetId || targetId !== areaDragTarget.properties.id) return;
          const preset = areaDragTarget.properties.style.preset;
          if (preset !== "rectangle" && preset !== "circle") return;
          beginAreaDrag(event, areaDragTarget);
        });

        map.on("mousedown", DISPLAY_POINT_HIT_LAYER_ID, (event) => {
          if (!editOverlayActive) return;
          if (!selectionEnabled || boxSelectionEnabled || !pointDragTarget) return;
          if (areaDragGesture || rectangleGesture || circleScaleGesture || pointDragGesture) return;
          const targetId = String(
            event.features?.[0]?.properties?.parentId ??
              event.features?.[0]?.properties?.id ??
              "",
          );
          if (!targetId || targetId !== pointDragTarget.properties.id) return;
          beginPointDrag(event, pointDragTarget);
        });

        map.on("click", (event) => {
          if (!editOverlayActive) return;
          primaryPointerHandlers.onClick(editToWgsPair([event.lngLat.lng, event.lngLat.lat]));
          if (!selectionEnabled) return;
          if (suppressNextClick) {
            suppressNextClick = false;
            return;
          }
          const hits = map.queryRenderedFeatures(event.point, { layers: interactiveLayerIds });
          if (hits.length === 0) blankClickHandler();
        });

        let pendingCoords: [number, number] | null = null;
        let rafId = 0;
        map.on("mousemove", (event) => {
          if (!editOverlayActive) return;
          pendingCoords = editToWgsPair([event.lngLat.lng, event.lngLat.lat]);
          if (rafId !== 0) return;
          rafId = requestAnimationFrame(() => {
            coordinateHandler(pendingCoords);
            primaryPointerHandlers.onMove(pendingCoords);
            rafId = 0;
          });
        });
        map.on("mouseout", () => {
          if (editOverlayActive) {
            coordinateHandler(null);
            primaryPointerHandlers.onMove(null);
          }
        });
        map.on("move", () => {
          if (editOverlayActive) {
            updateTransformWidget();
            scheduleTencentSync();
          }
        });
        map.on("zoom", () => {
          if (editOverlayActive) {
            updateTransformWidget();
            scheduleTencentSync();
          }
        });
        map.on("resize", () => {
          if (editOverlayActive) {
            updateTransformWidget();
          }
          tencentMap?.resize?.();
          if (editOverlayActive) {
            scheduleTencentSync();
          } else {
            notifyViewportChange();
          }
        });

        setupBoxSelection();
        updateCursor();
        haloAnimationFrame = requestAnimationFrame(animatePointHalo);
        setEditOverlayVisibility(false);
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  });

  return {
    map,
    ready,
    setBasemap(id) {
      tencentMap?.setBaseMap?.(buildTencentBaseMap(id));
      if (editOverlayActive) {
        map.resize();
      }
    },
    setEditOverlayActive(active) {
      if (editOverlayActive === active) return;
      setEditOverlayVisibility(active);
    },
    setDisplayData(collection) {
      latestDisplayCollection = collection;
      tencentRenderer?.setDisplayData(collection);
      refreshMapLibreCollections();
    },
    setPointData(collection) {
      latestPointCollection = collection;
      tencentRenderer?.setPointData(collection);
      refreshMapLibreCollections();
    },
    setMeasurementData(collection) {
      latestMeasurementCollection = collection;
      tencentRenderer?.setMeasurementData(collection);
      refreshMapLibreCollections();
    },
    setAreaLabelData(collection) {
      latestAreaLabelCollection = collection;
      tencentRenderer?.setAreaLabelData(collection);
      refreshMapLibreCollections();
    },
    setSelectionEnabled(enabled) {
      selectionEnabled = enabled;
      tencentRenderer?.setFeatureClickEnabled(enabled && !boxSelectionEnabled && !editOverlayActive);
      if (
        editOverlayActive &&
        enabled &&
        !rectangleGesture &&
        !circleScaleGesture &&
        !areaDragGesture &&
        !pointDragGesture &&
        !map.dragPan.isEnabled()
      ) {
        map.dragPan.enable();
      }
      updateCursor();
      updateTransformWidget();
    },
    setBoxSelectionEnabled(enabled) {
      boxSelectionEnabled = enabled;
      tencentRenderer?.setFeatureClickEnabled(selectionEnabled && !enabled && !editOverlayActive);
      container.classList.toggle("is-box-selecting", enabled);
      updateCursor();
      updateTransformWidget();
    },
    setFeatureSelectHandler(handler) {
      featureSelectHandler = handler;
    },
    setBlankClickHandler(handler) {
      blankClickHandler = handler;
    },
    setCoordinateHandler(handler) {
      coordinateHandler = handler;
    },
    setPrimaryPointerHandlers(handlers) {
      primaryPointerHandlers = { ...primaryPointerHandlers, ...handlers };
    },
    setRectangleTransformHandlers(handlers) {
      rectangleTransformHandlers = { ...rectangleTransformHandlers, ...handlers };
    },
    setAreaDragHandlers(handlers) {
      areaDragHandlers = { ...areaDragHandlers, ...handlers };
    },
    setPointDragHandlers(handlers) {
      pointDragHandlers = { ...pointDragHandlers, ...handlers };
    },
    clearAreaEditOverlay() {
      clearAreaEditOverlay();
    },
    setCustomAreaTarget(feature) {
      clearAreaEditOverlay();
      if (!feature) return;
      const transformed = toEditFeature(feature);
      rectangleTransformTarget = transformed;
      areaDragTarget = transformed;
      updateTransformWidget();
    },
    setRectangleTransformTarget(feature) {
      const transformed = feature ? toEditFeature(feature) : null;
      const currentId = rectangleTransformTarget?.properties.id ?? null;
      const nextId = transformed?.properties.id ?? null;
      if (currentId !== nextId && rectangleTransformTarget) {
        rectangleTransformTarget = null;
        updateTransformWidget();
      }
      rectangleTransformTarget = transformed;
      updateTransformWidget();
    },
    setAreaDragTarget(feature) {
      areaDragTarget = feature ? toEditFeature(feature) : null;
    },
    setPointDragTarget(feature) {
      pointDragTarget = feature ? toEditFeature(feature) : null;
    },
    cancelActiveInteraction() {
      cancelInteractionSession();
    },
    toEditFeature,
    fromEditFeature,
    flyTo(lngLat, zoom = 13.4) {
      const gcj = toGcjPair(lngLat);
      const tencentCenter = TMapRef ? toTencentLatLng(TMapRef, gcj) : null;
      if (editOverlayActive) {
        map.flyTo({
          center: gcj,
          zoom,
          duration: 700,
          essential: true,
        });
        tencentMap?.flyTo?.({
          center: tencentCenter,
          zoom,
          duration: 700,
        });
      } else if (tencentCenter) {
        tencentMap?.flyTo?.({
          center: tencentCenter,
          zoom,
          duration: 700,
        });
        window.setTimeout(() => notifyViewportChange(), 720);
      }
    },
    jumpTo(lngLat, zoom) {
      const gcj = toGcjPair(lngLat);
      const nextZoom = typeof zoom === "number" ? Math.min(20, Math.max(3, zoom)) : getPrimaryZoom();
      if (tencentMap && TMapRef) {
        tencentMap.setCenter?.(toTencentLatLng(TMapRef, gcj));
        tencentMap.setZoom?.(nextZoom);
      }
      map.jumpTo({
        center: gcj,
        zoom: nextZoom,
        pitch: 0,
        bearing: 0,
      });
      notifyViewportChange();
    },
    fitToCollection(collection) {
      if (collection.features.length === 0) return;
      if (editOverlayActive || !tencentMap || !TMapRef) {
        const transformed = transformBusinessFeatureCollection(
          collection,
          editOverlayActive ? wgsToEditPair : toGcjPair,
        );
        const [minX, minY, maxX, maxY] = bbox(transformed as never);
        const bounds = [
          [minX, minY],
          [maxX, maxY],
        ] as [[number, number], [number, number]];
        map.fitBounds(bounds, {
          padding: { top: 72, right: 72, bottom: 72, left: 72 },
          duration: 700,
          maxZoom: 14,
        });
        return;
      }

      const transformed = transformBusinessFeatureCollection(collection, toGcjPair);
      const [minX, minY, maxX, maxY] = bbox(transformed as never);
      tencentMap.fitBounds?.(
        new TMapRef.LatLngBounds(
          toTencentLatLng(TMapRef, [minX, minY]),
          toTencentLatLng(TMapRef, [maxX, maxY]),
        ),
        {
          padding: 72,
          duration: 700,
          maxZoom: 14,
        },
      );
      window.setTimeout(() => notifyViewportChange(), 720);
    },
    ensureDragPanEnabled() {
      if (
        editOverlayActive &&
        !rectangleGesture &&
        !circleScaleGesture &&
        !areaDragGesture &&
        !pointDragGesture &&
        !map.dragPan.isEnabled()
      ) {
        map.dragPan.enable();
      }
    },
    getCenter() {
      return editOverlayActive
        ? editToWgsPair(getOverlayCenterGcj())
        : toWgsPair(getTencentCenterGcj());
    },
    resize() {
      if (editOverlayActive) {
        map.resize();
      }
      tencentMap?.resize?.();
      if (editOverlayActive) {
        scheduleTencentSync();
        updateTransformWidget();
      } else {
        notifyViewportChange();
      }
    },
    destroy() {
      destroyed = true;
      cleanupRectangleGesture();
      cleanupCircleScaleGesture();
      cleanupAreaDragGesture();
      cleanupPointDragGesture();
      if (haloAnimationFrame !== 0) cancelAnimationFrame(haloAnimationFrame);
      if (syncRaf !== 0) cancelAnimationFrame(syncRaf);
      tencentRenderer?.destroy();
      tencentRenderer = null;
      tencentMap?.destroy?.();
      tencentMap = null;
      overlayPane.remove();
      tencentPane.remove();
      selectionBox.remove();
      transformWidget.remove();
      map.remove();
    },
    zoomIn() {
      if (editOverlayActive) {
        map.zoomIn();
      } else {
        tencentMap?.setZoom?.(getPrimaryZoom() + 1);
        notifyViewportChange();
      }
    },
    zoomOut() {
      if (editOverlayActive) {
        map.zoomOut();
      } else {
        tencentMap?.setZoom?.(getPrimaryZoom() - 1);
        notifyViewportChange();
      }
    },
    setZoom(zoom) {
      const nextZoom = Math.min(20, Math.max(3, zoom));
      if (editOverlayActive) {
        map.easeTo({
          zoom: nextZoom,
          duration: 120,
          essential: true,
        });
        return;
      }
      tencentMap?.setZoom?.(nextZoom);
      notifyViewportChange();
    },
    getZoom() {
      return getPrimaryZoom();
    },
    project(lngLat) {
      return projectViewportPoint(lngLat);
    },
    isInView(lngLat) {
      const point = projectViewportPoint(lngLat);
      return (
        point.x >= 0 &&
        point.y >= 0 &&
        point.x <= container.clientWidth &&
        point.y <= container.clientHeight
      );
    },
    onViewportChange(handler) {
      viewportChangeHandlers.add(handler);
      return () => {
        viewportChangeHandlers.delete(handler);
      };
    },
    getBounds() {
      const bounds =
        !editOverlayActive && tencentMap?.getBounds
          ? tencentMap.getBounds()
          : map.getBounds();
      const west =
        typeof bounds?.getWest === "function" ? bounds.getWest() : bounds?.getSouthWest?.()?.getLng?.();
      const south =
        typeof bounds?.getSouth === "function" ? bounds.getSouth() : bounds?.getSouthWest?.()?.getLat?.();
      const east =
        typeof bounds?.getEast === "function" ? bounds.getEast() : bounds?.getNorthEast?.()?.getLng?.();
      const north =
        typeof bounds?.getNorth === "function" ? bounds.getNorth() : bounds?.getNorthEast?.()?.getLat?.();
      if ([west, south, east, north].some((value) => typeof value !== "number")) {
        return null;
      }
      const transform = editOverlayActive ? editToWgsPair : toWgsPair;
      const [westWgs, southWgs] = transform([west, south]);
      const [eastWgs, northWgs] = transform([east, north]);
      return [westWgs, southWgs, eastWgs, northWgs];
    },
    getBasemapCanvas() {
      return captureCompositeCanvas(tencentPane);
    },
  };
}
