import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDocs, getOrgBySlug } from '@/lib/data';
import { DEMO } from '@/lib/env';
import { fmtDate } from '@/lib/format';
import { FractalCheckin } from '@/components/FractalCheckin';

export const metadata = { title: 'Check-in semanal' };

export default async function Checkin({ params }: { params: Promise<{ slug: string }> }) {
  const org = await getOrgBySlug((await params).slug);
  if (org.segment !== 'fractal') notFound();
  const base = `/c/${org.slug}`;
  const past = (await getDocs(org.id)).filter((d) => d.kind === 'reporte' && d.title.startsWith('Check-in')).slice(0, 8);
  return (
    <div className="fx-wrap">
      <header className="fx-head">
        <h1>Check-in semanal</h1>
        <p className="muted small">Qué hiciste, qué resultado tuviste y dónde te trabaste. Con esto ajustamos tu próximo paso.</p>
      </header>
      <div style={{ marginTop: 18 }}>
        <FractalCheckin orgId={org.id} demo={DEMO} />
      </div>
      {past.length > 0 && (
        <>
          <h3 className="section-title" style={{ marginTop: 32 }}>Tus check-ins anteriores</h3>
          <ul className="list panel">
            {past.map((d) => (
              <li key={d.id} className="list-row">
                <Link href={`${base}/biblioteca/${d.id}`} className="grow">{d.title}</Link>
                <span className="muted small">{fmtDate(d.created_at)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
