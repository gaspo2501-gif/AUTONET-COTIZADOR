import React from 'react';
import { Check, Send, X, Loader2, Copy, Download, MessageCircle, Share2 } from 'lucide-react';
import { Vehicle } from '../../types/stock';
import {
  copyPhotoToClipboard,
  defaultPhotosMessage,
  downloadFiles,
  isMobileDevice,
  photosToFiles,
  sharePhotos,
  thumbPhoto,
  whatsappWebUrl,
} from '../../services/photoShare';

/**
 * ENVIAR FOTOS POR WHATSAPP: se eligen qué fotos de la unidad van y se comparten junto con un mensaje
 * (editable). Solo fotos y texto: sin links ni precios.
 */
export const PhotoSharePanel: React.FC<{ vehicle: Vehicle; fotos: string[]; onClose: () => void }> = ({ vehicle, fotos, onClose }) => {
  const [sel, setSel] = React.useState<Set<string>>(() => new Set(fotos));
  const [msg, setMsg] = React.useState(() => defaultPhotosMessage(vehicle));
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const mobile = React.useMemo(() => isMobileDevice(), []);
  const [tel, setTel] = React.useState('');
  const [copyIdx, setCopyIdx] = React.useState(0);

  const toggle = (f: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(f)) n.delete(f);
      else n.add(f);
      return n;
    });
  const elegidas = fotos.filter((f) => sel.has(f));
  React.useEffect(() => setCopyIdx(0), [sel]);

  // ---- PC: WhatsApp Web ----
  const abrirChat = async () => {
    try {
      await navigator.clipboard?.writeText(msg);
    } catch {
      /* sin permiso: el mensaje igual va en el link si hay teléfono */
    }
    window.open(whatsappWebUrl(tel, msg), 'whatsapp-web');
    setStatus({
      tone: 'ok',
      text: tel.replace(/\D/g, '').length >= 8
        ? 'Se abrió el chat con el mensaje escrito. Ahora pasale las fotos (copiar y pegar, o arrastrar).'
        : 'Se abrió WhatsApp Web y el mensaje quedó copiado: buscá el chat del cliente y pegalo con Ctrl+V.',
    });
  };
  const copiarSiguiente = async () => {
    const url = elegidas[copyIdx];
    if (!url) return;
    setBusy(true);
    const ok = await copyPhotoToClipboard(url);
    setBusy(false);
    if (ok) {
      setStatus({ tone: 'ok', text: `Foto ${copyIdx + 1} copiada: en el chat de WhatsApp Web apretá Ctrl+V.${copyIdx + 1 < elegidas.length ? ' Después volvé y copiá la siguiente.' : ''}` });
      setCopyIdx((i) => i + 1);
    } else setStatus({ tone: 'warn', text: 'No pude copiar esa foto. Probá con "Descargar fotos" y arrastralas al chat.' });
  };
  const descargar = async () => {
    setBusy(true);
    try {
      const { files, failed } = await photosToFiles(vehicle, elegidas);
      await downloadFiles(files);
      setStatus({
        tone: failed ? 'warn' : 'ok',
        text: `Descargué ${files.length} foto${files.length === 1 ? '' : 's'}${failed ? ` (${failed} no se ${failed === 1 ? 'pudo' : 'pudieron'} preparar)` : ''}. Abrí la carpeta Descargas, seleccionalas todas y arrastralas al chat de WhatsApp Web.`,
      });
    } finally {
      setBusy(false);
    }
  };

  const enviar = async () => {
    if (!elegidas.length) return;
    setBusy(true);
    setStatus(null);
    try {
      const { files, failed } = await photosToFiles(vehicle, elegidas);
      if (!files.length) {
        setStatus({ tone: 'warn', text: 'No pude preparar las fotos (el sitio de origen no deja descargarlas). Abrilas con "Abrir foto" y guardalas a mano.' });
        return;
      }
      const r = await sharePhotos(files, msg);
      const extra = failed ? ` (${failed} no se ${failed === 1 ? 'pudo' : 'pudieron'} preparar)` : '';
      if (r === 'compartido') setStatus({ tone: 'ok', text: `Listo: ${files.length} foto${files.length === 1 ? '' : 's'} compartida${files.length === 1 ? '' : 's'}${extra}.` });
      else if (r === 'cancelado') setStatus(null);
      else
        setStatus({
          tone: 'ok',
          text: `Descargué ${files.length} foto${files.length === 1 ? '' : 's'} y copié el mensaje${extra}. En WhatsApp Web abrí el chat del cliente, arrastrá las fotos y pegá el mensaje (Ctrl+V).`,
        });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-3">
      <div className="flex items-center gap-2">
        <h4 className="flex-1 text-[13px] font-bold text-slate-800">Enviar fotos al cliente</h4>
        <button type="button" onClick={() => setSel(new Set(fotos))} className="text-[12px] font-semibold text-blue-600 hover:underline">
          Todas
        </button>
        <button type="button" onClick={() => setSel(new Set())} className="text-[12px] font-semibold text-blue-600 hover:underline">
          Ninguna
        </button>
        <button type="button" onClick={onClose} className="w-7 h-7 rounded-md hover:bg-slate-200/60 flex items-center justify-center text-slate-500" aria-label="Cerrar">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
        {fotos.map((f, i) => {
          const on = sel.has(f);
          return (
            <button
              key={f}
              type="button"
              id={`share-foto-${i}`}
              onClick={() => toggle(f)}
              aria-pressed={on}
              className={`relative aspect-[4/3] rounded-md overflow-hidden border-2 ${on ? 'border-emerald-600' : 'border-transparent opacity-50'}`}
            >
              <img src={thumbPhoto(f)} alt={`Foto ${i + 1}`} loading="lazy" className="w-full h-full object-cover" />
              <span className={`absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center ${on ? 'bg-emerald-600 text-white' : 'bg-white/90 border border-slate-300'}`}>
                {on && <Check className="w-3.5 h-3.5" />}
              </span>
            </button>
          );
        })}
      </div>

      <label className="block">
        <span className="block text-[12px] font-semibold text-slate-600 mb-1">Mensaje</span>
        <textarea id="share-fotos-mensaje" rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-[13.5px]" />
      </label>

      {mobile ? (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" id="share-fotos-enviar" disabled={busy || !elegidas.length} onClick={enviar} className="btn h-9 px-4 bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            Compartir {elegidas.length} foto{elegidas.length === 1 ? '' : 's'}
          </button>
          <span className="text-[11.5px] text-slate-500">Se abre "Compartir": elegí WhatsApp y el contacto.</span>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="block text-[12px] font-semibold text-slate-600 mb-1">1. Teléfono del cliente (opcional)</span>
              <input id="share-fotos-tel" value={tel} onChange={(e) => setTel(e.target.value)} placeholder="Ej. 299 5123456" inputMode="tel" className="h-9 w-44 px-3 rounded-lg border border-slate-300 bg-white text-[13.5px]" />
            </label>
            <button type="button" id="share-fotos-chat" onClick={abrirChat} className="btn h-9 px-4 bg-emerald-600 hover:bg-emerald-700 text-white">
              <MessageCircle className="w-4 h-4" /> Abrir chat en WhatsApp Web
            </button>
          </div>
          <div>
            <span className="block text-[12px] font-semibold text-slate-600 mb-1">2. Pasale las fotos ({elegidas.length})</span>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" id="share-fotos-copiar" disabled={busy || !elegidas.length || copyIdx >= elegidas.length} onClick={copiarSiguiente} className="btn btn-secondary h-9 disabled:opacity-50">
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Copy className="w-4 h-4" />}
                {copyIdx >= elegidas.length && elegidas.length ? 'Todas copiadas' : `Copiar foto ${Math.min(copyIdx + 1, elegidas.length)} de ${elegidas.length}`}
              </button>
              <button type="button" id="share-fotos-descargar" disabled={busy || !elegidas.length} onClick={descargar} className="btn btn-secondary h-9 disabled:opacity-50">
                <Download className="w-4 h-4" /> Descargar fotos
              </button>
              <button type="button" id="share-fotos-enviar" disabled={busy || !elegidas.length} onClick={enviar} className="text-[12px] font-semibold text-slate-500 hover:text-slate-700 hover:underline inline-flex items-center gap-1" title="Menú Compartir de Windows (app de WhatsApp de escritorio)">
                <Share2 className="w-3.5 h-3.5" /> Otra app
              </button>
            </div>
            <p className="mt-1 text-[11.5px] text-slate-500">Copiar: cada foto se pega con Ctrl+V en el chat. Descargar: quedan en Descargas para arrastrarlas todas juntas.</p>
          </div>
        </div>
      )}
      {status && <p className={`text-[12.5px] ${status.tone === 'ok' ? 'text-emerald-700' : 'text-amber-700'}`}>{status.text}</p>}
    </div>
  );
};
