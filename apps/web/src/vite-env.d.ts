/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_ASR_WS_URL?: string;
  readonly VITE_NLU_URL?: string;
  readonly VITE_KITCHEN_WS_URL?: string;
  /** mock (default) | http */
  readonly VITE_DATA_SOURCE?: 'mock' | 'http';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
