import React from 'react';
import { Camera, Upload, ClipboardCopy } from 'lucide-react';
import { normalizePatent } from '../../utils/vehicleIdentity';
import { Vehicle } from '../../types/stock';
import { peritajeService } from '../../services/peritajeService';
import { isActiveVehicle } from '../../utils/stockSelectors';

/** AJUSTES › Fotos de peritaje: importar el archivo armado desde el CRM y ver cuántas unidades quedan con foto. */
export const PeritajePhotosCard: React.FC<{ vehicles: Vehicle[]; onToast: (t: string, type?: 'success' | 'info' | 'warn') => void }> = ({ vehicles, onToast }) => {
  const [count, setCount] = React.useState(() => peritajeService.getAll().length);
  const [last, setLast] = React.useState(() => peritajeService.lastImport());
  React.useEffect(() => peritajeService.subscribe((l) => setCount(l.length)), []);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const stats = React.useMemo(() => {
    const activos = vehicles.filter(isActiveVehicle);
    const web = activos.filter((v) => v.origenFotos !== 'peritaje' && (v.fotoPrincipal || v.fotos?.length)).length;
    const peri = activos.filter((v) => v.origenFotos === 'peritaje');
    const aprox = peri.filter((v) => v.peritaje?.tipo === 'aproximada').length;
    return { activos: activos.length, web, peritaje: peri.length, aprox, sinFoto: activos.length - web - peri.length };
  }, [vehicles]);

  // Pedido para Claude: patentes del stock que usan fotos de peritaje (para completarles TODAS las fotos)
  // y las que siguen sin ninguna foto (para buscarles el peritaje).
  const copyRequest = async () => {
    const activos = vehicles.filter(isActiveVehicle);
    const conPeritaje = activos.filter((v) => v.origenFotos === 'peritaje' && v.peritaje).map((v) => v.peritaje!.patente);
    const sinFoto = activos.filter((v) => !v.fotoPrincipal && !v.fotos?.length).map((v) => `${normalizePatent(v.patente)} (${v.marca} ${v.modelo} ${v.anio})`);
    const text = [
      'Actualizá el archivo de peritajes del cotizador.',
      conPeritaje.length ? `Completá todas las fotos de estos peritajes: ${[...new Set(conPeritaje)].join(', ')}.` : '',
      sinFoto.length ? `Buscá el peritaje de estas unidades sin foto: ${sinFoto.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      onToast('Pedido copiado: pegalo en el chat con Claude.', 'success');
    } catch {
      window.prompt('Copiá este texto y pegalo en el chat con Claude:', text);
    }
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const r = peritajeService.importJson(await f.text());
      setLast(peritajeService.lastImport());
      onToast(`Peritajes importados: ${r.nuevos} nuevos, ${r.actualizados} actualizados (${r.total} en total).`, 'success');
    } catch (err) {
      onToast(`No se pudo leer el archivo: ${err instanceof Error ? err.message : 'formato desconocido'}`, 'warn');
    }
  };

  const fmt = (iso: string) => new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  return (
    <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
      <h2 className="text-[15px] font-bold text-slate-900 inline-flex items-center gap-2">
        <span className="text-slate-400">
          <Camera className="w-4 h-4" />
        </span>
        Fotos de peritaje
      </h2>
      <p className="text-[13px] text-slate-500 mt-0.5 mb-4">
        Si una unidad no tiene fotos en la web, se muestran las del peritaje del CRM. Se relacionan solas por patente cada vez que cargás una lista nueva, aunque la patente tenga un error de tipeo (se avisa en la ficha). Para actualizarlas, copiá el pedido, pegáselo a Claude e importá el archivo que te pasa. El cotizador te lo recuerda cada semana.
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
        <Stat label="En stock con foto web" value={stats.web} />
        <Stat label="Con foto de peritaje" value={stats.peritaje} hint={stats.aprox ? `${stats.aprox} por patente parecida` : undefined} />
        <Stat label="Sin ninguna foto" value={stats.sinFoto} warn={stats.sinFoto > 0} />
        <Stat label="Peritajes guardados" value={count} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="text-[13px] text-slate-600 flex-1 min-w-[200px]">{last ? `Última importación: ${fmt(last)}` : 'Todavía no importaste peritajes.'}</div>
        <button type="button" id="btn-copy-peritaje-request" onClick={copyRequest} className="btn btn-secondary" title="Copia un mensaje para pedirle a Claude el archivo actualizado">
          <ClipboardCopy className="w-4 h-4" /> Copiar pedido para Claude
        </button>
        <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onFile} />
        <button type="button" id="btn-import-peritajes" onClick={() => fileRef.current?.click()} className="btn btn-secondary">
          <Upload className="w-4 h-4" /> Importar archivo de peritajes
        </button>
      </div>
    </section>
  );
};

const Stat: React.FC<{ label: string; value: number; hint?: string; warn?: boolean }> = ({ label, value, hint, warn }) => (
  <div className="rounded-lg bg-slate-50 px-3 py-2.5">
    <div className={`text-[20px] font-bold tabular ${warn ? 'text-amber-700' : 'text-slate-900'}`}>{value}</div>
    <div className="text-[11.5px] text-slate-500 leading-tight">{label}</div>
    {hint && <div className="text-[11px] text-slate-400 mt-0.5">{hint}</div>}
  </div>
);
