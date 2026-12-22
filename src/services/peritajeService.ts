import { SyncedCollection } from './syncedCollection';
import { Vehicle } from '../types/stock';
import { normalizePatent } from '../utils/vehicleIdentity';

/**
 * FOTOS DE PERITAJE (CRM deConcesionarias)
 *
 * Si una unidad no tiene fotos en la web de Autonet, la app usa las fotos del peritaje
 * que se le hizo al tomarla en parte de pago. Los datos se importan desde un archivo
 * (Ajustes › Fotos de peritaje) y quedan guardados en la cuenta del asesor (privados).
 *
 * La relación unidad ↔ peritaje se calcula sola cada vez que cambia el stock (nueva lista):
 *   1) misma patente;
 *   2) patente con UN error de tipeo (letra cambiada, de más, de menos o dos letras invertidas),
 *      siempre que coincidan la marca y el año (±1) — así no se mezclan autos distintos;
 *   3) o un vínculo elegido a mano desde la ficha.
 */

export interface PeritajeRecord {
  /** Id del peritaje en el CRM */
  id: string;
  patente: string;
  marca: string;
  modelo: string;
  version?: string;
  anio?: number | null;
  km?: number | null;
  /** Ids de las fotos en el servidor de imágenes del CRM, en orden */
  fotos: string[];
  fecha?: string;
}

/** Vínculo elegido a mano: id = patente de la unidad (normalizada) */
export interface PeritajeLink {
  id: string;
  peritajeId: string;
  updatedAt?: string;
  deleted?: boolean;
}

export type PeritajeMatchTipo = 'exacta' | 'aproximada' | 'manual';

export interface PeritajeMatch {
  peritaje: PeritajeRecord;
  tipo: PeritajeMatchTipo;
}

/**
 * Los peritajes se guardan agrupados en pocos documentos ("tandas") para que abrir la app
 * no lea miles de documentos de la nube (cuidando la cuota gratuita de Firebase).
 */
interface PeritajeChunk {
  id: string;
  items: PeritajeRecord[];
  /** Solo en el documento "meta": fecha de la última importación (sincronizada entre PC y celular) */
  importedAt?: string;
  updatedAt?: string;
  deleted?: boolean;
}
const CHUNKS = 24;
const chunkOf = (id: string) => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return `t${String(h % CHUNKS).padStart(2, '0')}`;
};
const store = new SyncedCollection<PeritajeChunk>('peritajes', 'autonet_peritajes_v1');
const flatten = (chunks: PeritajeChunk[]) => chunks.flatMap((c) => c.items || []);
const links = new SyncedCollection<PeritajeLink>('peritajeLinks', 'autonet_peritaje_links_v1');

const IMG_BASE = 'https://images.deconcesionarias.com.ar/';
/** Dirección de una foto del peritaje (el servidor de imágenes del CRM la achica y la pasa a webp). */
/** Las fotos de peritaje suelen estar sacadas en vertical: se piden "encajadas" en un cuadrado para no recortarlas. */
export const peritajePhotoUrl = (id: string, w = 1000, h = 1000) => `${IMG_BASE}${id}?w=${w}&h=${h}&fm=webp`;

/** Vínculo especial: "esta unidad no tiene peritaje" (descarta una coincidencia aproximada equivocada). */
export const NO_PERITAJE = '-';

const META_ID = 'meta';
/** Cada cuántos días el cotizador recuerda pedir el archivo de peritajes actualizado */
export const PERITAJE_REMINDER_DAYS = 7;

const LAST_IMPORT_KEY = 'autonet_peritajes_last_import_v1';

