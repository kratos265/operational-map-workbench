/// <reference types="vite/client" />

declare module "milsymbol";

interface ImportMetaEnv {
  readonly VITE_QQ_MAP_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
