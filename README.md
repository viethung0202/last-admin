# Hula Admin

Merchant admin for Hula stores (Shopify-admin style). Vite + React 19 + TypeScript, plain CSS, Puck 0.24 for the page builder.

## Run

```bash
npm install
npm run dev        # http://localhost:5199 (VITE_API_URL in .env, default http://localhost:3000)
npm run build
```

URLs look like `/store/<store-slug>#/<tab>`, so production hosting needs an SPA fallback for `/store/*`.

## Features

- Sign in: email + password (forgot password → email link `#/reset/:token`), or "Continue with Google" (shown when the API has Google configured; returns via `#/google/:code`)
- Home dashboard (sales chart, 7/30/90 days, things to do), orders (fulfil, refund), draft orders, discounts
- Products with options/variants/images/SEO, collections, product **metafields** (Settings → Custom data)
- Customers with **B2B** terms (company, tax code, wholesale %); wholesale minimum order in Settings
- Online Store: page builder (drag sections, palette/font, mobile/tablet/desktop preview, draft/publish/history), "Generate your home page with AI",
  nested blocks ("Multicolumn" holding Cards / Rich text / Announcement banners, via Puck slots), per-section AI ("Rewrite with AI" on a selected Hero/Banner/Rich text/Image with text, "Create a section with AI", quick Shorter / More formal / Friendlier / To English chips on any block with text),
  font sizes (whole page, per block, per text field, or right-click selected text on the canvas),
  a "Page score" tab (rule checks with "Fix it for me", "AI feedback", "Open SEO settings"), the AI home page shown block by block while it is written, and Theme settings
  (logo, announcement bar, menu collections, header/footer colours, accent colour, footer contact + social links)
- Image upload: "Upload" buttons next to product images, the theme logo and every image URL field in the page editor (Cloudinary, signed by the backend)
- Apps: install third-party apps from the platform catalog; their blocks join the page editor (sandboxed iframes on the storefront)
- Settings: store, domains, staff, payments (COD/VNPAY), shipping (flat/GHN)
- Platform admin (stores, merchants, templates, apps, VNPAY credentials) for emails in `PLATFORM_ADMIN_EMAILS`

## Languages

The admin UI is English or Vietnamese (Settings → Preferences, or the sign-in screen; saved per browser).
`src/lib/i18n.ts` exports `t('English text', vars)`; translations live in `src/lib/vi/*.ts` keyed by the English text,
so a missing entry shows English. Same word with another meaning: `t('Active|discount')`.
The page editor's own UI uses Puck's `dictionary` prop (`src/lib/vi/puck.ts`).
Backend errors arrive in English; `apiRequest` translates them once (`src/lib/vi/errors.ts`: exact messages, plus
`ERROR_PATTERNS` for messages with a value inside). A new backend message: add it there.

## Browser checks (local stack + Chrome, playwright-core)

- `PAGE=<page id> npm run help`: walks the 13 tour steps; `--shots` retakes `public/help/*.jpg`.
- `npm run test:review`: the Page score sample-text rule in Node (no browser, no server): sample text in either language is flagged.
- `npm run test:e2e`: on a throwaway page, drags a Heading into an empty Row column, undo/redo, publish (public API +
  storefront show it), undo then restore the published version from History, right-click font size menu and the size box,
  "Open SEO settings", page text size, "AI feedback" (needs the AI service; `AI=0` skips it); then on a 2nd throwaway page
  the plain-user fields (link picker and bad-link warning, «Choose…» sample photo, date-time picker, emoji grid), Vietnamese
  starter text of a dropped FAQ, English block names and AI suggestions, and «Use as new page» from a finished AI job (skipped
  if the store has none; the home draft must stay unchanged). 27 checks. Needs the storefront
  dev server too. Run it against a backend on the local DB (env ADMIN, API, STOREFRONT, EMAIL, PASSWORD, STORE_SLUG). Against Supabase only
after a pg_dump backup and with `SLOW=2` (fixed waits doubled; the DB is in Japan); it deletes the pages it made. `SHOT=x.png`
saves a screenshot where it failed.

`src/builder/sections.tsx` and `sections.css` are identical copies in the storefront repo: change both.
