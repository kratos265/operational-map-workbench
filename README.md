# Operational Map Workbench

Operational Map Workbench is a browser-based map annotation tool for planning, review, and presentation workflows. It supports editable point, line, polygon, rectangle, circle, arrow, text, and numbered annotations on top of switchable base maps.

This public version ships with synthetic demo GeoJSON only. No real operational markings, addresses, agency names, or production boundary data are included.

## Features

- Layered workbench with base layers, task layers, visibility controls, and active edit layers
- Interactive drawing tools powered by MapLibre GL JS and MapLibre-Geoman
- Feature detail panel with category, style, metrics, attachments, and notes
- Local persistence for workspaces and annotations
- Thematic map overlay, legend editing, PNG export, and PDF export
- Synthetic boundary and route demo data for measurement and editing examples

## Tech Stack

- Vite
- React
- TypeScript
- Tailwind CSS
- Zustand
- MapLibre GL JS
- MapLibre-Geoman
- Turf.js

## Data Policy

The repository is designed for public demonstration:

- `public/layers/*.geojson` contains fictional coordinates.
- `.env.local`, build output, dependencies, local cache files, and private exports are excluded.
- Users should keep real workspaces, local storage exports, attachments, and production map keys out of version control.

## Getting Started

```bash
npm install
npm run dev
```

Create a local environment file if you want to enable the optional Tencent map SDK:

```bash
cp .env.example .env.local
```

Then set `VITE_QQ_MAP_KEY` in `.env.local`.

## Build

```bash
npm run build
```

## License

MIT
