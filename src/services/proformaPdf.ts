import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb, RGB } from 'pdf-lib';
import { IRUNA_LOGO_PNG_B64 } from '../constants/irunaLogo';

/**
 * FACTURA PROFORMA Iruña / Autonet para el Banco Provincia de Neuquén (BPN).
 * Mismo diseño que la proforma que se armaba aparte: encabezado con logo, solicitante,
 * detalle de la unidad con foto, valores con IVA 21% e importe en letras.
 * El precio de venta es el total CON IVA: neto = total / 1,21 (redondeado), IVA = total − neto.
 */
export interface ProformaData {
  nombre: string;
  dni: string;
  domicilio: string;
  modelo: string;
  anio: string | number;
  km: string;
  color: string;
  combustible: string;
  transmision: string;
  dominio: string;
  total: number;
  fecha: string; // dd/mm/aaaa
  /** Foto JPG/PNG de la unidad (bytes) */
  foto?: { bytes: Uint8Array; type: 'jpg' | 'png' } | null;
  /** Pie de la proforma: lo completa el asesor que la emite */
  contactoNombre?: string;
  contactoTelefono?: string;
}

// ---------- Importe en letras ----------
const UN = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE', 'TRECE', 'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE', 'VEINTIÚN', 'VEINTIDÓS', 'VEINTITRÉS', 'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
const DEC = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const CEN = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];
const c999 = (n: number) => {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';
  const c = Math.floor(n / 100);
  const r = n % 100;
  let t: string;
  if (r < 30) t = UN[r];
  else {
    const d = Math.floor(r / 10);
    const u = r % 10;
    t = DEC[d] + (u ? ` Y ${UN[u]}` : '');
  }
  return `${CEN[c]} ${t}`.trim();
};
export function numeroEnLetras(n: number): string {
  n = Math.round(n);
  if (n === 0) return 'CERO';
  const mill = Math.floor(n / 1_000_000);
  const rest = n % 1_000_000;
  const miles = Math.floor(rest / 1000);
  const uni = rest % 1000;
  const out: string[] = [];
  if (mill) out.push(mill === 1 ? 'UN MILLÓN' : `${c999(mill)} MILLONES`);
  if (miles) out.push(miles === 1 ? 'MIL' : `${c999(miles)} MIL`);
  if (uni) out.push(c999(uni));
  return out.join(' ');
}

export const proformaValores = (total: number) => {
  const neto = Math.round(total / 1.21);
  return { neto, iva: total - neto };
};

const fmt = (n: number) => `$ ${Math.round(n).toLocaleString('es-AR')}`;
const hex = (h: string): RGB => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const NAVY = hex('#17365d');
const RED = hex('#e31837');
const CREAM = hex('#fff2cc');
const GOLD = hex('#896a10');
const BORDER = hex('#a6bce8');
const LIGHT = hex('#eaf1f8');
const GRAY = hex('#555555');
const WHITE = rgb(1, 1, 1);
const BLACK = rgb(0, 0, 0);

