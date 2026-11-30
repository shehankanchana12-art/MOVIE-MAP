/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** TMDB v3 key baked into the build by the deployment environment. */
  readonly VITE_TMDB_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Minimal Node surface used by vite.config.ts when reading preview hosts. */
declare const process: {
  env: Record<string, string | undefined>;
};
