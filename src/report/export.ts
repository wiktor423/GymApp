import { A4, FONTS } from './Sheet';

const b64 = async (url: string) => {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Przycina do 3:4 i zwraca data URL, żeby zdjęcie weszło do PDF i PNG. */
export async function cropPhoto(url: string): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const r = 3 / 4;
  const [w, h] = [img.naturalWidth, img.naturalHeight];
  const [sw, sh] = w / h > r ? [h * r, h] : [w, w / r];
  const c = document.createElement('canvas');
  c.width = Math.min(1050, Math.round(sw));
  c.height = Math.round(c.width / r);
  c.getContext('2d')!.drawImage(img, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.88);
}

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export async function savePdf(svg: SVGSVGElement, name: string) {
  const [{ jsPDF }, { svg2pdf }] = await Promise.all([import('jspdf'), import('svg2pdf.js')]);
  const doc = new jsPDF({ unit: 'pt', format: [A4.w, A4.h], compress: true });
  for (const [family, url] of FONTS) {
    doc.addFileToVFS(`${family}.ttf`, await b64(url));
    doc.addFont(`${family}.ttf`, family, 'normal');
  }
  doc.setProperties({ title: name, creator: 'Sztanga' });
  await svg2pdf(svg, doc, { x: 0, y: 0, width: A4.w, height: A4.h });
  download(doc.output('blob'), `${name}.pdf`);
}

export async function savePng(svg: SVGSVGElement, name: string) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  const faces = await Promise.all(FONTS.map(async ([f, u]) => `@font-face{font-family:${f};src:url(data:font/ttf;base64,${await b64(u)})}`));
  style.textContent = faces.join('');
  copy.prepend(style);
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = 3;
    const c = document.createElement('canvas');
    c.width = A4.w * k;
    c.height = A4.h * k;
    const g = c.getContext('2d')!;
    g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    if (!blob) throw new Error('Nie udało się zapisać obrazu');
    download(blob, `${name}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
