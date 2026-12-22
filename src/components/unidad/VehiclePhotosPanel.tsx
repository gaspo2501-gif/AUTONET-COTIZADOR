import React from 'react';
import { ExternalLink, Link2, Unlink, ChevronLeft, ChevronRight, Camera, Send, AlertTriangle, Check } from 'lucide-react';
import { webCatalogService, webCandidatesFor, webKeyOf, webLinkService, NO_WEB, WebCatalogVehicle } from '../../services/webCatalogService';
import { PhotoSharePanel } from './PhotoSharePanel';
import { fullSizePhoto, thumbPhoto } from '../../services/photoShare';
import { Vehicle } from '../../types/stock';
import { peritajeService, peritajeCandidates, peritajePhotoUrl, PeritajeRecord, NO_PERITAJE } from '../../services/peritajeService';
import { normalizePatent } from '../../utils/vehicleIdentity';

/**
 * FOTOS DE LA UNIDAD en la ficha: las de la web o, si no tiene, las del peritaje del CRM.
 * Cada foto se puede abrir aparte para guardarla o mandarla al cliente.
 * Si no se encontró el peritaje (por ejemplo, la patente está mal tipeada en la lista), se vincula a mano.
 */
export const VehiclePhotosPanel: React.FC<{ vehicle: Vehicle }> = ({ vehicle }) => {
  const fotos = (vehicle.fotos && vehicle.fotos.length ? vehicle.fotos : vehicle.fotoPrincipal ? [vehicle.fotoPrincipal] : []).filter(Boolean);
  const [idx, setIdx] = React.useState(0);
  const [picking, setPicking] = React.useState(false);
  const [sharing, setSharing] = React.useState(false);
  const [pickingWeb, setPickingWeb] = React.useState(false);
  const [catalog, setCatalog] = React.useState(() => webCatalogService.get());
  React.useEffect(() => webCatalogService.subscribe(setCatalog), []);
  const [webLinks, setWebLinks] = React.useState(() => webLinkService.getAll());
  React.useEffect(() => webLinkService.subscribe(setWebLinks), []);
  const wm = vehicle.webMatch;
  const webCands = React.useMemo(() => (pickingWeb ? webCandidatesFor(vehicle, catalog) : []), [pickingWeb, vehicle, catalog]);
  const plate = normalizePatent(vehicle.patente);
  const takenBy = (w: WebCatalogVehicle) => webLinks.find((l) => !l.deleted && l.webKey === webKeyOf(w) && l.id !== plate)?.id;
  const linkWeb = (key: string | null) => {
    webLinkService.set(vehicle.patente, key);
    setPickingWeb(false);
  };
  const [peritajes, setPeritajes] = React.useState<PeritajeRecord[]>(() => peritajeService.getAll());
  React.useEffect(() => peritajeService.subscribe(setPeritajes), []);
  React.useEffect(() => setIdx(0), [vehicle.patente, fotos.length]);

  const fromPeritaje = vehicle.origenFotos === 'peritaje';
  const per = vehicle.peritaje;
  const candidates = React.useMemo(() => (picking ? peritajeCandidates(vehicle, peritajes) : []), [picking, vehicle, peritajes]);
  const current = fotos[Math.min(idx, fotos.length - 1)];

  const link = (p: PeritajeRecord | null | typeof NO_PERITAJE) => {
    peritajeService.setLink(vehicle.patente, p === NO_PERITAJE ? NO_PERITAJE : p ? p.id : null);
    setPicking(false);
  };

  return (
    <section className="space-y-2">
      {fotos.length > 0 ? (
        <>
          <div className={`relative rounded-xl overflow-hidden bg-slate-100 ${fromPeritaje ? 'aspect-[4/3] sm:aspect-[16/10]' : 'aspect-[2/1]'}`}>
            {fromPeritaje ? (
              <>
                {/* Foto vertical del peritaje: entera, sobre un fondo desenfocado de la misma foto */}
                <img src={current} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-70" />
                <img src={current} alt={`${vehicle.marca} ${vehicle.modelo}`} className="absolute inset-0 w-full h-full object-contain" />
              </>
            ) : (
              <img src={current} alt={`${vehicle.marca} ${vehicle.modelo}`} className="absolute inset-0 w-full h-full object-cover" />
            )}
            {fotos.length > 1 && (
              <>
                <button type="button" onClick={() => setIdx((i) => (i - 1 + fotos.length) % fotos.length)} className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full on-photo flex items-center justify-center shadow-sm" aria-label="Foto anterior">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button type="button" onClick={() => setIdx((i) => (i + 1) % fotos.length)} className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full on-photo flex items-center justify-center shadow-sm" aria-label="Foto siguiente">
                  <ChevronRight className="w-4 h-4" />
                </button>
                <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-slate-900/70 text-white text-[11px] font-semibold tabular">
                  {Math.min(idx, fotos.length - 1) + 1} / {fotos.length}
                </span>
              </>
            )}
            {fromPeritaje && <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-slate-900/70 text-white text-[10.5px] font-semibold tracking-wide">PERITAJE</span>}
          </div>
          {fotos.length > 1 && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {fotos.map((f, i) => (
                <button key={f} type="button" onClick={() => setIdx(i)} className={`shrink-0 w-16 h-11 rounded-md overflow-hidden border-2 ${i === idx ? 'border-brand-600' : 'border-transparent opacity-80 hover:opacity-100'}`}>
                  <img src={thumbPhoto(f)} alt="" loading="lazy" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-center text-[13px] text-slate-500 flex flex-col items-center gap-1">
          <Camera className="w-5 h-5 text-slate-400" />
          Esta unidad no tiene fotos en la web ni un peritaje encontrado con su patente.
        </div>
      )}

      {wm?.tipo === 'dudosa' && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-[12.5px] text-amber-900 flex flex-wrap items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span className="flex-1 min-w-[200px]">
            En la web hay {wm.opciones === 1 ? 'una publicación' : `${wm.opciones} publicaciones`} de {vehicle.modelo} {vehicle.anio} muy parecida{wm.opciones === 1 ? '' : 's'} a esta unidad y no puedo saber cuál es. Mirá la patente en la foto y elegí la correcta.
          </span>
          <button type="button" id="web-elegir" onClick={() => setPickingWeb((x) => !x)} className="btn btn-secondary h-8 text-[12.5px]">
            Elegir fotos de la web
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12.5px] text-slate-500">
        <span className="flex-1 min-w-[180px]">
          {fotos.length === 0
            ? peritajes.length
              ? '¿La patente puede estar mal escrita en la lista? Buscá el peritaje y vinculalo.'
              : 'Todavía no importaste las fotos de peritaje (Configuración).'
            : fromPeritaje
              ? per?.tipo === 'aproximada'
                ? `Fotos del peritaje de la patente ${per.patente} (en la lista figura ${normalizePatent(vehicle.patente)}): revisá que sea el mismo auto.`
                : per?.tipo === 'manual'
                  ? `Fotos del peritaje ${per.patente}, vinculado a mano.`
                  : 'Fotos del peritaje del CRM: la unidad todavía no tiene fotos en la web.'
              : wm?.tipo === 'manual'
                ? 'Fotos de la web de Autonet (publicación elegida a mano).'
                : 'Fotos de la web de Autonet.'}
        </span>
        {current && (
          <a href={fullSizePhoto(current)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline">
            Abrir foto <ExternalLink className="w-3 h-3" />
          </a>
        )}
        {fotos.length > 0 && (
          <button type="button" id="fotos-whatsapp" onClick={() => setSharing((x) => !x)} className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline">
            <Send className="w-3.5 h-3.5" /> Enviar fotos por WhatsApp
          </button>
        )}
        {!fromPeritaje && fotos.length > 0 && wm && wm.tipo !== 'dudosa' && wm.tipo !== 'patente' && (
          <button type="button" id="web-no-es" onClick={() => setPickingWeb((x) => !x)} className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:underline">
            <Unlink className="w-3.5 h-3.5" /> {wm.tipo === 'manual' ? 'Cambiar publicación' : 'No es este auto'}
          </button>
        )}
        {peritajes.length > 0 && !fotos.length && (
          <button type="button" onClick={() => setPicking((p) => !p)} className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline">
            <Link2 className="w-3.5 h-3.5" /> Vincular peritaje
          </button>
        )}
        {fromPeritaje && per && per.tipo !== 'exacta' && (
          <>
            <button type="button" onClick={() => setPicking((p) => !p)} className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline">
              <Link2 className="w-3.5 h-3.5" /> Cambiar
            </button>
            {per.tipo === 'aproximada' && (
              <button type="button" onClick={() => link(NO_PERITAJE)} className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:underline">
                <Unlink className="w-3.5 h-3.5" /> No es este auto
              </button>
            )}
            {per.tipo === 'manual' && (
              <button type="button" onClick={() => link(null)} className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:underline">
                <Unlink className="w-3.5 h-3.5" /> Desvincular
              </button>
            )}
          </>
        )}
      </div>

      {pickingWeb && (
        <div className="rounded-xl border border-slate-200 p-2 space-y-1.5">
          <p className="px-1 text-[12px] text-slate-500">Publicaciones de la web de {vehicle.marca} {vehicle.modelo} {vehicle.anio}. Abrí la foto para ver la patente.</p>
          {webCands.length === 0 && <p className="text-[12.5px] text-slate-500 px-1 py-2">No hay publicaciones parecidas en la web.</p>}
          {webCands.map((w) => {
            const key = webKeyOf(w);
            const foto = (w.fotos && w.fotos[0]) || w.fotoPrincipal || '';
            const actual = wm?.key === key;
            const otra = takenBy(w);
            return (
              <div key={key} className={`flex items-center gap-3 p-1.5 rounded-lg ${actual ? 'bg-emerald-50' : 'hover:bg-slate-50'}`}>
                <a href={foto} target="_blank" rel="noopener noreferrer" className="shrink-0" title="Abrir foto">
                  <img src={foto} alt="" loading="lazy" className="w-32 h-20 rounded object-cover bg-slate-100" />
                </a>
                <span className="min-w-0 flex-1 text-[12.5px]">
                  <span className="block font-semibold text-slate-900 truncate">{(w.version || '').toLowerCase().startsWith((w.model || '').toLowerCase()) ? w.version : `${w.model || ''} ${w.version || ''}`}</span>
                  <span className="block text-slate-500">
                    {w.year} · {(w.km || 0).toLocaleString('es-AR')} km{w.precioPublicadoWeb ? ` · $ ${w.precioPublicadoWeb.toLocaleString('es-AR')}` : ''}
                  </span>
                  {otra && <span className="block text-amber-700">Ya elegida para {otra}</span>}
                </span>
                {actual ? (
                  <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700 pr-1"><Check className="w-3.5 h-3.5" /> Actual</span>
                ) : (
                  <button type="button" onClick={() => linkWeb(key)} className="btn btn-secondary h-8 text-[12.5px]">Es esta</button>
                )}
              </div>
            );
          })}
          <div className="flex flex-wrap gap-3 px-1 pt-1 text-[12.5px]">
            <button type="button" id="web-ninguna" onClick={() => linkWeb(NO_WEB)} className="font-semibold text-slate-600 hover:underline">Ninguna es este auto</button>
            {webLinks.some((l) => !l.deleted && l.id === plate) && (
              <button type="button" onClick={() => linkWeb(null)} className="font-semibold text-blue-600 hover:underline">Volver a automático</button>
            )}
          </div>
        </div>
      )}

      {sharing && fotos.length > 0 && <PhotoSharePanel key={vehicle.patente} vehicle={vehicle} fotos={fotos} onClose={() => setSharing(false)} />}

      {picking && (
        <div className="rounded-xl border border-slate-200 p-2 space-y-1">
          {candidates.length === 0 ? (
            <p className="text-[12.5px] text-slate-500 px-1 py-2">No encontré peritajes de {vehicle.marca} parecidos a esta unidad.</p>
          ) : (
            candidates.map((p) => (
              <button key={p.id} type="button" onClick={() => link(p)} className="w-full flex items-center gap-3 p-1.5 rounded-lg hover:bg-slate-100 text-left">
                <img src={peritajePhotoUrl(p.fotos[0], 300, 300)} alt="" loading="lazy" className="w-16 h-10 rounded object-cover bg-slate-100 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-slate-900 truncate">
                    <span className="plate mr-1.5">{p.patente}</span>
                    {p.marca} {p.modelo} {p.anio || ''}
                  </span>
                  <span className="block text-[11.5px] text-slate-500 truncate">
                    {p.version || ''}
                    {p.km ? ` · ${p.km.toLocaleString('es-AR')} km` : ''} · {p.fotos.length} foto{p.fotos.length === 1 ? '' : 's'}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </section>
  );
};
