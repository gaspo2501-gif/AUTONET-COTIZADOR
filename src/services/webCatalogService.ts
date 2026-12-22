import { Vehicle } from '../types/stock';
import { normalizePatent } from '../utils/vehicleIdentity';
import { SyncedCollection } from './syncedCollection';

/**
 * CATÁLOGO DE LA WEB DE AUTONET
 * Lo genera GitHub Actions varias veces por día (scripts/fetchAutonetWeb.mjs) y se publica
 * junto a la app, con la foto principal de cada unidad guardada en el mismo sitio.
 * La app lo lee al abrir y lo superpone al stock (fotos, link y precio web) sin modificar Firebase.
 */
export interface WebCatalogVehicle {
  /** Clave en el catálogo: patente, o ID-… si la web no informa la patente */
  key?: string;
  plate: string;
  autonetId?: string;
  brand?: string;
  model?: string;
  version?: string;
  year?: number;
  km?: number;
  precioPublicadoWeb?: number;
  moneda?: 'ARS' | 'USD';
  urlAutonetOriginal?: string;
  fotoPrincipal?: string;
  fotos?: string[];
  fotoLocal?: string;
  descripcion?: string;
  firstSeen?: string | null;
  precioAnteriorWeb?: number;
  cambioPrecioEl?: string;
}

export interface WebCatalog {
  generatedAt: string;
  total: number;
  conFoto: number;
  stale?: boolean;
  vehicles: Record<string, WebCatalogVehicle>;
}

const CACHE_KEY = 'autonet_web_catalog_v1';
const base = (() => {
  const b = (import.meta.env?.BASE_URL as string) || '/';
  return b.endsWith('/') ? b : `${b}/`;
})();

let catalog: WebCatalog | null = (() => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as WebCatalog) : null;
  } catch {
    return null;
  }
})();
let loading: Promise<WebCatalog | null> | null = null;
const listeners: ((c: WebCatalog | null) => void)[] = [];

/** Vínculo elegido a mano entre una unidad (id = patente) y una publicación de la web (webKey), o '-' = "no usar fotos de la web". */
export interface WebLink {
  id: string;
  webKey: string;
  updatedAt?: string;
  deleted?: boolean;
}
export const NO_WEB = '-';
const webLinks = new SyncedCollection<WebLink>('webLinks', 'autonet_web_links_v1');
export const webLinkService = {
  getAll: () => webLinks.getAll(),
  subscribe: (fn: (items: WebLink[]) => void) => webLinks.subscribe(fn),
  /** Vincula a mano (webKey), marca "ninguna es este auto" (NO_WEB) o vuelve a lo automático (null). */
  set(patente: string, webKey: string | null) {
    const id = normalizePatent(patente);
    if (!id) return;
    if (webKey) webLinks.upsert({ id, webKey });
    else webLinks.remove(id);
  },
};

/** Identificador estable de una publicación de la web. */
export const webKeyOf = (w: WebCatalogVehicle) => String(w.key || w.autonetId || w.plate || w.urlAutonetOriginal || '');

export type WebMatchTipo = 'patente' | 'manual' | 'aproximada';