export const peritajeService = {
  getAll: (): PeritajeRecord[] => flatten(store.getAll()),
  subscribe: (fn: (items: PeritajeRecord[]) => void) => store.subscribe((chunks) => fn(flatten(chunks))),
  getLinks: () => links.getAll(),
  subscribeLinks: (fn: (items: PeritajeLink[]) => void) => links.subscribe(fn),

  /** Vincula a mano una unidad con un peritaje, la marca sin peritaje (NO_PERITAJE) o vuelve a lo automático (null). */
  setLink(vehiclePatente: string, peritajeId: string | null) {
    const id = normalizePatent(vehiclePatente);
    if (!id) return;
    if (peritajeId) links.upsert({ id, peritajeId });
    else links.remove(id);
  },

  lastImport(): string | null {
    const meta = store.getAll().find((c) => c.id === META_ID);
    if (meta?.importedAt) return meta.importedAt;
    try {
      return localStorage.getItem(LAST_IMPORT_KEY);
    } catch {
      return null;
    }
  },

  /** Días desde la última importación (null si nunca se importó). */
  daysSinceImport(now = Date.now()): number | null {
    const last = this.lastImport();
    if (!last) return null;
    const t = Date.parse(last);
    return Number.isFinite(t) ? Math.floor((now - t) / 86_400_000) : null;
  },

  /**
   * Importa el archivo de peritajes. Acepta una lista de registros o { peritajes: [...] }.
   * Solo agrega o actualiza: nunca borra peritajes que ya estaban.
   */
  importJson(text: string): { nuevos: number; actualizados: number; sinFotos: number; total: number } {
    const data = JSON.parse(text);
    const list: any[] = Array.isArray(data) ? data : Array.isArray(data?.peritajes) ? data.peritajes : [];
    if (!list.length) throw new Error('El archivo no tiene peritajes.');
    const current = new Map(flatten(store.getAll()).map((p) => [p.id, p]));
    const items: PeritajeRecord[] = [];
    let nuevos = 0;
    let actualizados = 0;
    let sinFotos = 0;
    for (const raw of list) {
      const rec = toRecord(raw);
      if (!rec) continue;
      if (!rec.fotos.length) {
        sinFotos++;
        continue;
      }
      const prev = current.get(rec.id);
      if (prev && JSON.stringify(prev) === JSON.stringify(rec)) continue;
      prev ? actualizados++ : nuevos++;
      items.push(rec);
    }
    if (items.length) {
      const chunks = new Map(store.getAll().map((c) => [c.id, new Map((c.items || []).map((p) => [p.id, p]))]));
      const touched = new Set<string>();
      for (const rec of items) {
        const cid = chunkOf(rec.id);
        if (!chunks.has(cid)) chunks.set(cid, new Map());
        chunks.get(cid)!.set(rec.id, rec);
        touched.add(cid);
      }
      store.upsertMany([...touched].map((cid) => ({ id: cid, items: [...chunks.get(cid)!.values()] })));
    }
    const importedAt = new Date().toISOString();
    store.upsert({ id: META_ID, items: [], importedAt });
    try {
      localStorage.setItem(LAST_IMPORT_KEY, importedAt);
    } catch {
      /* sin almacenamiento */
    }
    return { nuevos, actualizados, sinFotos, total: flatten(store.getAll()).length };
  },
};

function toRecord(r: any): PeritajeRecord | null {
  const patente = normalizePatent(r?.patente ?? r?.plate);
  const id = String(r?.id ?? '').trim();
  if (!id || !patente) return null;
  const fotos: string[] = (Array.isArray(r?.fotos) ? r.fotos : Array.isArray(r?.pics) ? r.pics : [])
    .map((x: unknown) => String(x || '').trim())
    .filter((x: string) => /^[0-9a-f-]{20,}$/i.test(x));
  const num = (x: unknown) => {
    const n = Number(String(x ?? '').replace(/[^0-9]/g, ''));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  return {
    id,
    patente,
    marca: String(r?.marca ?? r?.brand ?? '').trim(),
    modelo: String(r?.modelo ?? r?.model ?? '').trim(),
    version: String(r?.version ?? '').trim() || undefined,
    anio: num(r?.anio ?? r?.year),
    km: num(r?.km),
    fotos,
    fecha: r?.fecha ?? r?.createdAt ?? undefined,
  };
}

// ---------- Relación unidad ↔ peritaje ----------

const MARCA_ALIAS: Record<string, string> = {
  vw: 'volkswagen',
  volkswagen: 'volkswagen',
  chevrolet: 'chevrolet',
  chevy: 'chevrolet',
  mercedes: 'mercedesbenz',
  mercedesbenz: 'mercedesbenz',
  mb: 'mercedesbenz',
  citroen: 'citroen',
  ds: 'citroen',
};
const normMarca = (m?: string) => {
  const k = String(m || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  return MARCA_ALIAS[k] || k;
};

/**
 * Distancia entre dos patentes contando un error de tipeo como 1
 * (cambio, letra de más / de menos, o dos letras vecinas invertidas). Corta en 2.
 */
export function patenteDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 1) return 2;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return Math.min(2, d[a.length][b.length]);
}

