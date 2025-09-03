# Live Music Coach (Mic Analyzer)

A browser-based music coach that listens via your microphone and:
1) Outputs the note or chord being played,
2) Suggests the musical context (keys, modes),
3) Recommends chords, scales, and notes to play next.

## Tech
- Next.js (App Router) + TypeScript
- Tailwind CSS
- Meyda (chroma features), tonal.js (theory utilities)
- Framer Motion, lucide-react

## Quick Start

```bash
# 1) Install dependencies
npm install

# 2) Run the dev server
npm run dev
# Then open http://localhost:3000 and allow microphone access
```

## Troubleshooting
- If the mic doesn't activate, ensure your browser has permission for `http://localhost:3000`.
- Chrome/Edge are recommended. Safari may require additional permissions.
- For unstable pitch detection on very noisy inputs, try lowering your input gain or adjusting the "Pitch Sensitivity" slider.
