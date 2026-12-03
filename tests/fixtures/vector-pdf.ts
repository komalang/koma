/** Fictional, self-contained vector PDF with two visibly different pages and standard text. */
export function vectorPdf(
  content = 'BT /F1 14 Tf 1 0 0 1 10 60 Tm (Vector) Tj ET',
  graphicsState = '/ca 0.65 /CA 0.8',
): Uint8Array {
  const pages = [
    `q /GS1 gs 10 10 160 80 re W n 0.2 0.4 0.8 rg 10 10 60 30 re f ${content} Q`,
    '1 0 0 rg 30 20 100 50 re f BT /F1 12 Tf 10 80 Td (Page two) Tj ET',
  ]
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 5 0 R >> /ExtGState << /GS1 << ${graphicsState} >> >> >> /Contents 6 0 R >>`,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...pages.map((stream) => `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`),
  ]
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  for (const [index, obj] of objects.entries()) {
    offsets.push(pdf.length)
    pdf += `${index + 1} 0 obj\n${obj}\nendobj\n`
  }
  const at = pdf.length
  pdf += `xref\n0 8\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n `).join('\n')}\ntrailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${at}\n%%EOF`
  return new TextEncoder().encode(pdf)
}
