# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

feast-lens is a hackathon app (e2vc, built on fal.ai). Restaurant owners sign up directly, connect their restaurant's **feast** account with a `feast-api-key`, generate menu/campaign images and videos with fal.ai models, and publish images back to the restaurant's feast menu. It is a single npm package that ships as one Docker container on one port (API + SPA + media). `README.md` (Turkish) has the user-facing setup and API table.

## Commands

```bash
npm run dev          # Express API on :3000 (tsx watch) + Vite on :5173 (proxies /api and /media to :3000)
npm run typecheck    # two projects: tsconfig.json (client+shared) and tsconfig.server.json (server+shared)
npm test             # node:test via tsx, all src/**/*.test.ts
node --import tsx --test src/server/services/prompts.test.ts                         # one file
node --import tsx --test --test-name-pattern "presigned" src/server/services/feast/http.test.ts  # one test
npm run build        # vite → dist/client, esbuild → dist/server/index.js
npm start            # run the production build
npm run db:generate  # after editing src/server/db/schema.ts; commit drizzle/ (including drizzle/meta)
docker compose up --build -d   # needs APP_SECRET in .env
deploy/gcp/deploy.sh           # production: lens.feast.tr (GCP feast-temp-services-0), see deploy/gcp/README.md
```

- Production env lives in Secret Manager `feast-lens-env`, not in `.env`. Cloud Armor runs in front of the app; a new multipart upload route must be added to the WAF upload exemption (`deploy/gcp/README.md`).

- There is no linter; `typecheck` + `test` are the checks.
- Migrations in `drizzle/` are applied automatically at server start (`runMigrations()` in `src/server/index.ts`).

## ⚠️ Live mode costs real money

- **What turns live mode on:**
  - The server calls `process.loadEnvFile('.env')` at startup.
  - There is no server-wide fal key (`FAL_KEY` is ignored). `FAL_API_MODE=live` makes every generation use the **project owner's own fal key**, saved on the Account page (`users.fal_api_key_enc`), so a dev DB with a saved real key spends that user's money. `FAL_API_MODE=mock` (default) needs no key; mock jobs finish in about 3 s and write SVG placeholders.
  - `FEAST_API_MODE=live` writes to a real restaurant's menu.
- **Starting a test server in mock mode:**
  - `loadEnvFile` never overrides a variable that is already defined.
  - Bash: `FAL_API_MODE=mock npm start`. PowerShell: `$env:FAL_API_MODE = "mock"`.
- **Before triggering any generation**, check that `GET /api/health` returns `"falMode":"mock"`.
- **`npm test` is hermetic:** test files set `DATA_DIR` to a temp dir and `FAL_API_MODE` before importing `env.ts` (`services/fal/user-key.test.ts` runs in live mode without network calls).

## Architecture

### Layout and shared code
- `src/client` is the React 19 SPA, `src/server` is the Express 5 API, and `src/shared` is imported by both.
- `src/shared/schemas.ts` holds the zod schemas used by client forms and server route validation alike. It also holds the generation request union (`normal` / `advanced`), with references and `modelKey`. Menu images accept only `normal` requests without a note (`productGenerationRequestSchema`): theme, optional `modelKey` / `aspectRatio`, up to 3 `venueImages` (restaurant photos: when present they set the scene, as if shot at a table in that restaurant without pasting the photo, and the theme only tints light and color through its `mood`; without them the theme builds the scene) and an optional `logo` (placed only on a plate rim, glass or napkin that is already in the scene, otherwise left out). They reach the prompt as references with a `menuRole`. Advanced mode and the note remain for campaigns.
- `src/shared/types.ts` holds the API DTOs.

### Server request path
- **Routes** (`routes/*.routes.ts`) are thin:
  - parse the body with a shared schema;
  - check ownership via `getOwnedProject(projectId, userId)`;
  - call services.
- **Database:** Drizzle on better-sqlite3. It is synchronous, so use `.get()`, `.all()`, `.run()`; `db.transaction(() => …)` is sync too.
- **Errors:**
  - Services throw `HttpError(status, 'CODE')`, and `middleware/error.ts` returns `{ error: { code, message, details } }`.
  - The client turns `code` into text through i18n `errors.<CODE>` (`lib/useErrorText.ts`), so every new code needs TR and EN text.
- **Config:** `config/env.ts` validates the environment with zod at import time and exports `falMode` (`FAL_API_MODE`) and `feastMode`.

### Generation pipeline
`services/generation.service.ts` and `config/models.ts` work together.

**Enqueue.** `enqueue*` resolves the model (`resolveModel`), builds the final prompt (`services/prompts.ts`), resolves panel references, and inserts a `generations` row with status `queued`.

