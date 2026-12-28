'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { completeOnboarding } from '@/lib/actions';
import { AGREEMENTS, ONB_FIELDS, type FxData } from '@/lib/fractal';

interface Props {
  orgId: string;
  name: string;
  initial: FxData;
  base: string;
  links: { skool: string; discord: string; calls: string; video: string };
  demo?: boolean;
}

const STEPS = ['Bienvenida', 'Tus datos', 'Cómo funciona', 'Acuerdos', 'Tus accesos'];

function embed(url: string) {
  const yt = url.match(/(?:youtu\.be\/|v=)([\w-]{6,})/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const loom = url.match(/loom\.com\/share\/([\w-]+)/);
  if (loom) return `https://www.loom.com/embed/${loom[1]}`;
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;
  return null;
}

export function FractalWelcome({ orgId, name, initial, base, links, demo }: Props) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FxData>(() => Object.fromEntries(ONB_FIELDS.map((f) => [`onb.${f.k}`, initial[`onb.${f.k}`] ?? (f.k === 'nombre' ? name : '')])));
  const [agreed, setAgreed] = useState<boolean[]>(AGREEMENTS.map(() => false));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const next = async () => {
    setError('');
    if (step === 1) {
      const miss = ONB_FIELDS.find((f) => f.required && !form[`onb.${f.k}`]?.trim());
      if (miss) return setError(`Completá "${miss.label}".`);
    }
    if (step === 3) {
      if (agreed.some((a) => !a)) return setError('Marcá los cuatro acuerdos para seguir.');
      setBusy(true);
      try {
        if (!demo) await completeOnboarding(orgId, form);
      } catch {
        setBusy(false);
        return setError('No se pudo guardar. Probá de nuevo.');
      }
      setBusy(false);
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const video = links.video ? embed(links.video) : null;

  return (
    <div className="fx-wrap">
      <ol className="fx-steps" aria-label="Pasos de la bienvenida">
        {STEPS.map((s, i) => (
          <li key={s} className={i < step ? 'done' : i === step ? 'now' : ''}><i /><span>{s}</span></li>
        ))}
      </ol>

      <section className="panel panel-pad fx-card">
        {step === 0 && (
          <>
            <p className="fx-kicker">Paso 1 de 5</p>
            <h2 className="fx-title">Bienvenido a Fractal, {(form['onb.nombre'] || name).split(' ')[0]}.</h2>
            <p className="fx-lead">Ya sos parte. En los próximos minutos dejamos listos tus datos y tus accesos. Después hacés tu diagnóstico, que es lo más importante del arranque: con eso armamos tu roadmap de 90 días.</p>
            {video ? (
              <div className="fx-video"><iframe src={video} title="Bienvenida de Mateo y Lore" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen /></div>
            ) : links.video ? (
              <a className="btn" href={links.video} target="_blank" rel="noopener noreferrer">Ver el video de bienvenida</a>
            ) : null}
          </>
        )}

        {step === 1 && (
          <>
            <p className="fx-kicker">Paso 2 de 5</p>
            <h2 className="fx-title">Tus datos</h2>
            <p className="fx-lead">Lo justo para poder acompañarte.</p>
            <div className="stack" style={{ gap: 14, marginTop: 18 }}>
              {ONB_FIELDS.map((f) => (
                <label key={f.k} className="field">
                  <span className="brain-label">{f.label}{f.required ? '' : ' (opcional)'}</span>
                  {f.help && <span className="muted small">{f.help}</span>}
                  <input className="input" value={form[`onb.${f.k}`] ?? ''} onChange={(e) => setForm({ ...form, [`onb.${f.k}`]: e.target.value })} />
                </label>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <p className="fx-kicker">Paso 3 de 5</p>
            <h2 className="fx-title">Cómo funciona Fractal</h2>
            <ol className="fx-how">
              <li><b>Hacés tu diagnóstico</b><span>Entre 30 y 40 minutos, y lo podés hacer en partes.</span></li>
              <li><b>Recibís tu diagnóstico y tu roadmap</b><span>Tu cuello de botella, tu prioridad y tus próximos 90 días, acá en la plataforma.</span></li>
              <li><b>Implementás</b><span>Con las clases, las 3 llamadas grupales por semana y la comunidad.</span></li>
              <li><b>Hacés tu check-in semanal</b><span>Qué hiciste, qué resultado tuviste y dónde te trabaste. Con eso ajustamos.</span></li>
            </ol>
          </>
        )}

        {step === 3 && (
          <>
            <p className="fx-kicker">Paso 4 de 5</p>
            <h2 className="fx-title">Nuestros acuerdos</h2>
            <p className="fx-lead">Fractal funciona cuando hay implementación. Esto es lo que te pedimos:</p>
            <div className="stack" style={{ gap: 12, marginTop: 18 }}>
              {AGREEMENTS.map((a, i) => (
                <label key={a} className="row fx-agree">
                  <input type="checkbox" className="check" checked={agreed[i]} onChange={(e) => setAgreed(agreed.map((x, j) => (j === i ? e.target.checked : x)))} />
                  <span>{a}</span>
                </label>
              ))}
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <p className="fx-kicker">Paso 5 de 5</p>
            <h2 className="fx-title">Tus accesos</h2>
            <p className="fx-lead">Tu primer paso es tu diagnóstico. Te lleva entre 30 y 40 minutos y podés hacerlo en partes. Con eso armamos tu roadmap.</p>
            <div className="links-grid" style={{ marginTop: 18 }}>
              {links.skool && <a className="panel link-card" href={links.skool} target="_blank" rel="noopener noreferrer"><b>Clases en Skool</b><span className="muted small">Tus clases grabadas.</span></a>}
              {links.discord && <a className="panel link-card" href={links.discord} target="_blank" rel="noopener noreferrer"><b>Comunidad en Discord</b><span className="muted small">Presentate y compartí tus avances.</span></a>}
              {links.calls && <a className="panel link-card" href={links.calls} target="_blank" rel="noopener noreferrer"><b>Llamadas grupales</b><span className="muted small">3 por semana. Agregalas a tu calendario.</span></a>}
            </div>
          </>
        )}

        {error && <p className="fx-error" role="alert">{error}</p>}

        <div className="row between" style={{ marginTop: 24 }}>
          {step > 0 && step < 4 ? <button className="btn ghost" onClick={() => { setError(''); setStep(step - 1); }}>Atrás</button> : <span />}
          {step < 4 ? (
            <button className="btn primary" onClick={next} disabled={busy}>{busy ? 'Guardando…' : step === 0 ? 'Empezar' : 'Seguir'}</button>
          ) : (
            <button className="btn brand" onClick={() => router.push(`${base}/diagnostico`)}>Hacer mi diagnóstico</button>
          )}
        </div>
      </section>
    </div>
  );
}
