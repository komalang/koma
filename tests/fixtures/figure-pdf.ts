/**
 * Fictional figure PDFs for what plotting and typesetting tools put in a figure besides paths:
 * page 1 draws a form as a transparency group at half opacity, page 2 an embedded 2 × 2 RGB
 * picture beside a path, page 3 a knockout group, which the vector drawing does not cover.
 */
export function figurePdf(): Uint8Array {
  const square = '0.1 0.3 0.8 rg 0 0 40 40 re f'
  const form = (group: string) =>
    `<< /Type /XObject /Subtype /Form /BBox [0 0 40 40] /Group << /S /Transparency ${group} >> /Length ${square.length} >>\nstream\n${square}\nendstream`
  const pixels = 'FF0000 00FF00 0000FF FFFFFF>'
  const pages = [
    'q /Half gs 1 0 0 1 20 20 cm /Fm1 Do Q',
    'q 0 0 0 RG 2 w 10 10 m 90 90 l S Q q 60 0 0 40 20 30 cm /Im1 Do Q',
    'q /Half gs 1 0 0 1 20 20 cm /Fm2 Do Q',
  ]
  const resources =
    '<< /ExtGState << /Half << /ca 0.5 /CA 0.5 >> >> /XObject << /Fm1 6 0 R /Fm2 8 0 R /Im1 7 0 R >> >>'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R] /Count 3 >>',
    ...pages.map(
      (_, index) =>
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Resources ${resources} /Contents ${9 + index} 0 R >>`,
    ),
    form('/I true'),
    `<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /ASCIIHexDecode /Length ${pixels.length} >>\nstream\n${pixels}\nendstream`,
    form('/K true'),
    ...pages.map((stream) => `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`),
  ]
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = []
  for (const [index, obj] of objects.entries()) {
    offsets.push(pdf.length)
    pdf += `${index + 1} 0 obj\n${obj}\nendobj\n`
  }
  const at = pdf.length
  const size = objects.length + 1
  pdf += `xref\n0 ${size}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n `).join('\n')}\ntrailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF`
  return new TextEncoder().encode(pdf)
}