export const webCatalogService = {
  get: () => catalog,
  subscribe(l: (c: WebCatalog | null) => void) {
    listeners.push(l);
    return () => {
      const i = listeners.indexOf(l);
      if (i >= 0) listeners.splice(i, 1);
    };
  },
  /** Descarga el catálogo publicado (si no existe, la app sigue con lo que tenía). */
  refresh(): Promise<WebCatalog | null> {
    if (loading) return loading;
    loading = fetch(`${base}autonet-web/catalog.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((c: WebCatalog | null) => {
        if (c && c.vehicles) {
          catalog = c;
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(c));
          } catch {
            /* sin espacio: queda en memoria */
          }
          listeners.forEach((l) => l(c));
        }
        return catalog;
      })
      .catch(() => catalog)
      .finally(() => {
        loading = null;
      });
    return loading;
  },
  /** URL de foto utilizable en las historias (misma dirección que la app cuando existe). */
  photoUrl(w: WebCatalogVehicle): string | undefined {
    if (w.fotoLocal) return `${base}${w.fotoLocal}`;
    return w.fotoPrincipal || w.fotos?.[0];
  },
};

/** Patente a mostrar para una unidad web (si la web no la informa, un código interno). */
export const webPatente = (w: WebCatalogVehicle) => w.plate || `WEB ${String(w.autonetId || w.key || '').replace(/^ID-/, '').slice(0, 6).toUpperCase()}`;

const normTxt = (x: unknown) =>
  String(x ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** La lista de precios dice "VW" y la web "Volkswagen" (y parecidos): se comparan por un nombre común. */
const BRAND_ALIASES: Record<string, string> = {
  vw: 'volkswagen',
  'volks wagen': 'volkswagen',
  chevy: 'chevrolet',
  mercedes: 'mercedes benz',
  'mb': 'mercedes benz',
  'great wall': 'great wall',
};
export const normBrand = (x: unknown) => {
  const t = normTxt(x);
  return BRAND_ALIASES[t] || t;
};

/**
 * Relaciona cada unidad de la web con una unidad del stock:
 * 1) por patente; 2) si la web no informa patente, por marca + modelo + año
 *    y el kilometraje / precio más parecidos (cada unidad se usa una sola vez).
 * Devuelve: patente del stock → unidad web, y la lista de unidades web sin pareja.
 */
/** Diferencia mínima de puntaje para dar por segura una coincidencia sin patente (≈ 2.000 km de diferencia). */
const AMBIGUITY_MARGIN = 4;

export interface WebMatchResult {
  byPlate: Map<string, WebCatalogVehicle>;
  tipo: Map<string, WebMatchTipo>;
  /** Unidades con varias publicaciones posibles muy parecidas: no se les asignan fotos solas (hay que elegir). */
  dudosas: Map<string, WebCatalogVehicle[]>;
  unmatched: WebCatalogVehicle[];
}

function similarity(v: Vehicle, w: WebCatalogVehicle): number | null {
  if (normBrand(v.marca) !== normBrand(w.brand)) return null;
  const vm = normTxt(v.modelo);
  const wm = normTxt(w.model);
  // "C 3" = "C3", "Eco Sport" = "ECOSPORT", "Wr-V" = "WR-V": se comparan también sin espacios
  const vmc = vm.replace(/ /g, '');
  const wmc = wm.replace(/ /g, '');
  if (!(vm === wm || vm.startsWith(`${wm} `) || wm.startsWith(`${vm} `) || vm.includes(wm) || wm.includes(vm) || (wmc.length >= 2 && (vmc === wmc || vmc.startsWith(wmc) || wmc.startsWith(vmc))))) return null;
  if (w.year && v.anio && Number(w.year) !== Number(v.anio)) return null;
  let score = (vm === wm || vmc === wmc ? 10 : 5) + (v.estado === 'Disponible' || v.estado === 'Reservado' ? 15 : 0);
  const vkm = typeof v.kilometraje === 'number' ? v.kilometraje : null;
  if (vkm !== null && typeof w.km === 'number' && w.km > 0) {
    const diff = Math.abs(vkm - w.km);
    if (diff > Math.max(5000, vkm * 0.08)) return null;
    score += 20 - Math.min(20, diff / 500);
  }
  if (v.precio && w.precioPublicadoWeb) {
    const rel = Math.abs(v.precio - w.precioPublicadoWeb) / v.precio;
    if (rel > 0.25) return null;
    score += 10 - Math.min(10, rel * 100);
  }
  const words = normTxt(w.version).split(' ').filter((x) => x.length > 1);
  const vver = normTxt(v.version);
  score += words.filter((x) => vver.includes(x)).length;
  return score;
}

/**
 * Relaciona las publicaciones de la web con el stock. La web no informa patentes, así que se compara
 * marca, modelo, año, km y precio. Si hay varias unidades casi iguales (ej. siete Virtus 2025 al mismo precio)
 * NO se adivina: la unidad queda "dudosa" y se elige a mano mirando la patente en la foto.
 */
export function matchWebCatalog(vehicles: Vehicle[], c: WebCatalog | null, manual: WebLink[] = []): WebMatchResult {
  const byPlate = new Map<string, WebCatalogVehicle>();
  const tipo = new Map<string, WebMatchTipo>();
  const dudosas = new Map<string, WebCatalogVehicle[]>();
  if (!c) return { byPlate, tipo, dudosas, unmatched: [] };
  const web = Object.values(c.vehicles) as WebCatalogVehicle[];
  const webByKey = new Map(web.map((w) => [webKeyOf(w), w]));
  const stockByPlate = new Map(vehicles.map((v) => [normalizePatent(v.patente), v]));
  const usedWeb = new Set<WebCatalogVehicle>();
  const blocked = new Set<string>(); // unidades marcadas "ninguna publicación es este auto"

  // 1) Patente informada por la web
  for (const w of web) {
    const p = normalizePatent(w.plate);
    if (p && stockByPlate.has(p) && !byPlate.has(p)) {
      byPlate.set(p, w);
      tipo.set(p, 'patente');
      usedWeb.add(w);
    }
  }
  // 2) Vínculos elegidos a mano
  for (const l of manual) {
    if (l.deleted || !stockByPlate.has(l.id) || byPlate.has(l.id)) continue;
    if (l.webKey === NO_WEB) {
      blocked.add(l.id);
      continue;
    }
    const w = webByKey.get(l.webKey);
    if (!w || usedWeb.has(w)) continue;
    byPlate.set(l.id, w);
    tipo.set(l.id, 'manual');
    usedWeb.add(w);
  }

  // 3) Por similitud
  type Cand = { w: WebCatalogVehicle; p: string; score: number; exact: boolean; okm: boolean };
  const cands: Cand[] = [];
  for (const w of web) {
    if (usedWeb.has(w) || w.plate) continue; // con patente que no está en el stock: es "solo web"
    for (const v of vehicles) {
      const p = normalizePatent(v.patente);
      if (byPlate.has(p) || blocked.has(p)) continue;
      const score = similarity(v, w);
      if (score === null) continue;
      const vkm = typeof v.kilometraje === 'number' ? v.kilometraje : -1;
      const wkm = typeof w.km === 'number' ? w.km : -1;
      const okm = vkm >= 0 && vkm <= 100 && wkm >= 0 && wkm <= 100;
      cands.push({ w, p, score, exact: vkm > 100 && wkm > 0 && Math.abs(vkm - wkm) <= 100, okm });
    }
  }
  const byWeb = new Map<WebCatalogVehicle, Cand[]>();
  const byStock = new Map<string, Cand[]>();
  for (const cnd of cands) {
    byWeb.set(cnd.w, [...(byWeb.get(cnd.w) || []), cnd]);
    byStock.set(cnd.p, [...(byStock.get(cnd.p) || []), cnd]);
  }
  // Es seguro si ninguna otra unidad compite por esa publicación ni otra publicación por esa unidad
  // - 0 km: cualquier publicación igual sirve (no hay patente que mostrar)
  // - mismos km exactos y nadie más con esos km: es esa
  // - si no, tiene que ganar con margen
  const rivals = (cnd: Cand) => [
    ...(byWeb.get(cnd.w) || []).filter((o) => o.p !== cnd.p && !byPlate.has(o.p)),
    ...(byStock.get(cnd.p) || []).filter((o) => o.w !== cnd.w && !usedWeb.has(o.w)),
  ];
  const clear = (cnd: Cand) => {
    if (cnd.okm) return true;
    const r = rivals(cnd);
    if (cnd.exact) return !r.some((o) => o.exact);
    return !r.some((o) => o.score >= cnd.score - AMBIGUITY_MARGIN);
  };

  cands.sort((a, b) => b.score - a.score);
  for (const cnd of cands) {
    if (byPlate.has(cnd.p) || usedWeb.has(cnd.w) || dudosas.has(cnd.p)) continue;
    if (clear(cnd)) {
      byPlate.set(cnd.p, cnd.w);
      tipo.set(cnd.p, 'aproximada');
      usedWeb.add(cnd.w);
    }
  }
  // Las que quedaron con varias opciones parecidas
  const enDuda = new Set<WebCatalogVehicle>();
  for (const [p, list] of byStock) {
    if (byPlate.has(p)) continue;
    const opts = list.filter((o) => !usedWeb.has(o.w)).sort((a, b) => b.score - a.score).map((o) => o.w);
    if (opts.length) {
      dudosas.set(p, opts);
      opts.forEach((w) => enDuda.add(w));
    }
  }
  return { byPlate, tipo, dudosas, unmatched: web.filter((w) => !usedWeb.has(w) && !enDuda.has(w)) };
}

/** Publicaciones de la web que podrían ser esta unidad (misma marca, modelo y año), para elegir a mano. */
export function webCandidatesFor(v: Vehicle, c: WebCatalog | null): WebCatalogVehicle[] {
  if (!c) return [];
  const vkm = typeof v.kilometraje === 'number' ? v.kilometraje : 0;
  return (Object.values(c.vehicles) as WebCatalogVehicle[])
    .filter((w) => {
      if (normBrand(v.marca) !== normBrand(w.brand)) return false;
      if (w.year && v.anio && Number(w.year) !== Number(v.anio)) return false;
      const vm = normTxt(v.modelo).replace(/ /g, '');
      const wm = normTxt(w.model).replace(/ /g, '');
      return !!wm && (vm.includes(wm) || wm.includes(vm));
    })
    .sort((a, b) => Math.abs((a.km || 0) - vkm) - Math.abs((b.km || 0) - vkm));
}

/** Superpone los datos de la web (fotos, link, precio publicado) al stock, sin persistir. */
export function mergeWebCatalog(vehicles: Vehicle[], c: WebCatalog | null, manual: WebLink[] = []): Vehicle[] {
  if (!c) return vehicles;
  const { byPlate, tipo, dudosas } = matchWebCatalog(vehicles, c, manual);
  return vehicles.map((v) => {
    const p = normalizePatent(v.patente);
    const w = byPlate.get(p);
    if (!w) return dudosas.has(p) ? { ...v, webMatch: { tipo: 'dudosa', key: '', opciones: dudosas.get(p)!.length } } : v;
    const local = w.fotoLocal ? `${base}${w.fotoLocal}` : undefined;
    const remote = w.fotos && w.fotos.length ? w.fotos : v.fotos || [];
    return {
      ...v,
      fotoPrincipal: local || w.fotoPrincipal || v.fotoPrincipal,
      fotos: local ? [local, ...remote.slice(1)] : remote,
      urlAutonetOriginal: w.urlAutonetOriginal || v.urlAutonetOriginal,
      precioPublicadoWeb: w.precioPublicadoWeb || v.precioPublicadoWeb,
      sincronizadoAutonetWeb: true,
      fechaSincronizacionWeb: c.generatedAt,
      descripcionWeb: w.descripcion || v.descripcionWeb,
      autonetWebId: w.autonetId || v.autonetWebId,
      webMatch: { tipo: tipo.get(p) || 'aproximada', key: webKeyOf(w) },
    };
  });
}

/** Unidades publicadas en la web que todavía no están en el stock de la app (falta importar el PDF). */
export function webOnlyVehicles(vehicles: Vehicle[], c: WebCatalog | null, manual: WebLink[] = []): Vehicle[] {
  if (!c) return [];
  return matchWebCatalog(vehicles, c, manual)
    .unmatched.filter((w) => w.brand || w.model)
    .map((w) => {
      const local = w.fotoLocal ? `${base}${w.fotoLocal}` : undefined;
      return {
        id: `WEB-${w.plate || w.key || w.autonetId}`,
        marca: w.brand || '',
        modelo: (w.model || '').toUpperCase(),
        version: (w.version || '').toUpperCase(),
        anio: w.year || 0,
        color: null,
        kilometraje: w.km ?? null,
        precio: w.precioPublicadoWeb ?? null,
        moneda: w.moneda || 'ARS',
        patente: webPatente(w),
        combustible: /DIESEL|DIÉSEL|TDI|HDI|CRDI|DCI|D-4D|\bTD\b/i.test(`${w.version} ${w.model}`) ? 'Diésel' : 'Nafta',
        caja: /\b(AT|CVT|AUTOM)/i.test(w.version || '') ? 'Automática' : 'Manual',
        traccion: /4X4|AWD/i.test(w.version || '') ? '4x4' : '4x2',
        estado: 'Disponible',
        observaciones: 'Publicada en la web de Autonet; todavía no figura en el PDF de stock.',
        fotos: local ? [local, ...(w.fotos || []).slice(1)] : w.fotos || [],
        fotoPrincipal: local || w.fotoPrincipal || '',
        urlAutonetOriginal: w.urlAutonetOriginal,
        fechaActualizacion: c.generatedAt,
        fechaIncorporacion: w.firstSeen || c.generatedAt,
        origenDato: 'autonet_web',
        sincronizadoAutonetWeb: true,
      } as Vehicle;
    });
}