const normModelo = (m?: string) =>
  String(m || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const fechaNum = (p: PeritajeRecord) => (p.fecha ? Date.parse(p.fecha) || 0 : 0);

/** Calcula, para cada unidad, qué peritaje le corresponde. Clave: patente normalizada de la unidad. */
export function matchPeritajes(vehicles: Vehicle[], peritajes: PeritajeRecord[], manual: PeritajeLink[]): Map<string, PeritajeMatch> {
  const out = new Map<string, PeritajeMatch>();
  if (!peritajes.length) return out;
  const byId = new Map(peritajes.map((p) => [p.id, p]));

  // Si una patente tiene varios peritajes, sirve el más reciente con fotos
  const byPlate = new Map<string, PeritajeRecord>();
  for (const p of peritajes) {
    const prev = byPlate.get(p.patente);
    if (!prev || fechaNum(p) > fechaNum(prev)) byPlate.set(p.patente, p);
  }
  const used = new Set<string>();
  const pending: Vehicle[] = [];

  // 1) vínculos a mano y patentes exactas
  const manualBy = new Map(manual.map((l) => [l.id, l.peritajeId]));
  for (const v of vehicles) {
    const key = normalizePatent(v.patente);
    if (!key) continue;
    const m = manualBy.get(key);
    if (m === NO_PERITAJE) continue; // el asesor indicó que el peritaje encontrado no era de este auto
    const mp = m ? byId.get(m) : undefined;
    if (mp) {
      out.set(key, { peritaje: mp, tipo: 'manual' });
      used.add(mp.patente);
      continue;
    }
    const exact = byPlate.get(key);
    if (exact) {
      out.set(key, { peritaje: exact, tipo: 'exacta' });
      used.add(exact.patente);
    } else pending.push(v);
  }

  // 2) patente con un error de tipeo + misma marca + año ±1
  const byMarca = new Map<string, PeritajeRecord[]>();
  byPlate.forEach((p) => {
    if (used.has(p.patente)) return;
    const k = normMarca(p.marca);
    if (!byMarca.has(k)) byMarca.set(k, []);
    byMarca.get(k)!.push(p);
  });
  type Cand = { key: string; p: PeritajeRecord; score: number };
  const cands: Cand[] = [];
  for (const v of pending) {
    const key = normalizePatent(v.patente);
    if (key.length < 6) continue;
    const pool = byMarca.get(normMarca(v.marca)) || [];
    const mine: Cand[] = [];
    for (const p of pool) {
      if (patenteDistance(key, p.patente) !== 1) continue;
      if (v.anio && p.anio && Math.abs(Number(v.anio) - Number(p.anio)) > 1) continue;
      let score = 10;
      if (v.anio && p.anio && Number(v.anio) === Number(p.anio)) score += 5;
      const vkm = typeof v.kilometraje === 'number' ? v.kilometraje : null;
      if (vkm && p.km) {
        const diff = Math.abs(vkm - p.km);
        if (diff > Math.max(8000, vkm * 0.2)) continue;
        score += 10 - Math.min(10, diff / 1000);
      }
      // El modelo tiene que coincidir: con la patente parecida solo no alcanza
      const vm = normModelo(v.modelo);
      const pm = normModelo(p.modelo);
      if (!vm || !pm || !(vm.includes(pm) || pm.includes(vm))) continue;
      mine.push({ key, p, score });
    }
    // Si hay dos candidatos igual de parecidos, no se adivina: queda para vincular a mano
    mine.sort((a, b) => b.score - a.score);
    if (mine.length === 1 || (mine.length > 1 && mine[0].score - mine[1].score >= 3)) cands.push(mine[0]);
  }
  cands.sort((a, b) => b.score - a.score);
  for (const c of cands) {
    if (out.has(c.key) || used.has(c.p.patente)) continue;
    out.set(c.key, { peritaje: c.p, tipo: 'aproximada' });
    used.add(c.p.patente);
  }
  return out;
}

/** Peritajes posibles para vincular a mano: misma marca, y primero los de patente o modelo más parecidos. */
export function peritajeCandidates(v: Vehicle, peritajes: PeritajeRecord[], limit = 8): PeritajeRecord[] {
  const key = normalizePatent(v.patente);
  const marca = normMarca(v.marca);
  const modelo = normModelo(v.modelo);
  return peritajes
    .filter((p) => normMarca(p.marca) === marca)
    .map((p) => {
      let s = 0;
      const dist = patenteDistance(key, p.patente);
      if (dist <= 1) s += 30;
      const pm = normModelo(p.modelo);
      if (modelo && pm && (modelo.includes(pm) || pm.includes(modelo))) s += 20;
      if (v.anio && p.anio && Number(v.anio) === Number(p.anio)) s += 10;
      const vkm = typeof v.kilometraje === 'number' ? v.kilometraje : null;
      if (vkm && p.km) s += 10 - Math.min(10, Math.abs(vkm - p.km) / 2000);
      return { p, s };
    })
    .filter((x) => x.s >= 20)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.p);
}

/** Superpone las fotos del peritaje a las unidades SIN fotos de la web. No guarda nada en el stock. */
export function mergePeritajes(vehicles: Vehicle[], peritajes: PeritajeRecord[], manual: PeritajeLink[]): Vehicle[] {
  if (!peritajes.length) return vehicles;
  const matches = matchPeritajes(vehicles, peritajes, manual);
  if (!matches.size) return vehicles;
  return vehicles.map((v) => {
    const m = matches.get(normalizePatent(v.patente));
    if (!m) return v;
    const info = { patente: m.peritaje.patente, tipo: m.tipo, peritajeId: m.peritaje.id, fecha: m.peritaje.fecha };
    const tieneWeb = Boolean(v.fotoPrincipal || (v.fotos && v.fotos.length));
    if (tieneWeb) return { ...v, peritaje: info };
    const fotos = m.peritaje.fotos.map((id) => peritajePhotoUrl(id));
    return { ...v, fotos, fotoPrincipal: fotos[0] || '', origenFotos: 'peritaje' as const, peritaje: info };
  });
}
