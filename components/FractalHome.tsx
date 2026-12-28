import Link from 'next/link';
import { routeOf, type fxState } from '@/lib/fractal';

type State = ReturnType<typeof fxState>;

export function FractalHomeCard({ state, base, lastCheckin }: { state: State; base: string; lastCheckin: string | null }) {
  if (!state.onboarded) {
    return (
      <Link href={`${base}/bienvenida`} className="panel journey">
        <p className="journey-kicker">Tu primer paso</p>
        <h2 className="fx-title" style={{ marginTop: 6 }}>Completá tu bienvenida</h2>
        <p className="muted">5 minutos: tus datos, tus accesos y cómo funciona Fractal.</p>
        <span className="journey-cta">Empezar →</span>
      </Link>
    );
  }
  if (!state.submitted) {
    return (
      <Link href={`${base}/diagnostico`} className="panel journey">
        <p className="journey-kicker">Tu próximo paso</p>
        <h2 className="fx-title" style={{ marginTop: 6 }}>Hacé tu diagnóstico</h2>
        <p className="muted">Entre 30 y 40 minutos, en partes si querés. Con esto armamos tu roadmap de 90 días.</p>
        <span className="journey-cta">Ir al diagnóstico →</span>
      </Link>
    );
  }
  if (!state.published) {
    return (
      <div className="panel journey">
        <p className="journey-kicker">Diagnóstico enviado</p>
        <h2 className="fx-title" style={{ marginTop: 6 }}>Estamos preparando tu diagnóstico</h2>
        <p className="muted">En las próximas 48 horas lo recibís acá, junto con tu roadmap de 90 días.</p>
      </div>
    );
  }
  const plan = state.plan;
  const due = !lastCheckin || Date.now() - new Date(lastCheckin).getTime() > 6 * 864e5;
  return (
    <div className="panel panel-pad fx-hero">
      <p className="journey-kicker">Tu prioridad ahora</p>
      <h2 className="fx-priority">{plan?.prioridad ?? 'Tu roadmap está listo.'}</h2>
      {state.route && <p className="muted small">Ruta: {routeOf(state.route)?.title}</p>}
      {plan?.pasos?.length ? (
        <ol className="fx-next">
          {plan.pasos.slice(0, 3).map((p) => <li key={p}>{p}</li>)}
        </ol>
      ) : null}
      <div className="row" style={{ gap: 10, flexWrap: 'wrap', marginTop: 16 }}>
        <Link className={`btn${due ? ' brand' : ''}`} href={`${base}/checkin`}>{due ? 'Hacer el check-in de esta semana' : 'Check-in semanal'}</Link>
        <Link className="btn" href={`${base}/diagnostico`}>Mi diagnóstico</Link>
      </div>
    </div>
  );
}
