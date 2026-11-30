/**
 * Build-time configuration.
 *
 * `VITE_TMDB_API_KEY` is supplied by the deployment environment (a GitHub
 * Actions secret for Pages builds, or a local `.env` file during development)
 * so the app can index the live TMDB catalogue without asking every visitor
 * for a key. Visitors can still override it from Settings; their own key is
 * stored in their browser only.
 */
const rawKey = import.meta.env.VITE_TMDB_API_KEY;

export const BUILT_IN_TMDB_KEY = typeof rawKey === 'string' ? rawKey.trim() : '';
