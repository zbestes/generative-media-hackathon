# Branding Studio: prompting tips request for the fal agent

Paste everything below the line into the fal agent, in the same chat where the benchmark is running.

---

While the benchmark runs, I need prompting guidance for the models in it. Don't run any generations for this; just answer from what you know about each model.

**How our app uses these models**
- It's the "Brand Identity Studio" in a restaurant marketing app. A restaurant owner never writes a prompt. They pick an item (logo, cup, napkin, takeaway box or bag, food packaging, menu, business card, uniform, sign, sticker) plus a style, brand colors and a few options. Our server then builds an English prompt from fixed templates.
- Brand names and printed texts are **Turkish** and must be spelled exactly, including ç, ğ, ı, İ, ö, ş, ü.
- Each item has two stages:
  - **Concept:** flat, front-facing artwork on a neutral background.
  - **Mockup:** a photorealistic product shot that applies the concept, or the restaurant's existing logo, to the real object.
- When the owner wants both, we generate the concept first and pass it to the mockup call as Image 1.
- Today we use `openai/gpt-image-2.6/sunburst/edit` for concepts and `fal-ai/nano-banana-pro/edit` for mockups, both at their lowest tier (`quality: low` / `resolution: 1K`).

## What I need

For each model in the benchmark, be concrete and point out where the models differ:

1. **Multiple input images.**
   - How should the prompt refer to them: "Image 1", "the first image", @-tokens?
   - Does input order matter?
   - Is there a practical limit before the model starts mixing them up?
2. **Exact logo reproduction.**
   - How do I get a given logo onto a product unchanged: no redrawn letters, no changed proportions, no altered colors?
   - Does it help to describe the logo in words, to crop it tight, or to put it on a white or transparent background?
3. **Text rendering.**
   - How should literal text be quoted?
   - Roughly how many words or lines can each model render reliably in one image? Our hardest cases are a business card (name, title, phone, address, Instagram, website) and a menu with 8 dishes and prices.
   - How well does each model handle Turkish diacritics, especially dotless ı and dotted İ, and the ₺ sign?
4. **Quality tiers.** How much does `low` vs `medium` vs `high`, or 1K vs 2K, change text accuracy and logo fidelity? Is our lowest tier a likely cause of misspellings?
5. **Prompt length and structure.**
   - Our prompts are 12–15 sentences mixing design and photo instructions (examples below). Is that hurting?
   - What order and structure works best per model: subject first, text last, sections?
   - Do negative instructions ("no crop marks", "add no other text") help or backfire?
6. **Concept → mockup handoff.**
   - When the concept image is Image 1, should the mockup prompt repeat the style, colors and logo placement, or only describe the scene and the object?
   - Should we also pass the original logo as Image 2, or does that confuse the model?
7. **Pipeline options.**
   - Would it be better to generate the logo once, remove its background or vectorize it, and then place it on every mockup?
   - Which fal endpoints exist for background removal, vectorization (SVG), and upscaling for print?
8. **Item-specific advice:**
   - curved surfaces (cups);
   - fabric (aprons, embroidered vs printed);
   - lit signage (neon, lightbox);
   - repeat patterns (napkins, wrap paper);
   - showing front and back of a business card in one image.
9. **Critique and rewrite.** Critique the two prompts below. Then rewrite each one the way you'd send it to the model that you expect to win that task.

## Two prompts we send today

**A. Business card, concept stage.** Model: gpt-image-2.6-sunburst-edit, low quality, input = [existing logo].

> A professional brand identity design concept for a business card, presented flat and front-facing on a clean neutral background like a page from a design agency's brand presentation: the full artwork is clearly visible, with crisp edges, a balanced layout and accurate colors. It is for a restaurant serving Turkish home cooking. The brand identity is traditional and authentic: warm heritage colors, classic typography and motifs inspired by local craft and culture. Image 1 is the restaurant's existing logo: reproduce it exactly as it is, with the same symbol, lettering, proportions and colors, and do not redraw, restyle or reinterpret it. Specification: a horizontal layout; foil-stamped details. Brand colors: #7A1F1F, #F2E6D0. Color direction: the brand colors as the main palette. Logo placement: the logo sits in the centre. Graphics: no pattern, clean plain surfaces. The brand name is "Gülşen'in Mutfağı"; spell it exactly like this, keeping every Turkish letter such as ç, ğ, ı, İ, ö, ş and ü. Apart from these, add no other words, placeholder text, lorem ipsum, prices or invented contact details. The result looks professional, realistic and ready for commercial use, consistent with the brand identity. It is a presentation visual for review, not a print-ready production file: no crop marks, bleed lines, dielines, color bars, rulers or measurements

(Known gap: this card has no name, phone or address. We'll add those fields, so please write your rewrite with this contact block included: "Ayşe Yılmaz", "Kurucu Şef", "+90 532 418 27 63", "Moda Cad. No:14, Kadıköy / İstanbul", "@gulseninmutfagi", "gulseninmutfagi.com".)

**B. Cup, mockup stage from an approved concept.** Model: nano-banana-pro-edit, 1K, input = [concept image, existing logo].

> A photorealistic product mockup of a branded takeaway cup, photographed like a commercial product shot for a brand launch: realistic materials, the print following the surface's shape and texture, soft natural light and subtle shadows. The cup stands on a café counter, with a softly blurred café behind it. It is for a restaurant serving Turkish home cooking. Image 1 is the approved design artwork for this item: apply exactly this design to the product, keeping its layout, colors, logo and text unchanged. The brand identity is modern and minimalist: clean geometric forms, generous white space, a restrained palette and simple sans-serif typography. Image 2 is the restaurant's existing logo: reproduce it exactly as it is, with the same symbol, lettering, proportions and colors, and do not redraw, restyle or reinterpret it. Specification: a medium 12 oz cup; made of natural brown kraft paper. Brand colors: #7A1F1F. Color direction: the brand colors as the main palette. Logo placement: the logo sits in the centre. Graphics: no pattern, clean plain surfaces. The brand name is "Gülşen'in Mutfağı"; spell it exactly like this, keeping every Turkish letter such as ç, ğ, ı, İ, ö, ş and ü. Apart from these, add no other words, placeholder text, lorem ipsum, prices or invented contact details. The result looks professional, realistic and ready for commercial use, consistent with the brand identity. It is a presentation photo, not a production file, with no dielines, rulers or annotations

## Answer format

- One short section per question (1–9), with a sub-point per model wherever the models behave differently.
- Then a one-page **prompt template per stage** (concept, mockup) that you'd recommend we build our templates on, with placeholders like `{brand_name}`, `{item_spec}`, `{texts}`.
