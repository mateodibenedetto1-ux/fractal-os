import { notFound } from 'next/navigation';
import { getBrain, getOrgBySlug } from '@/lib/data';
import { DEMO } from '@/lib/env';
import { FX_LINKS } from '@/lib/fractal';
import { FractalWelcome } from '@/components/FractalWelcome';

export const metadata = { title: 'Bienvenida' };

export default async function Bienvenida({ params }: { params: Promise<{ slug: string }> }) {
  const org = await getOrgBySlug((await params).slug);
  if (org.segment !== 'fractal') notFound();
  const data = await getBrain(org.id);
  const links = { ...FX_LINKS, skool: org.program_url || FX_LINKS.skool };
  return <FractalWelcome orgId={org.id} name={org.contact_name || org.name} initial={data} base={`/c/${org.slug}`} links={links} demo={DEMO} />;
}
