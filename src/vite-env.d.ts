/// <reference types="vite/client" />

/** Minimal Node surface used by vite.config.ts when reading preview hosts. */
declare const process: {
  env: Record<string, string | undefined>;
};
