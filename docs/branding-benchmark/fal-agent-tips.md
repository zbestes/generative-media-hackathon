# fal agent: prompting tips for the Branding Studio (2026-11-28)

Answer to [fal-agent-prompt.md](fal-agent-prompt.md). Covers GPT Image 2.6 Sunburst Edit, Nano Banana Pro Edit,
Nano Banana 2.1 Edit and Seedream 5 Pro Edit. No generations were run. The agent could not load GPT Image 2.6's
settings (rate-limited), so those points are unconfirmed. Text-capacity numbers are estimates; the benchmark decides.

## Key rules

- **Input images:** "Image N" for GPT Image and Nano Banana; "Figure N" for Seedream (keeps only the last 10). Most important image first; say what each image is *for*. Roles get mixed up beyond about 3–4 similar images.
- **Logo fidelity:** tight crop on plain white (transparent PNGs get flattened to black or gray). Don't describe the logo in words; one short anchor at most. A pixel-exact logo on flat items is only possible by compositing it in code.
- **Text:** one `Role: "string"` per line, plus "render exactly as written … and no other text". Do **not** list Turkish example letters (they can end up printed on the design). İ/ı are the most common failures; ₺ is unreliable everywhere. Realistic at the mid tier: about 6 lines (GPT Image is best; Nano Banana Pro close at 2K). An 8-dish menu is borderline (1–2 errors).
- **Tiers:** the lowest tier is a likely cause of misspellings (contact lines are about 12–20 px at 1K). Text-heavy items (card, menu, sign) → GPT `medium`+ / Nano Banana `2K` (2.1: thinking level `high`). Logo-only items can stay at the lowest tier.
- **Structure:** (1) image type and presentation/camera, (2) role of each input image, (3) layout and placement, (4) style and colors, (5) exact text block, (6) one short constraint line. Color names next to hex values. No generic filler. No long "avoid" lists; they make those things appear.
- **Concept → mockup:** describe only the object, material, scene and how the print sits on the surface. Don't repeat style, colors, placement or text (repeating them makes the model redesign). Don't pass the logo again as Image 2, unless it is explicitly "a higher-resolution copy of the logo already in Image 1; do not add a second one". Quote the brand name once as a spelling check.
- **Pipeline:** approve the logo once → background removal → vectorize → reuse everywhere. For flat items, generate the design without text (or with reserved zones), then composite the logo and typeset the Turkish text in code; pass that as Image 1 to the mockup.
  - Background removal: `bria/rmbg-3`, `fal-ai/birefnet/v2`, `pixelcut/background-removal`, `fal-ai/bria/background/remove`
  - Vectorize: `recraft/vectorize/pro`, `fal-ai/recraft/vectorize`
  - Faithful upscale: `topaz/upscale/image/precision`, `topaz/upscale/image/transparent`, `fal-ai/recraft/upscale/crisp`, `fal-ai/seedvr/upscale/image` (no "creative" upscalers on text)
  - Seedream supports a transparent PNG output when given exactly one image that has an alpha channel.

## Item-specific phrasing

- **Cup:** "the print wraps around the cylindrical cup and foreshortens toward the edges; the logo faces the camera at three-quarter height"; straight-on or slightly elevated camera; short text only. Best: Nano Banana Pro.
- **Fabric:** embroidered → "raised satin-stitch embroidery, visible thread texture, slight puckering"; printed → "screen-printed, ink follows the fabric weave and folds"; name the garment and how it hangs or folds.
- **Neon:** "neon tube lettering, single continuous tubes, soft glow halo, mounted on a brick wall at dusk"; brand name only.
- **Lightbox:** "backlit acrylic lightbox, evenly lit face, logo printed on the face".
- **Patterns:** generate one seamless tile, repeat it in code, pass the tiled sheet as Image 1 to the mockup.
- **Business card:** "two cards side by side … left shows the front, right shows the back, same size, both facing the camera, flat lay"; say which texts go on which side; 2K / medium.

## Templates

### Concept

```
Flat, front-facing brand presentation of {item_name} for {restaurant_type}. {presentation_layout} on a plain {background_tone} background, no perspective.

[If logo supplied] Image 1 is the restaurant's logo. Place it unchanged (same shapes, lettering, proportions and colors) {logo_placement}.

Layout: {item_spec}. {zone_descriptions}
Style: {style_short} ({2–3 concrete design traits}).
Colors: {color_name_1} ({hex_1}) as main color, {color_name_2} ({hex_2}) as accent.
Finish: {finish}, shown as flat color, not as a photo effect.

Render these texts exactly as written and no other text:
{texts}   ← one per line, Role: "string"; at most about 6 lines, otherwise reserved zones + own typesetting
```

### Mockup

```
Photorealistic commercial product photo of {item_spec_physical} ({size}, {material}), {placement_scene}, {background}, {lighting}, camera {camera_angle}.

Image 1 is the approved artwork for this item. Apply it exactly as designed (same layout, colors, logo and text) {surface_behavior}.

[If brand text present] The printed brand name must read exactly "{brand_name}". Add no other text or graphics.
```

Without a concept: "Image 1 is the restaurant's logo; print it unchanged {logo_placement} …".

## Rewrites of our two prompts

**A. Business card, concept (GPT Image 2.6 Sunburst Edit, medium+)**

```
Flat, front-facing brand presentation of a horizontal business card for a restaurant serving Turkish home cooking. Show the front and back side by side on a plain light-gray background, same size, no perspective, no shadows beyond a faint drop shadow.

Image 1 is the restaurant's logo. Place it unchanged (same shapes, lettering, proportions and colors) on the card front.

Front: deep burgundy (#7A1F1F) background, the logo from Image 1 centred, the brand name below it.
Back: warm cream (#F2E6D0) background, contact details left-aligned in two groups with generous margins, a thin burgundy rule between groups.

Style: traditional and warm; classic serif typography; a gold foil-look accent on the brand name, shown as flat gold color, not as a photographed effect.

Render these texts exactly as written, in this order, and no other text:
Front: "Gülşen'in Mutfağı"
Back: "Ayşe Yılmaz" / "Kurucu Şef" / "+90 532 418 27 63" / "Moda Cad. No:14, Kadıköy / İstanbul" / "@gulseninmutfagi" / "gulseninmutfagi.com"
```

**B. Cup, mockup from concept (Nano Banana Pro Edit, 2K, concept as the only image)**

```
Photorealistic commercial product photo of a 12 oz takeaway cup made of natural brown kraft paper, standing on a wooden café counter, softly blurred café background, soft window light from the left, subtle contact shadow, camera at cup height, three-quarter view.

Image 1 is the approved artwork for this cup. Print it on the cup exactly as designed: same layout, colors, logo and text, wrapping naturally around the curved surface, with ink sitting on the kraft paper texture.

The printed brand name must read exactly "Gülşen'in Mutfağı". Add no other text or graphics.
```
