# trace.

**JSON, without the noise.**
 A fast, private developer toolkit for inspecting JSON. Format, validate, explore, generate TypeScript types and diff documents, all in your browser. Nothing is ever uploaded.

![Welcome guide](docs/screenshots/01-welcome.png)

## Features

| Tool | What it does |
| --- | --- |
| **Format / Validate / Minify** | Paste JSON to get syntax-highlighted, pretty-printed output. Invalid JSON shows the parser error with line and column when the browser reports one. One click minifies or re-formats. |
| **Explorer (Tree view)** | Browse the output as a collapsible tree with type badges. Copy the JSONPath (`$.stats.users`, `$.items[0].name`) or the value of any node. |
| **Generate Types** | Turns JSON into TypeScript interfaces. Handles nested objects, arrays, `null`, mixed arrays and non-identifier keys. Arrays of objects merge into one interface, with keys missing from some items marked optional. You choose the root interface name. |
| **Diff JSON** | Compares two documents and lists every added, removed and modified value by path. Includes swap, clear and a built-in example. |
| **Welcome guide** | A short first-run popup explaining the three tools. |

Everything is **100% client-side**. No network requests are made with your data.

### Screenshots

| Format & Explorer | Generate Types |
| --- | --- |
| ![Explorer](docs/screenshots/03-explorer.png) | ![Types](docs/screenshots/04-types.png) |

| Diff JSON | Mobile |
| --- | --- |
| ![Diff](docs/screenshots/05-diff.png) | <img src="docs/screenshots/06-mobile.png" alt="Mobile layout" width="260"> |

The plain Format view (raw output) is in [`docs/screenshots/02-format.png`](docs/screenshots/02-format.png).

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl/⌘ + Shift + C` | Copy the current output (Format and Types modes) |
| `Ctrl/⌘ + Enter` | Switch back to formatted (non-minified) output |

## Setup

Requirements: a current Node.js LTS (20.19+ or 22.12+) and npm.

```bash
npm install
npm run dev        # start the dev server (http://localhost:5173)
```

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server with hot reload |
| `npm run build` | Type-check with `tsc -b`, then create a production build in `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Run ESLint |

## Project structure

```
src/
  App.tsx        UI, JSON formatting, type generation, Explorer tree
  jsonDiff.ts    Structural JSON diff
  App.css        Component styles
  index.css      Base styles
  main.tsx       Entry point
public/
  fonts/         Oskari G2 Medium, Swiss 721 Extended BT
  favicon.svg
docs/screenshots/
```

## Fonts

Trace uses **Swiss 721 Extended BT** (body) and **Oskari G2 Medium** (headings), included in `public/fonts/`. They are third-party typefaces with their own licenses and are not covered by this project's MIT license.

## Tech stack

React 19, TypeScript, Vite, Prism.js (syntax highlighting).

## Notes

- Line and column in error messages come from the browser's own `JSON.parse` message. Some messages (for example a stray `,` where a value is expected in Chromium) do not include a position, so only the message is shown.

## License

The source code is released under the [MIT License](LICENSE). The font files in `public/fonts/` are not covered by this license and remain subject to their own licenses.
