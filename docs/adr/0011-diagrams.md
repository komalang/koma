# ADR-0011: Render Mermaid diagrams as sanitised SVG

Accepted (DGM-001–DGM-004, DGM-006, DGM-007, RND-002, ADR-0008).

Mermaid needs a DOM for measurement and renders asynchronously. The slide renderer returns HTML synchronously. Use lazy rendering and a source-keyed cache, as with syntax highlighting. `loadDiagrams` prepares diagrams and refreshes slides when ready. Until then the slide displays code. A `DRAWERS` registry maps language names to renderers.

Use Mermaid under its MIT licence. Run it in strict security mode and render labels as SVG text. Apply Mermaid style rules in an isolated shadow root. Copy computed paint, stroke and text properties to the relevant SVG elements, then discard the stylesheet. This preserves appearance while keeping diagram CSS out of the application.

Sanitise the final SVG with DOMPurify. Remove style sheets, foreign objects, images, use elements, event attributes and external paint URLs. Apply the allowed link policy. Mermaid measures text at 16 px, so convert its rendered width to em by dividing by 16. Scale it with document type and constrain it to the containing block.

Set Mermaid's base theme with a slide's background, text and code-background tokens and its face, using an off-screen slide to read the values. Application appearance stays separate (DGM-004). Refresh when the slide theme changes. PDF prints the same vectors. PowerPoint embeds the SVG and uses alt text as specified in DGM-006. Tall diagrams can overflow a slide.

Retaining an embedded `<style>` would allow authored CSS to affect rendering outside the intended SVG. Recreating every diagram style in slide CSS would cost more and lose Mermaid-specific appearance. Copying the computed styles in isolation preserves that appearance before sanitisation.
