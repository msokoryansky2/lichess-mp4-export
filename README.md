# Lichess MP4 Export (Chess Shorts)

A 100% browser-side, zero-backend web app for turning Lichess games or PGNs into share-ready **H.264 MP4** animated shorts (`9:16`, `1:1`, or `16:9`) with smooth piece animations, synthesized chess sounds, optional eval bar/graph, live clocks, move badges, and per-player result badges.

**Live App (GitHub Pages):** https://msokoryansky2.github.io/lichess-mp4-export/

### Shareable pre-loaded links
- Load a specific Lichess game: `https://msokoryansky2.github.io/lichess-mp4-export/?game=<lichessGameId>`
- Browse a Lichess user's recent games: `https://msokoryansky2.github.io/lichess-mp4-export/?user=<lichessUsername>`

### Offline standalone HTML
`docs/index.html` is a single self-contained HTML file (~600 KB) with all JS, CSS, and SVG chess pieces inlined — you can also download it and open it locally in Chrome, Firefox, Edge, or Safari with zero installation.

### Development & rebuilding `docs/index.html`

```bash
npm install
npm run dev    # local dev server
npm test       # unit tests
npm run build  # rebuilds single-file docs/index.html for GitHub Pages
```
