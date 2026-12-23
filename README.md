# 1C AI Assistant Site

Static site for the 1C AI Assistant project. Plain HTML/CSS/JS — no build step.

## Files

- `index.html` — markup
- `src/` — everything the page needs:
  - `style.css` — all styles
  - `app.js` — behavior (i18n, feature rendering, chat)
  - `markdown.js` — safe Markdown rendering of chat messages
  - `icons.js` — inline SVG icons
  - `favicon.svg` — tab icon
  - `fonts/` — Geist and Geist Mono (SIL Open Font License, `fonts/OFL.txt`)
  - `worker.js` — chat bot: a Cloudflare Worker that runs the model on Workers AI (no API keys).
    It is deployed separately, not served as part of the page.
- `DEPLOY.md` — how to deploy the bot and connect the site to it
- `wrangler.toml`, `package.json` — bot deployment settings (wrangler and npm expect them in the root)

## Local development

```bash
python3 -m http.server 8000
# or: npm run dev
```

Then open http://localhost:8000

The chat widget needs a working `CHAT_ENDPOINT` (see `DEPLOY.md`) to get real
replies; without it you'll see the generic error message, which is expected.

## Deploy

Push to `main` — GitHub Actions/Pages serves the static files directly.
The chat bot is deployed separately with `npx wrangler deploy` (see `DEPLOY.md`).

## License

MIT
