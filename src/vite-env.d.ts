/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly MODE: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Minimal Node surface used by vite.config.ts when reading preview hosts. */
declare const process: {
  env: Record<string, string | undefined>;
};
