export const appTitle = "Operational Map Workbench";
export const baseLayerId = "base";

export const storageKeys = {
  featureCollection: "ewm_v9_feature_collection",
  uiState: "ewm_v9_ui_state",
  workspace: "ewm_v9_workspace",
  fixedOverlayResetV1: "ewm_v9_fixed_overlay_reset_v1",
  migratedFromPrevious: "omw_migrated_from_previous",
  migratedFromV6: "ewm_v9_migrated_from_v7",
  migrationNotice: "ewm_v9_migration_notice",
  jurisdictionBoundarySeededV1: "ewm_v9_jurisdiction_boundary_seeded_v1",
  jurisdictionBoundaryDataV2: "ewm_v9_jurisdiction_boundary_data_v2",
  jurisdictionBoundaryDataV3: "ewm_v9_jurisdiction_boundary_data_v3",
  demoTaskRebuiltV3: "ewm_v9_demo_task_rebuilt_v3",
  demoTaskRebuiltV6: "ewm_v9_demo_task_rebuilt_v6",
  demoTaskRebuiltV7: "ewm_v9_demo_task_rebuilt_v7",
  demoTaskRebuiltV8: "ewm_v9_demo_task_rebuilt_v8",
  demoTaskRebuiltV9: "ewm_v9_demo_task_rebuilt_v9",
  demoTaskRebuiltV10: "ewm_v9_demo_task_rebuilt_v10",
  demoTaskRebuiltV11: "ewm_v9_demo_task_rebuilt_v11",
} as const;

export const previousVersionStorageKeys = {
  featureCollection: "omw_previous_feature_collection",
  uiState: "omw_previous_ui_state",
  workspace: "omw_previous_workspace",
} as const;

export const legacyStorageKeys = {
  featureCollection: "ewm_v7_feature_collection",
  uiState: "ewm_v7_ui_state",
  workspace: "ewm_v7_workspace",
} as const;

export const attachmentDb = {
  name: "ewm_v9_attachments",
  version: 1,
  store: "attachments",
} as const;

export const previousVersionAttachmentDb = {
  name: "omw_previous_attachments",
  version: 1,
  store: "attachments",
} as const;

export const legacyAttachmentDb = {
  name: "ewm_v7_attachments",
  version: 1,
  store: "attachments",
} as const;

export const maxAttachmentSize = 100 * 1024 * 1024;