**Worker.** A `setInterval` tick moves `queued` → submit to the fal queue → `running` → poll → download the output to `DATA_DIR/media/generated/<projectId>/` → `completed`.
- State lives in the DB, so a restart resumes work.
- Transient provider errors are retried up to 8 times; permanent 4xx errors fail at once.
- On completion the newest output becomes the product's or campaign's selected image.
- Optional second stage for videos: `VIDEO_AUDIO_MODEL` adds audio.

**Model catalog.** `MODEL_CATALOG` in `config/models.ts` is the only list of selectable models. Each entry has:
- `endpointId`
- `kinds`: product_image, campaign_image, campaign_video, social_image, social_video, brand_concept, brand_mockup
- `capabilities`: these decide which advanced-mode fields the UI shows, and which inputs are required (image, video or audio)
- `buildInput`: maps the app's `ModelInputContext` onto that model's input schema
- `fallbackWithoutImage` (optional): used in normal mode when an image-only model gets no image

Defaults per kind live in `DEFAULT_KEYS` (`config/models.ts`) and can be overridden with `FAL_MODEL_*` env vars; branding picks a model per item (`src/shared/branding-models.ts`); `FAL_VISION_MODEL` is the vision model for text suggestions, campaign planning and critique, and trend analysis. The source of truth for current models is https://fal.ai/docs/documentation/model-apis/models; check each schema at `https://fal.ai/models/<endpointId>/api`.

**Mock vs live.** `services/fal/provider.ts` (`MediaProvider`) hides the difference. `extractMediaUrl` finds the output URL.

**Per-user fal keys.** `services/fal/user-key.ts` returns the provider for a user (`providerForUser`) or a project's owner (`providerForProject`, used by the worker). In live mode a user without a key gets `409 FAL_KEY_REQUIRED` at enqueue time; queued jobs whose owner removed the key fail on the next tick. Keys are saved via `PUT/DELETE /api/account/fal-key`; clients see only `UserDTO.falApiKeyHint`.
Every fal call takes the provider explicitly: the campaign concept planner and social creative plan use the requesting user's (`providerForUser`), and the campaign critic uses the one the worker holds. The scheduled trend refresh has no user, so in live mode it skips AI labelling; the curated signals arrive labelled, so hook ranking keeps working.

**Prompts.**
- Normal mode = fixed base text + dish/campaign + theme text (`src/shared/themes.ts`) + references + note.
- Advanced mode = the user's prompt, with `{{vars}}` filled in and `@1`/`@2` reference tokens resolved. The order of `references` must be preserved, because tokens are positional.
- The only real system prompt is in `services/product-text.service.ts` (vision model, JSON reply).

### feast integration
Code is in `services/feast/`. Docs: https://feast.tr/developers/feast-api.md (OpenAPI at `https://mutfak.feast.tr/api/v1/openapi.json`).

**Client implementations.** The app uses only the `FeastClient` interface; `HttpFeastClient` (live) and `MockFeastClient` implement it. feast `error.code` values map to app codes in `ERROR_MAP`, and upstream message text is never forwarded to users.

**Key access levels.**
- `read`, `content_creator` and `read_write` are stored on the project at create/sync time.
- Gate actions with `canPublishFeastMedia` / `canWriteFeastMenu` from `src/shared/feast.ts`.
- Campaigns created with a `content_creator` key come back with `pending_approval`.

**Images.**
- Converted to WebP, at most 2 MB, long edge 1200 px (`lib/image.ts`, sharp).
- Upload flow: `POST /uploads` → `PUT` to the presigned URL with exactly the returned headers and **no API key** → attach the `image_key`, either with `PUT /menus/{m}/items/{i}/picture` or inside `POST /campaigns`.

**Campaigns** can be created only, never edited or deleted. They need start/end dates and `restaurant_ids`, title ≤80 and description ≤300 characters.

**Limits and ids.**
- 30 writes per minute, and one image costs 2 writes. The client publishes in sequence and waits on `FEAST_RATE_LIMITED` (`client/lib/usePublishQueue.ts`).
- Item ids are unique only within a menu, so products store `feast_menu_id` too.

### Storage and security
- Data lives in `DATA_DIR`: `feast-lens.db` plus `media/{assets,generated}/<projectId>/`, served under `/media/...`.
- Grids use `/thumbs/<media path>`: a 640 px WebP made on first request and cached in `DATA_DIR/thumbs` (`lib/thumbnail.ts`). On the client, `thumbUrl()` in `lib/library.ts` picks it. Full-size originals in small tiles made Chrome re-decode them on every hover repaint, which caused visible lag. Keep originals for lightboxes and large previews only.
- Upload types are checked from file contents (`lib/image-type.ts`), not from the declared MIME type.
- The `feast-api-key` is AES-GCM encrypted in the DB and never sent to the client.
- Auth is an httpOnly JWT cookie with one user type. A new sign-up lands on `/app/projects/new` to connect feast.
- `middleware/rate-limit.ts` holds per-IP limits on auth. Set `TRUST_PROXY` when running behind a proxy.

