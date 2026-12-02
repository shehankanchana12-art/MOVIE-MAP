# CineVerse Atlas — MOVIE-MAP

An interactive, dark-mode vector map of films and TV series. Titles are plotted
as continents of genre clusters; pan, zoom, hover and click to explore
similarity arcs, universes and studios.

Live at <https://shehankanchana12-art.github.io/MOVIE-MAP/>.

## Live TMDB catalogue

The map indexes the TMDB catalogue in the browser: most-voted titles, current
popularity, plus every genre and every year since 1940 (thousands of films and
series with poster artwork). The finished catalogue is cached on the device for
a day, and any other title is one live TMDB search away.

The site ships no API key: a key baked into the bundle is readable by anyone
who opens the page, so none is injected at build time. Visitors paste their own
TMDB v3 key in Settings, where it is stored in their browser only. Without a
key the app runs its curated demo catalogue.

For local development against live TMDB, paste a key in Settings as well; the
app reads no build-time key at all, in development or in the deployed build.

## Development

```
npm install
npm run dev      # http://localhost:3000
npm run build    # typecheck + production build
npm run preview
```

Pushes to `main` build and deploy to GitHub Pages via
`.github/workflows/deploy-pages.yml`.

Metadata from TMDB and (optionally) OMDb. This product uses the TMDB API but is
not endorsed or certified by TMDB.
