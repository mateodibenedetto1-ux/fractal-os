import { notFound } from 'next/navigation';
import { getBrain, getDocs, getOrgBySlug, requireStaff } from '@/lib/data';
import { renderMarkdown } from '@/lib/md';
import { dxMarkdown, dxPct, fxState, routeOf, scores, suggestRoute } from '@/lib/fractal';
import { FractalDxAdmin } from '@/components/FractalDxAdmin';

export const metadata = { title: 'Diagnóstico' };

export default async function PanelDiagnostico({ params }: { params: Promise<{ slug: string }> }) {
  await requireStaff();
  const org = await getOrgBySlug((await params).slug);
  if (org.segment !== 'fractal') notFound();
  const [data, docs] = await Promise.all([getBrain(org.id), getDocs(org.id)]);
  const st = fxState(data);
  const sc = scores(data);
  const sug = suggestRoute(data);
  const doc = docs.find((d) => d.kind === 'diagnostico');

  return (
    <div className="stack" style={{ gap: 18, marginTop: 18 }}>
      <section className="panel panel-pad">
        <h3 className="section-title" style={{ marginTop: 0 }}>Estado</h3>
        <p className="muted small" style={{ marginBottom: 14 }}>
          Bienvenida: {st.onboarded ? 'completa' : 'pendiente'} · Diagnóstico: {st.submitted ? 'enviado' : `${dxPct(data)}% completo`}
          {data['fx.last_checkin_at'] ? ` · Último check-in: ${new Date(data['fx.last_checkin_at']).toLocaleDateString('es-AR')}` : ''}
        </p>
        <FractalDxAdmin key={data['fx.dx_generated_at'] ?? 'none'} orgId={org.id} plan={st.plan} status={st.dx} submitted={st.submitted} error={data['fx.dx_error']} />
      </section>

      {st.submitted && (
        <section className="panel panel-pad">
          <h3 className="section-title" style={{ marginTop: 0 }}>Autoauditoría</h3>
          <div className="fx-bars">
            {sc.blocks.map((b) => (
              <div key={b.k} className="fx-bar"><span>{b.label}</span><i style={{ ['--p' as string]: `${(b.avg / 5) * 100}%` }} /><b>{b.avg || '–'}</b></div>
            ))}
          </div>
          <p className="muted small" style={{ marginTop: 12 }}>
            Ruta sugerida por las reglas: <b>{routeOf(sug.route)?.title}</b> ({sug.why}){st.route && st.route !== sug.route ? ` · Ruta elegida: ${routeOf(st.route)?.title}` : ''}
          </p>
        </section>
      )}

      {doc && (
        <section className="panel panel-pad">
          <h3 className="section-title" style={{ marginTop: 0 }}>{doc.visible_to_client ? 'Lo que ve el alumno' : 'Borrador (el alumno todavía no lo ve)'}</h3>
          <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(doc.body_md) }} />
        </section>
      )}

      {st.submitted && (
        <details className="panel panel-pad">
          <summary className="brain-label" style={{ cursor: 'pointer' }}>Respuestas del diagnóstico</summary>
          <div className="prose" style={{ marginTop: 12 }} dangerouslySetInnerHTML={{ __html: renderMarkdown(dxMarkdown(data, org.name)) }} />
        </details>
      )}
    </div>
  );
}