/** Parte un texto en renglones que entren en el ancho */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(t, size) <= width || !line) line = t;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function buildProformaPdf(d: ProformaData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Factura Proforma - ${d.nombre}`);
  pdf.setAuthor('Iruña');
  const page = pdf.addPage([595.28, 841.89]);
  const H = page.getHeight();
  const reg = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ital = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const L = 42;
  const W = 595.28 - 84;
  // coordenadas "desde arriba" para pensar como en el diseño
  const Y = (top: number) => H - top;
  const text = (p: PDFPage, s: string, x: number, top: number, size: number, font: PDFFont, color: RGB = BLACK) =>
    p.drawText(s, { x, y: Y(top) - size * 0.8, size, font, color });
  const right = (s: string, xr: number, top: number, size: number, font: PDFFont, color: RGB = BLACK) =>
    text(page, s, xr - font.widthOfTextAtSize(s, size), top, size, font, color);
  const rect = (x: number, top: number, w: number, h: number, o: { fill?: RGB; border?: RGB; bw?: number }) =>
    page.drawRectangle({ x, y: Y(top + h), width: w, height: h, color: o.fill, borderColor: o.border, borderWidth: o.border ? o.bw ?? 0.6 : 0 });
  const hline = (x1: number, x2: number, top: number, color: RGB, t: number) => page.drawLine({ start: { x: x1, y: Y(top) }, end: { x: x2, y: Y(top) }, thickness: t, color });
  const vline = (x: number, t1: number, t2: number, color: RGB, t: number) => page.drawLine({ start: { x, y: Y(t1) }, end: { x, y: Y(t2) }, thickness: t, color });

  const { neto, iva } = proformaValores(d.total);

  // ---------- Encabezado ----------
  let top = 30;
  const logo = await pdf.embedPng(Uint8Array.from(atob(IRUNA_LOGO_PNG_B64), (c) => c.charCodeAt(0)));
  const lw = 140;
  const lh = (lw * 129) / 390;
  page.drawImage(logo, { x: L, y: Y(top + lh), width: lw, height: lh });
  right('FACTURA PROFORMA', L + W, top + lh - 30, 15.5, bold, NAVY);
  right('DOCUMENTO NO VÁLIDO COMO FACTURA', L + W, top + lh - 11, 7.4, bold, RED);
  top += lh + 3;
  hline(L, L + W, top, NAVY, 2);
  top += 10;
  text(page, 'CUIT: 30-68450461-0', L, top, 7.8, bold);
  right(`FECHA: ${d.fecha}`, L + W, top, 7.8, bold);
  top += 13;
  text(page, 'Eugenio Perticone 2085, Q8300 Neuquén - Ciudad de Neuquén', L, top, 7.8, reg);
  right('Destino: BPN', L + W, top, 7.8, bold, NAVY);
  top += 20;

  // ---------- Solicitante ----------
  const half = W * 0.505;
  const rows: [string, string, number][] = [
    ['SOLICITANTE', d.nombre.toUpperCase(), 20],
    ['DNI', d.dni, 20],
    ['DOMICILIO', d.domicilio.toUpperCase(), 20],
    ['ENTIDAD BANCARIA', '', 30],
  ];
  const boxTop = top;
  rows.forEach(([lab, val, h], i) => {
    rect(L, top, half, h, { fill: NAVY });
    rect(L + half, top, W - half, h, { fill: i < 3 ? CREAM : WHITE });
    text(page, lab, L + 5, top + h / 2 - 3.5, 7.4, bold, WHITE);
    if (i < 3) {
      const lines = wrap(val, reg, 7.8, W - half - 10).slice(0, 2);
      lines.forEach((ln, k) => text(page, ln, L + half + 5, top + h / 2 - (lines.length * 9) / 2 + k * 9 + 1, 7.8, reg, GOLD));
    } else {
      text(page, 'BANCO DE LA PROVINCIA DE NEUQUÉN - CUIT', L + half + 5, top + 6, 7.8, bold);
      text(page, '30-50001404-7', L + half + 5, top + 16, 7.8, bold);
    }
    if (i < rows.length - 1) hline(L, L + W, top + h, BORDER, 0.5);
    top += h;
  });
  rect(L, boxTop, W, top - boxTop, { border: NAVY, bw: 1 });
  top += 12;

  // ---------- Detalle de la unidad ----------
  text(page, 'DETALLE DE LA UNIDAD', L + 2, top, 10.5, bold, NAVY);
  top += 17;
  const uh = 143;
  const iw = W * 0.555;
  rect(L, top, W, uh, { border: BORDER });
  vline(L + iw, top, top + uh, BORDER, 0.6);
  const det: [string, string][] = [
    ['Año', String(d.anio)],
    ['Kilometraje', d.km],
    ['Color', d.color],
    ['Combustible', d.combustible],
    ['Transmisión', d.transmision],
    ['Dominio', d.dominio],
  ];
  const modelLines = wrap(d.modelo.toUpperCase(), bold, 11, iw - 14).slice(0, 2);
  const blockH = modelLines.length * 14 + 3 + det.length * 11;
  let ty = top + (uh - blockH) / 2;
  modelLines.forEach((ln) => {
    text(page, ln, L + 7, ty, 11, bold, NAVY);
    ty += 14;
  });
  ty += 3;
  det.forEach(([k, v]) => {
    const lab = `${k}: `;
    text(page, lab, L + 7, ty, 8, bold);
    text(page, v || '—', L + 7 + bold.widthOfTextAtSize(lab, 8), ty, 8, reg);
    ty += 11;
  });
  if (d.foto) {
    const img = d.foto.type === 'png' ? await pdf.embedPng(d.foto.bytes) : await pdf.embedJpg(d.foto.bytes);
    const sc = Math.min(212 / img.width, 128 / img.height);
    const w = img.width * sc;
    const h = img.height * sc;
    const cx = L + iw + (W - iw) / 2;
    page.drawImage(img, { x: cx - w / 2, y: Y(top + uh / 2 + h / 2), width: w, height: h });
  }
  top += uh + 12;

  // ---------- Valores ----------
  text(page, 'DETALLE DE VALORES', L + 2, top, 10.5, bold, NAVY);
  top += 17;
  const cw = [55.5, W - 55.5 - 196, 98, 98];
  const cx = [L, L + cw[0], L + cw[0] + cw[1], L + cw[0] + cw[1] + cw[2]];
  const rh = [28, 54, 32, 33];
  const tTop = top;
  rect(L, top, W, rh[0], { fill: NAVY });
  rect(L, top + rh[0] + rh[1] + rh[2], W, rh[3], { fill: LIGHT });
  ['CANT.', 'DESCRIPCIÓN', 'PRECIO UNITARIO', 'PRECIO TOTAL'].forEach((h, i) => {
    const tw = bold.widthOfTextAtSize(h, 6.8);
    text(page, h, cx[i] + (cw[i] - tw) / 2, top + rh[0] / 2 - 3, 6.8, bold, WHITE);
  });
  top += rh[0];
  // fila 1
  const desc = `${d.modelo.toUpperCase()} - AÑO ${d.anio} - DOMINIO ${d.dominio}`;
  text(page, '1', cx[0] + cw[0] / 2 - 2, top + rh[1] / 2 - 3, 7.2, reg);
  const dl = wrap(desc, reg, 7.2, cw[1] - 10);
  dl.forEach((ln, k) => text(page, ln, cx[1] + 5, top + rh[1] / 2 - (dl.length * 9) / 2 + k * 9 + 1, 7.2, reg));
  right(fmt(neto), cx[2] + cw[2] - 5, top + rh[1] / 2 - 3, 7.2, reg);
  right(fmt(neto), cx[3] + cw[3] - 5, top + rh[1] / 2 - 3, 7.2, reg);
  top += rh[1];
  text(page, 'IVA 21%', cx[1] + 5, top + rh[2] / 2 - 3, 7.2, reg);
  right(fmt(iva), cx[2] + cw[2] - 5, top + rh[2] / 2 - 3, 7.2, reg);
  right(fmt(iva), cx[3] + cw[3] - 5, top + rh[2] / 2 - 3, 7.2, reg);
  top += rh[2];
  text(page, 'TOTAL CON IVA', cx[1] + 5, top + rh[3] / 2 - 3, 7.2, bold);
  right(fmt(d.total), cx[3] + cw[3] - 5, top + rh[3] / 2 - 5, 10.5, bold, NAVY);
  top += rh[3];
  // grilla
  let gy = tTop;
  [0, ...rh].forEach((h, i) => {
    gy += h;
    if (i > 0) hline(L, L + W, gy, BORDER, 0.6);
  });
  hline(L, L + W, tTop, BORDER, 0.6);
  [...cx, L + W].forEach((x) => vline(x, tTop, top, BORDER, 0.6));
  // importe en letras
  const letras = `IMPORTE TOTAL: PESOS ${numeroEnLetras(d.total)} (${fmt(d.total)})`;
  const ll = wrap(letras, bold, 8, W - 10);
  const lhgt = Math.max(28, ll.length * 10 + 10);
  rect(L, top, W, lhgt, { border: NAVY, bw: 1 });
  ll.forEach((ln, k) => text(page, ln, L + 5, top + lhgt / 2 - (ll.length * 10) / 2 + k * 10 + 1, 8, bold));
  top += lhgt + 6;

  // ---------- Observaciones y pie ----------
  const obs1 = 'Observación: el precio indicado corresponde al valor de la unidad. Gastos de transferencia y registrales no incluidos.';
  text(page, 'Observación:', L + 2, top, 6.6, bold, GRAY);
  text(page, obs1.replace('Observación:', ''), L + 2 + bold.widthOfTextAtSize('Observación:', 6.6), top, 6.6, reg, GRAY);
  top += 11;
  wrap(
    'La presente proforma se emite a solicitud del interesado para ser presentada ante el Banco de la Provincia de Neuquén. No posee valor fiscal ni reemplaza la factura de venta.',
    ital,
    6.6,
    W - 4
  ).forEach((ln) => {
    text(page, ln, L + 2, top, 6.6, ital, GRAY);
    top += 8.5;
  });
  top += 6;
  hline(L, L + W, top, RED, 1.5);
  top += 8;
  // Pie: los datos que carga el asesor en el formulario (sin datos de nadie por defecto)
  const contacto = (d.contactoNombre || '').trim();
  const tel = (d.contactoTelefono || '').trim();
  text(page, `${contacto || 'Autonet Usados Seleccionados'} | Contacto comercial`, L, top, 7.8, bold);
  if (tel) right(`Tel. ${formatTel(tel)}`, L + W, top, 7.8, bold, NAVY);
  text(page, 'Eugenio Perticone 2085, Q8300 Neuquén', L, top + 10, 7.8, bold);

  return pdf.save();
}

const formatTel = (t: string) => {
  const d = String(t || '').replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)}-${d.slice(6)}` : t;
};

/** Pasa una foto (URL o archivo) a JPG para el PDF. Devuelve null si el navegador no la deja leer. */
export async function photoToJpeg(src: string | Blob): Promise<{ bytes: Uint8Array; type: 'jpg' } | null> {
  try {
    const url = typeof src === 'string' ? src : URL.createObjectURL(src);
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      if (typeof src === 'string') i.crossOrigin = 'anonymous';
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.88));
    if (typeof src !== 'string') URL.revokeObjectURL(url);
    if (!blob) return null;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), type: 'jpg' };
  } catch {
    return null;
  }
}

export function proformaFileName(nombre: string, modelo: string, anio: string | number) {
  const slug = (s: string) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
  return `factura_proforma_bpn_${slug(nombre)}_${slug(modelo)}_${anio}.pdf`;
}
