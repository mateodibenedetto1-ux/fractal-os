'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { publishDiagnosticoAction, regenerateDiagnostico, saveDiagnosticoDraft } from '@/lib/actions';
import { ROUTES, type DxPlan } from '@/lib/fractal';

interface Props {
  orgId: string;
  plan: DxPlan | null;
  status: string;
  submitted: boolean;
  error?: string;
}

export function FractalDxAdmin({ orgId, plan, status, submitted, error }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<'' | 'save' | 'publish' | 'regen'>('');
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState(() => ({
    ruta: plan?.ruta ?? '',
    prioridad: plan?.prioridad ?? '',
    situacion: plan?.situacion ?? '',
    cuello: plan?.cuello ?? '',
    meta_90: plan?.meta_90 ?? '',
    pasos: (plan?.pasos ?? []).join('\n'),
  }));

  const save = async () => {
    setBusy('save'); setMsg('');
    try {
      await saveDiagnosticoDraft(orgId, { ...form, pasos: form.pasos.split('\n').map((s) => s.trim()).filter(Boolean) });
      setMsg('Borrador guardado.');
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
    setBusy('');
  };

  const publish = async () => {
    if (!confirm('¿Publicar el diagnóstico? El alumno lo va a ver y se crea su roadmap de 90 días.')) return;
    setBusy('publish'); setMsg('');
    await saveDiagnosticoDraft(orgId, { ...form, pasos: form.pasos.split('\n').map((s) => s.trim()).filter(Boolean) }).catch(() => undefined);
    const r = await publishDiagnosticoAction(orgId);
    setMsg(r.ok ? 'Publicado. El alumno ya ve su diagnóstico y su roadmap.' : r.error ?? 'No se pudo publicar.');
    setBusy('');
    router.refresh();
  };

  const regen = async () => {
    if (plan && !confirm('¿Volver a escribir el borrador con la IA? Se pierden los cambios que hiciste a mano.')) return;
    setBusy('regen'); setMsg('');
    const r = await regenerateDiagnostico(orgId);
    setMsg(r.ok ? 'Borrador nuevo listo.' : r.error ?? 'No se pudo generar.');
    setBusy('');
    router.refresh();
    if (r.ok) window.location.reload();
  };

  if (!submitted) return <p className="muted">El alumno todavía no envió su diagnóstico.</p>;

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <span className={`tag${status === 'publicado' ? ' ok' : status === 'error' ? ' warn' : ' brand'}`}>
          {status === 'generando' ? 'La IA está escribiendo el borrador' : status === 'borrador' ? 'Borrador para revisar' : status === 'publicado' ? 'Publicado' : status === 'error' ? 'Error al generar' : 'Sin borrador'}
        </span>
        {error && status === 'error' && <span className="muted small">{error}</span>}
      </div>

      {plan && (
        <div className="stack" style={{ gap: 14 }}>
          <label className="field">
            <span className="brain-label">Ruta</span>
            <select className="select" value={form.ruta} onChange={(e) => setForm({ ...form, ruta: e.target.value })}>
              {ROUTES.map((r) => <option key={r.k} value={r.k}>{r.title}</option>)}
            </select>
          </label>
          <label className="field"><span className="brain-label">Prioridad</span><input className="input" value={form.prioridad} onChange={(e) => setForm({ ...form, prioridad: e.target.value })} /></label>
          <label className="field"><span className="brain-label">Dónde está hoy</span><textarea className="textarea" value={form.situacion} onChange={(e) => setForm({ ...form, situacion: e.target.value })} /></label>
          <label className="field"><span className="brain-label">Cuello de botella</span><textarea className="textarea" value={form.cuello} onChange={(e) => setForm({ ...form, cuello: e.target.value })} /></label>
          <label className="field"><span className="brain-label">Norte a 90 días</span><input className="input" value={form.meta_90} onChange={(e) => setForm({ ...form, meta_90: e.target.value })} /></label>
          <label className="field"><span className="brain-label">Próximos 3 pasos (uno por línea)</span><textarea className="textarea" value={form.pasos} onChange={(e) => setForm({ ...form, pasos: e.target.value })} /></label>
          <p className="muted small">Las 12 semanas del roadmap se ven abajo, en el documento. Si cambiás la ruta, conviene volver a generar el borrador para que las semanas sigan la ruta nueva.</p>
        </div>
      )}

      {msg && <p className="small" role="status">{msg}</p>}

      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        {plan && <button className="btn" onClick={save} disabled={!!busy}>{busy === 'save' ? 'Guardando…' : 'Guardar borrador'}</button>}
        {plan && <button className="btn brand" onClick={publish} disabled={!!busy}>{busy === 'publish' ? 'Publicando…' : status === 'publicado' ? 'Volver a publicar' : 'Publicar diagnóstico'}</button>}
        <button className="btn ghost" onClick={regen} disabled={!!busy}>{busy === 'regen' ? 'Generando… (1 a 2 minutos)' : plan ? 'Volver a generar con IA' : 'Generar con IA'}</button>
      </div>
    </div>
  );
}
