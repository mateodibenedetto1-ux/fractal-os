import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getBrain, getDocs, getOrgBySlug } from '@/lib/data';
import { DEMO } from '@/lib/env';
import { fxState } from '@/lib/fractal';
import { FractalDiagnostico } from '@/components/FractalDiagnostico';

export const metadata = { title: 'Tu diagnóstico' };

export default async function Diagnostico({ params }: { params: Promise<{ slug: string }> }) {
  const org = await getOrgBySlug((await params).slug);
  if (org.segment !== 'fractal') notFound();
  const base = `/c/${org.slug}`;
  const data = await getBrain(org.id);
  const st = fxState(data);

  if (st.published) {
    const doc = (await getDocs(org.id)).find((d) => d.kind === 'diagnostico' && d.visible_to_client);
    return (
      <section className="panel panel-pad fx-card fx-wrap">
        <p className="fx-kicker">Tu diagnóstico</p>
        <h2 className="fx-title">{st.plan?.prioridad ?? 'Tu diagnóstico está listo.'}</h2>
        <p className="fx-lead">Tu diagnóstico y tu roadmap de 90 días ya están publicados.</p>
        <div className="row" style={{ marginTop: 18, gap: 10, flexWrap: 'wrap' }}>
          {doc && <Link className="btn brand" href={`${base}/biblioteca/${doc.id}`}>Leer mi diagnóstico</Link>}
          <Link className="btn" href={`${base}/roadmap`}>Ver mi roadmap</Link>
        </div>
      </section>
    );
  }

  if (st.submitted) {
    return (
      <section className="panel panel-pad fx-card fx-wrap">
        <p className="fx-kicker">Diagnóstico enviado</p>
        <h2 className="fx-title">Estamos preparando tu diagnóstico.</h2>
        <p className="fx-lead">En las próximas 48 horas lo recibís acá mismo, junto con tu roadmap de 90 días. Te avisamos por WhatsApp cuando esté listo.</p>
        <p className="muted small" style={{ marginTop: 14 }}>Mientras tanto, presentate en la comunidad y mirá las primeras clases.</p>
      </section>
    );
  }

  return (
    <>
      <header className="fx-head fx-wrap">
        <h1>Tu diagnóstico</h1>
        <p className="muted small">Entre 30 y 40 minutos. Se guarda solo: podés hacerlo en partes y volver cuando quieras.</p>
        {!st.onboarded && <p className="small" style={{ marginTop: 8 }}>Antes, completá tu <Link href={`${base}/bienvenida`}>bienvenida</Link>.</p>}
      </header>
      <div style={{ marginTop: 18 }}>
        <FractalDiagnostico orgId={org.id} initial={data} demo={DEMO} />
      </div>
    </>
  );
}
