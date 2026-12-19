# JeTeTeach AI

An AI teacher that turns your course files into an **interactive whiteboard lesson** — one step at a time, at the level you choose (beginner / intermediate / advanced), with checkpoints, QCM and exercises.

**Free-only architecture:** no Cloud Functions, no Firestore, no Storage. Firebase is used **only for Google sign-in and free Hosting on the Spark plan**. All AI calls happen directly in the browser with your own free API key, and all course state stays in memory (nothing is stored in the cloud).

```
Files (PDF / DOCX / TXT / MD) ── parsed in the browser ──> text chunks in memory
                                                              │
Every action sends: current course state + chunks + free key ─┤
                                                              ▼
                                          Free model API (Gemini / OpenRouter)
                                          strict JSON rules + lexical RAG
                                                              │
                                                              ▼
                                          React draws notes on the whiteboard
```

Small/free models stay reliable because the model fills a constrained JSON template: schema validation, a repair retry, hard teaching rules, and RAG over your own text.

## 1. Firebase setup (Spark / free plan)

1. Use the Firebase project **JeTeTeach** (`jeteteach`) in <https://console.firebase.google.com>. **Do not upgrade to Blaze.**
2. Enable **Authentication → Sign-in method → Google** only.
3. Add `jeteteach.web.app`, `jeteteach.firebaseapp.com` and `localhost` to **Authentication → Settings → Authorized domains**.
4. Use **Hosting** (Spark plan is enough). No Firestore database, no Storage, no Functions.

`webapp/.env` already contains your Firebase web config.

## 2. Install & run

```powershell
cd E:\Projects\Teacher
npm install
npm --prefix webapp install

npm run dev        # http://localhost:5173
npm run build      # production build into webapp/dist
npm run deploy     # firebase deploy --only hosting  (Spark plan)
```

## 3. Free models — one key, no payment

Open **Settings → Free setup** and paste **one** key. The same key runs the teacher; file retrieval is lexical and needs no embedding calls.

| Preset | Chat (default) | Free quota |
|---|---|---|
| **Google AI Studio ⭐** | `gemini-3.5-flash-lite` | ~15 req/min, 500 req/day |
| **OpenRouter (open models)** | `openrouter/free` | 20 req/min, 50 req/day |

- Google key: <https://aistudio.google.com/apikey>. Restrict the key by **HTTP referrer** to `jeteteach.web.app/*` and `localhost/*`.
- OpenRouter key: <https://openrouter.ai/keys>. Open-source alternatives: `google/gemma-4-26b-a4b-it:free`, `nvidia/nemotron-3.5-lightning:free`.

> Hugging Face retired its free inference credit in 2026, so it is no longer offered as a free default. It remains under Advanced if you later add credits.

Keys stay in your browser by default; "Remember on this device" is optional. Free tiers may use prompts to improve their products — don't upload confidential material.

## 4. Using the app

1. Sign in with Google.
2. **New course** → title → attach files (or paste text) → **Read my files**.
3. Choose a level. The agent reads every part of your files carefully, in order (one note per section), writes a short course brief from those notes, then designs the plan (5–12 steps) and draws the first step onto the board. Each step is taught from the sections it covers.
4. The lesson is drawn card by card, like a teacher at a whiteboard: the lesson plays by itself: the teacher draws each card, the camera pans to it, and it moves to the next point after a checkpoint. Use **Pause** / **Play lesson** to control it, **Draw next card** to go one card at a time, or ask a question at any moment. Questions about later chapters get a brief answer plus "we'll cover that later".
5. Drag cards, add sticky notes, pan and zoom.
6. **Generate QCM** for a quiz. **Exercises** mimic uploaded TD text or use best-effort online context.
7. Refresh or close the tab and the course is gone — by design, nothing is stored.

## Repository layout

```
webapp/
  src/firebase.ts       Firebase Auth only (Spark plan)
  src/auth.tsx          Google sign-in, readable errors, popup fallback
  src/api.ts            browser-side AI calls + in-memory helpers
  src/lib/
    providers.ts        direct Gemini / OpenRouter / HF / Ollama calls (CORS)
    rag.ts              in-browser PDF/DOCX/TXT parsing, chunking, lexical RAG
    prompts.ts          teaching rules and JSON contracts
    agent.ts            validated structured output → whiteboard nodes
    search.ts           best-effort online context (Wikipedia API)
  src/App.tsx           in-memory course list
  src/components/       whiteboard, chat, course view, dialogs
firebase.json           hosting + auth emulator only
```

## Notes & limitations

- **Spark plan only** — the app cannot use any paid Firebase service. No server-side code exists.
- **No persistence** — courses, chat and file text exist only in the current browser tab.
- **Direct API keys from the browser** — restrict your Gemini key by HTTP referrer. OpenRouter free models are capped at ~50 requests/day; Google has a much larger free quota.
- **Lexical RAG** (keyword overlap) instead of embeddings: no embedding calls, so free quotas last longer.
- **OCR not included** — scanned/image-only PDFs have no text layer.
- **Large PDFs** are parsed in the browser via `pdfjs-dist`; the worker is loaded lazily only when needed.
