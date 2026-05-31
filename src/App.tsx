import { useEffect } from "react";
import { LeftRail } from "./components/workbench/LeftRail";
import { RightPanel } from "./components/workbench/RightPanel";
import { TopBar } from "./components/workbench/TopBar";
import { MapLegend } from "./components/workbench/MapLegend";
import { MapViewportControls } from "./components/workbench/MapViewportControls";
import { DetailCardsOverlay } from "./components/workbench/DetailCardsOverlay";
import { ThematicMapOverlay } from "./components/workbench/ThematicMapOverlay";
import { formatNumber } from "./utils/format";
import {
  loadWorkbenchSnapshot,
  migrateLegacyDataIfNeeded,
} from "./workbench/persistence";
import { useWorkbenchController } from "./workbench/useWorkbenchController";
import { useWorkbenchStore } from "./workbench/store";

export default function App() {
  const controller = useWorkbenchController();
  const initialized = useWorkbenchStore((state) => state.initialized);
  const hoverCoordinates = useWorkbenchStore((state) => state.hoverCoordinates);
  const statusMessage = useWorkbenchStore((state) => state.statusMessage);
  const workbenchMode = useWorkbenchStore((state) => state.workbenchMode);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      await migrateLegacyDataIfNeeded();
      if (cancelled) return;
      useWorkbenchStore.getState().setHydrated(loadWorkbenchSnapshot());
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (!initialized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,#12222d_0%,#091116_60%)] text-slate-200">
        <div className="rounded-[28px] border border-white/10 bg-slate-950/72 px-6 py-5 shadow-2xl backdrop-blur-xl">
          正在装载作战地图工作台…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,#12222d_0%,#091116_42%,#05080b_100%)] text-slate-50">
      <TopBar
        basemaps={controller.basemaps}
        onSearch={controller.search}
        onSearchSelect={controller.selectSearchResult}
        onCreateTask={controller.createTask}
        onRenameTask={controller.renameTask}
        onDeleteTask={controller.deleteTask}
        onSetLayerVisibility={controller.setLayerVisibility}
        onSetActiveEditLayer={controller.setActiveEditLayer}
        onExportBackup={controller.exportWorkspaceBackup}
        onExportGeoJson={controller.exportFeatureCollectionGeoJson}
        onImportWorkspaceFile={controller.importWorkspaceFile}
        onDeleteSelected={controller.deleteSelected}
        onClearVisible={controller.clearAllVisible}
        onUndo={controller.undoLastOperation}
        onSetCategoryFilter={controller.setCategoryFilter}
        onSetAllCategoryFilters={controller.setAllCategoryFilters}
      />

      <main className="flex h-[calc(100vh-86px)] min-h-[720px] min-w-0 flex-col xl:flex-row">
        <LeftRail onActivateTool={controller.activateTool} />

        <section
          ref={controller.mapViewportRef}
          className="map-viewport relative min-h-[52vh] min-w-0 flex-1 xl:min-h-0"
          data-workbench-mode={workbenchMode}
        >
          <div ref={controller.mapContainerRef} className="h-full w-full" />
          <div className="map-status" data-capture-hidden="true">
            {statusMessage}
          </div>
          <div className="coord-hud" data-capture-hidden="true">
            {hoverCoordinates
              ? `${formatNumber(hoverCoordinates[0], 6)}, ${formatNumber(hoverCoordinates[1], 6)}`
              : "移动鼠标查看坐标"}
          </div>
          <MapLegend />
          <ThematicMapOverlay />
          <MapViewportControls
            map={controller.mapView}
            isFullscreen={controller.isMapFullscreen}
            isCapturing={controller.isCapturingScreenshot}
            onToggleFullscreen={controller.toggleMapFullscreen}
            onCapture={controller.captureMapScreenshot}
          />
          {workbenchMode === "standard" ? (
            <DetailCardsOverlay
              map={controller.mapView}
              candidates={controller.detailCardCandidates}
              onOffsetChange={controller.updateDetailCardOffset}
              onSelectFeature={(id) => controller.focusFeature(id, false)}
            />
          ) : null}
        </section>

        <RightPanel
          onSaveFeature={controller.saveFeature}
          onUploadAttachments={controller.uploadAttachments}
          onDeleteAttachment={controller.removeAttachment}
          onFocusFeature={async (id) => controller.focusFeature(id)}
          onDeleteSelected={controller.deleteSelected}
          onCapturePng={controller.captureMapScreenshot}
          onCapturePdf={controller.captureMapPdf}
        />
      </main>
    </div>
  );
}
