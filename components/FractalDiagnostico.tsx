'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { saveBrain, submitDiagnostico } from '@/lib/actions';
import { DX, dxKey, dxPct, dxSectionPct, type DxField, type FxData } from '@/lib/fractal';

interface Props {
  orgId: string;
  initial: FxData;
  demo?: boolean;
}

export function FractalDiagnostico({ orgId, initial, demo }: Props) {
  const router = useRouter();
  const [data, setData] = useState<FxData>(initial);
  const [idx, setIdx] = useState(() => Math.max(0, DX.findIndex((s) => dxSectionPct(initial, s) < 100)));
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const pending = useRef<FxData>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = async () => {
    const patch = pending.current;
    pending.current = {};
    if (!Object.keys(patch).length || demo) return;
    setStatus('saving');
    try {
      await saveBrain(orgId, patch);
      setStatus('saved');
    } catch {
      pending.current = { ...patch, ...pending.current };
      setStatus('error');
    }
  };

  const change = (key: string, value: string, now = false) => {
    setData((d) => ({ ...d, [key]: value }));
    pending.current[key] = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, now ? 50 : 900);
  };

  useEffect(() => {
    const onLeave = () => { if (Object.keys(pending.current).length) void flush(); };
    window.addEventListener('beforeunload', onLeave);
    return () => { window.removeEventListener('beforeunload', onLeave); onLeave(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const section = DX[idx];
  const last = idx === DX.length - 1;
  const total = dxPct(data);

  const go = async (n: number) => {
    setError('');
    await flush();
    setIdx(n);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const send = async () => {
    setError('');
    setSending(true);
    await flush();
    const r = await submitDiagnostico(orgId);
    setSending(false);
    if (!r.ok) return setError(r.error ?? 'No se pudo enviar.');
    router.refresh();
  };

  const field = (f: DxField) => {
    const key = dxKey(section.k, f.k);
    const v = data[key] ?? '';
    if (f.type === 'scale') {
      return (
        <div className="fx-scale" role="radiogroup" aria-label={f.label}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={v === String(n)} className={`chip${v === String(n) ? ' on' : ''}`} onClick={() => change(key, String(n), true)}>{n}</button>
          ))}
        </div>
      );
    }
    if (f.type === 'select') {
      return (
        <div className="chips">
          {f.options!.map((o) => (
            <button key={o} type="button" aria-pressed={v === o} className={`chip${v === o ? ' on' : ''}`} onClick={() => change(key, o, true)}>{o}</button>
          ))}
        </div>
      );
    }
    if (f.type === 'multi') {
      const set = new Set(v ? v.split('|') : []);
      return (
        <div className="chips">
          {f.options!.map((o) => (
            <button key={o} type="button" aria-pressed={set.has(o)} className={`chip${set.has(o) ? ' on' : ''}`}
              onClick={() => { const s = new Set(set); if (s.has(o)) s.delete(o); else s.add(o); change(key, [...s].join('|'), true); }}>{o}</button>
          ))}
        </div>
      );
    }
    if (f.type === 'short') return <input className="input" value={v} onChange={(e) => change(key, e.target.value)} />;
    return <textarea className="textarea" value={v} onChange={(e) => change(key, e.target.value)} />;
  };

  return (
    <div className="fx-wrap">
      <div className="row between fx-progress">
        <span className="muted small">Sección {idx + 1} de {DX.length} · {total}% completo</span>
        <span className="muted small" aria-live="polite">{status === 'saving' ? 'Guardando…' : status === 'saved' ? 'Guardado' : status === 'error' ? 'No se pudo guardar' : ''}</span>
      </div>
      <ol className="fx-steps" aria-label="Secciones del diagnóstico">
        {DX.map((s, i) => {
          const p = dxSectionPct(data, s);
          return (
            <li key={s.k} className={p === 100 ? 'done' : i === idx ? 'now' : ''} style={{ ['--p' as string]: `${p}%` }}>
              <button type="button" className="linklike" onClick={() => go(i)}><i /><span>{s.title}</span></button>
            </li>
          );
        })}
      </ol>

      <section className="panel panel-pad fx-card">
        <h2 className="fx-title">{section.title}</h2>
        <p className="fx-lead">{section.intro}</p>
        <div className="stack" style={{ gap: 22, marginTop: 20 }}>
          {section.fields.map((f) => (
            <div key={f.k} className="brain-field">
              {f.type === 'scale' && <span className="fx-kicker">{f.help}</span>}
              <span className="brain-label">{f.label}{f.optional ? ' (opcional)' : ''}</span>
              {f.type !== 'scale' && f.help && <span className="muted small">{f.help}</span>}
              {field(f)}
            </div>
          ))}
        </div>

        {error && <p className="fx-error" role="alert">{error}</p>}

        <div className="row between" style={{ marginTop: 26 }}>
          {idx > 0 ? <button className="btn ghost" onClick={() => go(idx - 1)}>Atrás</button> : <span />}
          {last ? (
            <button className="btn brand" onClick={send} disabled={sending}>{sending ? 'Enviando…' : 'Enviar mi diagnóstico'}</button>
          ) : (
            <button className="btn primary" onClick={() => go(idx + 1)}>Guardar y seguir</button>
          )}
        </div>
      </section>
    </div>
  );
}
