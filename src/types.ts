import type {
  Feature,
  FeatureCollection,
  Geometry,
  LineString,
  Point,
  Polygon,
} from "geojson";

export type FeatureCategory =
  | "target"
  | "own_unit"
  | "support_unit"
  | "dock"
  | "risk_high"
  | "risk_medium"
  | "risk_low"
  | "flow_arrow"
  | "text_note"
  | "number_label"
  | "measure_distance"
  | "measure_area";

export type SymbolType = "basic" | "milsymbol";

export type MapToolKey =
  | "select"
  | "box_select"
  | "point"
  | "number_label"
  | "line"
  | "polygon"
  | "circle"
  | "rectangle"
  | "arrow_straight_single"
  | "arrow_straight_double"
  | "arrow_curve_single"
  | "arrow_curve_double"
  | "text_note"
  | "measure_distance"
  | "measure_area";

export type GeometryPreset =
  | "point"
  | "line"
  | "polygon"
  | "circle"
  | "rectangle"
  | "arrow_line"
  | "text_note"
  | "measure_line"
  | "measure_area";

export type ArrowKind =
  | "none"
  | "straight_single"
  | "straight_double"
  | "curve_single"
  | "curve_double";

export interface FeatureStyleConfig {
  preset: GeometryPreset;
  color?: string;
  size?: number;
  pulse?: boolean;
  sidc?: string;
  strokeColor?: string;
  textColor?: string;
  textSize?: number;
  textHaloColor?: string;
  textHaloWidth?: number;
  lineWidth?: number;
  fillOpacity?: number;
  lineDash?: number[];
  arrowKind?: ArrowKind;
  labelPlacement?: "right" | "bottom";
  showCenterIcon?: boolean;
}

export interface MapFeatureProperties {
  id: string;
  title: string;
  desc: string;
  category: FeatureCategory;
  symbolType: SymbolType;
  style: FeatureStyleConfig;
  metrics?: {
    distanceM?: number;
    areaM2?: number;
    radiusM?: number;
  };
  attachmentIds?: string[];
  detailCardOffset?: {
    x: number;
    y: number;
  };
  numberLabelPosition?: [number, number];
  scope: "base" | "task";
  taskId?: string | null;
  boundarySegments?: BoundarySegmentConfig[];
  createdAt: string;
  updatedAt: string;
}

export type BoundarySegmentKind = "land" | "coastline";

export interface BoundarySegmentConfig {
  id: string;
  label: string;
  kind: BoundarySegmentKind;
  coordinates: [number, number][];
}

export type BusinessFeature = Feature<Geometry, MapFeatureProperties>;
export type BusinessFeatureCollection = FeatureCollection<Geometry, MapFeatureProperties>;
export type BusinessPointFeature = Feature<Point, MapFeatureProperties>;
export type BusinessLineFeature = Feature<LineString, MapFeatureProperties>;
export type BusinessPolygonFeature = Feature<Polygon, MapFeatureProperties>;

export interface DisplayLayerProperties extends MapFeatureProperties {
  parentId?: string;
  renderKind: "line" | "area";
  renderColor: string;
  renderFillColor: string;
  renderOpacity: number;
  renderLineWidth: number;
  renderLineDashStyle: "solid" | "dashed";
  isSelected: boolean;
}

export type DisplayLayerFeature = Feature<LineString | Polygon, DisplayLayerProperties>;
export type DisplayLayerCollection = FeatureCollection<
  LineString | Polygon,
  DisplayLayerProperties
>;

export interface DisplayPointProperties {
  id: string;
  parentId?: string;
  category: FeatureCategory;
  kind: "primary" | "area_center" | "arrow_head" | "arrow_label" | "text_note" | "number_label";
  iconId: string;
  iconScale: number;
  haloColor: string;
  title: string;
  labelText: string;
  showLabel: boolean;
  selected: boolean;
  pulse: boolean;
  renderPriority: number;
  rotation?: number;
  textColor?: string;
  textSize?: number;
  textHaloColor?: string;
  textHaloWidth?: number;
  labelAnchor?: "center" | "left" | "right" | "top" | "bottom";
  labelOffsetX?: number;
  labelOffsetY?: number;
}

export type DisplayPointFeature = Feature<Point, DisplayPointProperties>;
export type DisplayPointCollection = FeatureCollection<Point, DisplayPointProperties>;

export interface MeasurementLabelProperties {
  id: string;
  labelText: string;
  accentColor: string;
}

export type MeasurementLabelFeature = Feature<Point, MeasurementLabelProperties>;
export type MeasurementLabelCollection = FeatureCollection<Point, MeasurementLabelProperties>;

export interface AreaLabelProperties {
  id: string;
  labelText: string;
  accentColor: string;
  placement: "center" | "below" | "right";
}

export type AreaLabelFeature = Feature<Point, AreaLabelProperties>;
export type AreaLabelCollection = FeatureCollection<Point, AreaLabelProperties>;

export interface DrawingSessionState {
  active: boolean;
  tool: MapToolKey | null;
  finishHint: string | null;
}

export type RectangleTransformMode = "rotate" | "scale";

export interface UndoSnapshot {
  featureCollection: BusinessFeatureCollection;
  tasks: TaskLayer[];
  visibleLayerIds: string[];
  activeEditLayerId: string;
  selectedFeatureIds: string[];
  primarySelectedFeatureId: string | null;
}

export interface RectangleTransformSessionState {
  active: boolean;
  featureId: string | null;
  originalFeature: BusinessFeature | null;
  mode: RectangleTransformMode | null;
  handleIndex: number | null;
}

export interface AreaDragSessionState {
  active: boolean;
  featureId: string | null;
  originalFeature: BusinessFeature | null;
}

