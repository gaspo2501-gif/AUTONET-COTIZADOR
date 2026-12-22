import { PDFDocument, StandardFonts, rgb, PDFFont } from 'pdf-lib';
import { BoletoData } from '../types/boleto';

/**
 * NOTA DE CESIÓN DE FONDOS (crédito a nombre de otra persona).
 * Quien sacó el crédito (solicitante) autoriza a la empresa a imputar su transferencia
 * a la unidad que va a nombre del titular. Misma redacción que la nota que se usaba en papel.
 */
const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

const fechaPartes = (s?: string) => {
  const t = String(s || '').trim();
  let d: Date | null = null;
  const m1 = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const m2 = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m1) d = new Date(Number(m1[3]), Number(m1[2]) - 1, Number(m1[1]));
  else if (m2) d = new Date(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  if (!d || Number.isNaN(d.getTime())) d = new Date();
  return { dia: d.getDate(), mes: MESES[d.getMonth()], anio: d.getFullYear() };
};
const fmtDni = (s?: string) => {
  const d = String(s || '').replace(/\D/g, '');
  return d ? Number(d).toLocaleString('es-AR') : '';
};
const money = (n: number) => `$ ${Math.round(n).toLocaleString('es-AR')}`;

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(t, size) <= width || !line) line = t;
    else {
      out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out;
}

export async function buildCesionFondosPdf(data: BoletoData, empresa: string, monto: number): Promise<Uint8Array> {
  const sol = data.titularDistinto?.solicitante;
  const tit = data.cliente;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Cesión de fondos - ${sol?.nombreCompleto || ''}`);
  const page = pdf.addPage([595.28, 841.89]);
  const reg = await pdf.embedFont(StandardFonts.TimesRoman);
  const L = 62;
  const W = 595.28 - 2 * L;
  const size = 11.5;
  const lh = 14.5;
  let y = 841.89 - 185;
  const black = rgb(0, 0, 0);
  const empresaSA = /S\.?A\.?$/i.test(empresa.trim()) ? empresa.trim().replace(/\s*S\.?A\.?$/i, ' S.A.') : `${empresa.trim()} S.A.`;
  const line = (t: string, x = L) => {
    page.drawText(t, { x, y, size, font: reg, color: black });
    y -= lh;
  };
  const para = (t: string) => wrap(t, reg, size, W).forEach((ln) => line(ln));

  const { dia, mes, anio } = fechaPartes(data.fechaOperacion);
  const fecha = `Neuquén, ${dia} de ${mes} de ${anio}.-`;
  line(fecha, L + W - reg.widthOfTextAtSize(fecha, size));
  y -= lh * 2;
  line('SEÑORES');
  line(empresaSA.replace(/\.$/, ''));
  line('PERTICONE 2085');
  y -= lh * 2.5;
  para(
    `Por medio de la presente, autorizo a ${empresaSA}, sito en Perticone 2085, de la localidad de Neuquén, a disponer de la transferencia realizada en su cuenta por la suma de ${money(monto)} para ser imputada en carácter de pago a cuenta del pago de la unidad a nombre de ${(tit.nombreCompleto || '').toUpperCase()} DNI ${fmtDni(tit.dni)}`
  );
  para('Se establece lo anterior enunciado, debido a que el titular de la cuenta donde se realizó dicho depósito se encuentra a mi nombre, no coincidiendo con el titular de la gestión.');
  line('Sin más me despido atte.');

  // Firma de quien destina los fondos (el solicitante del crédito)
  y -= lh * 3;
  line('Firma. _______________________________');
  y -= lh;
  const acl = 'Aclaración: ';
  page.drawText(`${acl}__________________________`, { x: L, y, size, font: reg, color: black });
  if (sol?.nombreCompleto) {
    const ax = L + reg.widthOfTextAtSize(acl, size) + 2;
    page.drawText(sol.nombreCompleto.toUpperCase(), { x: ax, y: y + 3, size: 10.5, font: reg, color: black });
    if (sol.dni) page.drawText(`DNI ${fmtDni(sol.dni)}`, { x: ax, y: y - 12, size: 10.5, font: reg, color: black });
  }
  return pdf.save();
}

/** Une varios PDF en uno (para imprimir y firmar todo junto) */
export async function mergePdfs(parts: Uint8Array[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  for (const bytes of parts) {
    const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const pages = await out.copyPages(src, src.getPageIndices());
    pages.forEach((p) => out.addPage(p));
  }
  return out.save();
}
