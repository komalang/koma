# Canonical emphasis and preservation

Accepted (LANG-011, LANG-019, FP-004).

The GUI and formatter write emphasis with `*`, `**`, and `***`. The reader also accepts existing underscore forms. The theme defines the appearance independently of spelling. Koma adopts only the applicable CommonMark conventions.

Stars have the same meaning next to digits as elsewhere. The reader interprets `2*3*4` from the source, independently of which tool wrote it. Use math for multiplication and escaping or code for literal marks. Keep original source intact when loading. Document changed interpretation rules in the spec. Preserve the restrictions on underscores within a word to protect identifiers.

Record the delimiter and content positions of recognised inline emphasis. The formatter derives equal-length delimiter edits from those ranges and uses them only when the document's interpretation and diagnostics match. Skip code, maths, and link destinations while finding closing delimiters. Do not normalise an element that remains open at the next page boundary. Selection formatting uses the existing element range.

Do not duplicate edits already included in structural formatting. Return changes to distant delimiters separately to preserve the intervening cursor position. Check that the composed edit matches the expected canonical form.

The GUI can clear recognised underscore emphasis. Combining bold and italics or removing one part of triple-underscore emphasis writes the remaining decoration with stars. Preserve guards on editing code and maths.

For a partial selection, determine effective bold and italic styling before, inside, and after the selected range from the parsed delimiter and content positions. Toggle only the requested style and rewrite each affected line in canonical form. Preserve heading, list and quotation markers at the start of a line. Do not join delimiters across line endings. Links, underlines, and styled text have their own editable inner ranges. Preserve surrounding attributes and destinations.

Apply a candidate only when reparsing preserves text, other inline structures, effective styling outside the selection, and block structure. Unwrappable edge whitespace can sit outside delimiters with its bytes intact. When competing delimiters or nesting prevent a meaning-preserving change, keep the source, selection, and history. The core reports the refusal to the application, which uses the existing operation notice to explain the available next action. A refused edit remains unperformed.
