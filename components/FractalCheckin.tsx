'use client';

import { useState } from 'react';
import { saveCheckin } from '@/lib/actions';

const QUESTIONS = [
  '¿Qué ejecutaste esta semana?',
  '¿Qué resultado tuviste?',
  '¿Dónde te trabaste?',
  '¿Qué números cambiaron?',
  '¿Cuál es tu prioridad para esta semana?',
];

export function FractalCheckin({ orgId, demo }: { orgId: string; demo?: boolean }) {
  const [values, setValues] = useState<string[]>(QUESTIONS.map(() => ''));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reply, setReply] = useState<string | null | undefined>(undefined);

  const send = async () => {
    setError('');
    if (values.filter((v) => v.trim()).length < 3) return setError('Completá al menos tres respuestas.');
    setBusy(true);
    const r = demo ? { ok: true, reply: null } : await saveCheckin(orgId, QUESTIONS.map((label, i) => ({ label, value: values[i] })));
    setBusy(false);
    if (!r.ok) return setError(('error' in r && r.error) || 'No se pudo guardar.');
    setReply(r.reply ?? null);
    setValues(QUESTIONS.map(() => ''));
  };

  if (reply !== undefined) {
    return (
      <section className="panel panel-pad fx-card">
        <p className="fx-kicker">Check-in enviado</p>
        <h2 className="fx-title">Listo, quedó guardado.</h2>
        {reply ? (
          <div className="prose fx-reply" style={{ whiteSpace: 'pre-wrap' }}>{reply}</div>
        ) : (
          <p className="fx-lead">Lo revisamos y lo vemos en la próxima llamada.</p>
        )}
        <p className="muted small" style={{ marginTop: 16 }}>Lo encontrás siempre en tu Biblioteca.</p>
        <button className="btn" style={{ marginTop: 16 }} onClick={() => setReply(undefined)}>Hacer otro check-in</button>
      </section>
    );
  }

  return (
    <section className="panel panel-pad fx-card">
      <div className="stack" style={{ gap: 18 }}>
        {QUESTIONS.map((q, i) => (
          <label key={q} className="brain-field">
            <span className="brain-label">{q}</span>
            <textarea className="textarea" style={{ minHeight: 84 }} value={values[i]} onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))} />
          </label>
        ))}
      </div>
      {error && <p className="fx-error" role="alert">{error}</p>}
      <div className="row between" style={{ marginTop: 22 }}>
        <span className="muted small">Te lleva 5 minutos.</span>
        <button className="btn brand" onClick={send} disabled={busy}>{busy ? 'Enviando…' : 'Enviar check-in'}</button>
      </div>
    </section>
  );
}