### Client
- **Data:** TanStack Query (`lib/queries.ts`). The project detail query polls every 2.5 s while any generation is pending. Mutations invalidate `queryKeys.project(id)`.
- **Project page** (`pages/ProjectPage.tsx`) has three parts:
  - a Canva-style content panel (`components/library/`): drag and drop through `LibraryContext` / `useDropZone`, plus click-to-add to the "active editor";
  - products and campaigns tabs;
  - a bottom banner with selection and unpublished-changes actions.
- **Generation form state** (`components/generation/state.ts`) keeps normal and advanced mode separately. Adding or removing references renumbers the `@N` tokens.
- **Content hub** (`components/hub/`): every `/app/projects/:id/*` page renders inside `pages/ProjectShell.tsx`, which provides `LibraryProvider` and `ContentHub`.
  - Three states: a right-edge tab (it avoids the wizards' sticky bottom bars), a floating widget, and full screen with search, type filters, day groups and a lightbox. Only dock/widget is remembered (`localStorage` `fl_hub_mode`).
  - It lists everything: menu photos, uploads and all generations, including social and branding ones from their own queries (`useHubData`). Tiles drag onto editors like the content panel's.
  - `useWindowFileDrop` uploads files dropped anywhere on a project page. Local drop zones win: they call `preventDefault`/`stopPropagation`, and the window handler skips such drops, so a file is never uploaded twice.
- **Beginner wizard:** `pages/ProjectWizardPage.tsx` plus `components/wizard/`, route `/app/projects/:id/wizard`. Its state is kept in `sessionStorage`. The style step also uploads optional restaurant photos and a logo (`RestaurantImagesSection`, reusing `branding/UploadGroup`), sent as `venueImages` / `logo` like the studio.
- **Social media wizard:** `pages/SocialWizardPage.tsx` plus `components/social/`, route `/app/projects/:id/social`.
  - The user never writes a prompt. `buildSocialPrompt` (`services/prompts.ts`) combines their choices (`socialBriefSchema`) with English templates and quotes the Turkish headline verbatim.
  - Generations have no product or campaign and are listed by `GET /projects/:id/social`.
  - Video formats queue a cover image (headline + logo) and a text-free reference-to-video clip in parallel; the video never contains text or the logo. Only when the video model needs an image does the result step chain the video from the cover (`sourceGenerationId`).
- **Social media images** (`social_image`) default to Nano Banana 2.1 Edit at 2K (`HIGH_DETAIL_KINDS` in `config/models.ts`; other kinds stay at 1K). Their prompts follow fal's pattern: references first ("Image 1 is the exact dish… keep plating unchanged"), then a concrete photo direction (scene, light, angle, lens, surface) instead of abstract wording.
- **Dynamic prompts** (`services/creative-plan.service.ts`): before a social media generation, the route asks `FAL_VISION_MODEL` (Gemini via `openrouter/router/vision`) to look at the dish/venue photos, menu dish names and the owner's Turkish notes. It returns a short English plan: the dish, a dish-appropriate action, a hook/build/payoff video scenario for this dish (a trending hook from `services/trends` still owns the first second), the venue, props, and the notes as visual direction. The plan fills slots in the fixed templates.
  - The plan never blocks a generation. Mock mode, errors and timeouts (25 s) fall back to the template.
  - Plans are cached for 10 min by brief and reference ids, so the parallel cover and video requests share one call.
  - Plan text is sanitised: no quotes and no hex codes, because image models print those as text. For the same reason, social image prompts never contain the restaurant name, and brand colors are given as words (`lib/color-name.ts`).
- **Animated social videos** (look ≠ real footage) follow fal's advice: there is no separate animation model; the look is set in a still first.
  - The wizard queues the cover and a text-free, logo-free style keyframe (`output: 'keyframe'`, Nano Banana 2.1 Edit).
  - When the keyframe is done, the result step starts the video with `styleFrameId`. The keyframe is sent as Image 1 to H3 Max reference-to-video and every shot keeps its look.
  - With default options the prompts are byte-identical to before (checked against 2,000 combinations).
- **Social video end card:** the pipeline puts the feast restaurant name at the end of every finished video, but the feast name is not always the brand name the owner uses.
  - The social wizard therefore lets the owner choose: restaurant name (default), own text, uploaded logo, or nothing (`applySocialEndCard` in `services/video-edit.service.ts`).
  - A logo end card is rendered by `lib/logo-card.ts`; `lib/video-finish.ts` burns `endCardLogo` instead of text.
  - Campaign videos keep the restaurant name.
- **Video editing** (social media videos only; `services/video-edit.service.ts`, `lib/video-edit.ts`, `components/social/VideoEditor.tsx`): the owner picks a range and either cuts it (ffmpeg, free, instant) or recreates it.
  - Recreating extracts the frames just before and after the range and sends them to MiniMax H3 Max reference-to-video as `image_url` / `end_image_url`. Only those seconds are generated; the worker splices the part back in and keeps the original soundtrack.
  - Every edit is a new generation with a `segment` column (migration 0008) pointing at its parent, so nothing is lost.
  - Edits always work on the raw, text-free video. The worker therefore keeps `<id>.mp4` next to `<id>-final.mp4` instead of deleting it, and burns the Turkish hook and end card in again afterwards.
  - Needs ffmpeg and ffprobe on the server: the Docker image has them; locally run `brew install ffmpeg`. Without them the endpoints answer `VIDEO_EDIT_UNAVAILABLE`.
- **Video prompts** follow fal's advice for restaurant video: real dish/venue references instead of animating one still, verb-driven action with real people, one action per shot (two shots joined by a cut from 8 s), no on-screen text (`VIDEO_REALISM`, `VIDEO_NO_TEXT`, `videoShots` in `services/prompts.ts`).
- **Branding wizard:** `pages/BrandingWizardPage.tsx` plus `components/branding/`, route `/app/projects/:id/branding`.
  - Same pattern as the social wizard: `brandingBriefSchema` → `buildBrandingPrompt`, listed by `GET /projects/:id/branding`.
  - Item-specific questions live in `BRANDING_ITEM_QUESTIONS` (`src/shared/branding.ts`). Option ids are unique across all questions; each one needs a phrase in `BRANDING_CHOICE_PROMPT` and TR/EN labels under `branding.choices` (a test checks this).
  - Item-specific printed texts live in `BRANDING_TEXT_FIELDS` (business card contact block, menu title and up to 8 menu lines); other items get the free `texts` field. Contact fields are pre-filled from the feast profile.
  - Prompt layout follows the fal agent's advice in `docs/branding-benchmark/fal-agent-tips.md`: presentation → role of each image → layout → style/colors (hex with a color name) → texts as `Role: "text"` lines → one short constraint. Never list sample Turkish letters; models print them.
  - An existing logo is kept unchanged unless the user ticks "redesign" for a logo item. Logo references (feast or uploaded) are normalized by `services/brand-logo.ts`: flattened onto a contrasting plain background, cropped tight, PNG.
  - "Both" runs in two stages: a concept first, then the mockup applies it (`sourceGenerationId`). That mockup gets **only** the concept image and a prompt about the object, scene and surface; repeating style, colors or the logo makes models redesign it.
  - Model per item: `BRANDING_DEFAULT_MODEL` / `BRANDING_MODEL_SCORES` in `src/shared/branding-models.ts` hold the owner's benchmark (1–5). The wizard's "Gelişmiş" picker (`BrandingModelPicker`) shows those scores as stars and sends `brief.modelKey`. The server passes the model as `enqueue({ modelKey })`, not `request.modelKey`, so an image-less request still falls back to the model's text-to-image endpoint. Image tags follow each model's docs (`<image-N>` Krea, `@ImageN` Kling, `Figure N` Seedream); `CatalogModel.maxImages` trims references (Grok 3), keeping logos first.
  - References can come from uploads, the feast logo, menu photos (`product`) or earlier generations (`generation`), picked in `LibraryPicker` ("Marka tasarımlarım" lists finished brand designs first).
  - `brandingDetail(item)` sends logo, business card, menu and sign at the mid tier (`request.detail: 'high'` → GPT Image `medium`, Nano Banana `2K`); everything else stays at the lowest tier.

## Conventions

- **i18n:** `src/client/i18n/tr.ts` is the source dictionary. `en.ts` is typed as `Dictionary`, so a missing key fails typecheck, and `t()` keys are typed.
- **Language:** code comments are in Turkish; identifiers are in English.
- **Design tokens** (`src/client/styles.css`):
  - every `rounded-*` except `rounded-full` is 2 px;
  - the only accent is feast red (`brand`);
  - `lime` means only "ready/done";
  - dishes are always round (`components/Plate.tsx`);
  - do not add new accent colors.
- **React effects:** write effects with a block body. In current Chrome `window.scrollTo` returns a Promise, and `useEffect(() => window.scrollTo(...))` crashes React.
- **Commit messages:** `<type>: <one sentence>` (`feat`, `fix`, `chore`, `docs`, `test`), with no `Co-Authored-By` trailer. Work happens on the `dev` branch.