export type TransactionSource =
  | "idle"
  | "rectangle-transform"
  | "area-drag"
  | "geoman-edit"
  | "applying-undo";

export interface OverlayLayerConfig {
  id: string;
  name: string;
  type: "display";
  sourceType: "geojson";
  source: string;
  visible: boolean;
  opacity: number;
  zIndex: number;
  metadata: Record<string, string>;
}

export interface TaskLayer {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export type WorkbenchMode = "standard" | "thematic";

export interface ThematicTitleLayout {
  x: number;
  y: number;
  width: number;
  align: "left" | "center" | "right";
}

export interface ThematicTitleTypography {
  titleSize: number;
  subtitleSize: number;
  titleWeight: number;
  subtitleWeight: number;
}

export interface ThematicLegendLayout {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ThematicSettings {
  title: string;
  subtitle: string;
  titleColor: string;
  subtitleColor: string;
  titleHaloColor: string;
  subtitleHaloColor: string;
  showNorthArrow: boolean;
  showFrame: boolean;
  showLegend: boolean;
  legendCollapsed: boolean;
  exportScale: number;
  legendTextColor: string;
  legendTextHaloColor: string;
  legendTextSize: number;
  legendItemGap: number;
  legendMaxWidth: number;
  legendAutoSize: boolean;
  titleLayout: ThematicTitleLayout;
  titleTypography: ThematicTitleTypography;
  legendLayout: ThematicLegendLayout;
}

export interface LegacyTaskDiagnostic {
  name: string;
  taskId: string;
  featureCount: number;
  pointCount: number;
  lineCount: number;
  areaCount: number;
  matchesTarget: boolean;
  available: boolean;
  source: "auto" | "manual";
}

export interface LegendItemConfig {
  id: string;
  type: "icon" | "number" | "line" | "area";
  label: string;
  featureId?: string;
  layerId?: string;
  category?: FeatureCategory;
  sampleText?: string;
  strokeColor?: string;
  fillColor?: string;
  fillOpacity?: number;
  lineWidth?: number;
  lineDash?: number[];
  textColor?: string;
  textSize?: number;
  textHaloColor?: string;
  textHaloEnabled?: boolean;
}

export interface BoundaryEditorSettings {
  locked: boolean;
  snapEnabled: boolean;
  snapDistance: number;
  activeSegmentId?: string | null;
}

export interface PersistedWorkspace {
  featureCollection: BusinessFeatureCollection;
  tasks: TaskLayer[];
  activeTaskId: string | null;
  visibleLayerIds?: string[];
  activeEditLayerId?: string | null;
  thematicSettings?: ThematicSettings;
  legendItems?: LegendItemConfig[];
  boundaryEditorSettings?: BoundaryEditorSettings;
}

export interface BasemapConfig {
  id: string;
  name: string;
  type: "street" | "satellite" | "hybrid";
  visible: boolean;
  fallbackId?: string;
  metadata: Record<string, string>;
}

export type SearchPlacementCategory =
  | "target"
  | "own_unit"
  | "support_unit"
  | "dock"
  | "number_label"
  | "text_note";

export interface SearchResultItem {
  id: string;
  title: string;
  subtitle: string;
  label: string;
  lngLat: [number, number];
  kind: "coordinate" | "geocode" | "poi" | "reverse_geocode" | "district";
  source: "manual" | "qq-geocoder" | "qq-search" | "qq-reverse" | "qq-district";
  address?: string;
  reliability?: number;
  level?: number | string;
  adcode?: string;
  bounds?: [number, number, number, number] | null;
  needsConfirm?: boolean;
}

export interface DistrictOption {
  id: string;
  name: string;
  fullname: string;
  level: 1 | 2 | 3;
  lngLat: [number, number];
  address?: string;
  bounds?: [number, number, number, number] | null;
}

export interface AttachmentRecord {
  id: string;
  featureId: string;
  name: string;
  mimeType: string;
  size: number;
  blob: Blob;
  createdAt: string;
}

export interface PersistedUiState {
  activeBasemapId: string;
  activeCategory: FeatureCategory;
  activeFlowColor: string;
  activeTool: MapToolKey;
  workbenchMode?: WorkbenchMode;
  filters: Record<FeatureCategory, boolean>;
  overlays: Record<string, boolean>;
  showDetailCards: boolean;
  showBaseLayer: boolean;
  isRightPanelCollapsed: boolean;
  activeLineWidth?: number;
  isLeftRailExpanded?: boolean;
  boundaryEditorSettings?: BoundaryEditorSettings;
}

export interface AppState extends PersistedUiState {
  appTitle: string;
  featureCollection: BusinessFeatureCollection;
  tasks: TaskLayer[];
  activeTaskId: string | null;
  visibleLayerIds?: string[];
  activeEditLayerId?: string | null;
  thematicSettings: ThematicSettings;
  legendItems: LegendItemConfig[];
  boundaryEditorSettings: BoundaryEditorSettings;
  selectedFeatureIds: string[];
  primarySelectedFeatureId: string | null;
  undoStack: UndoSnapshot[];
  drawingSession: DrawingSessionState;
  rectangleTransformSession: RectangleTransformSessionState;
  areaDragSession: AreaDragSessionState;
  transactionSource: TransactionSource;
  isImmersiveMode: boolean;
  statusMessage: string;
}

export interface DetailCardItem {
  id: string;
  featureId: string;
  lngLat: [number, number];
  title: string;
  desc: string;
  attachmentCount: number;
  previewType: "image" | "video" | "none";
  previewUrl: string | null;
  accentColor: string;
  offset: {
    x: number;
    y: number;
  };
}
