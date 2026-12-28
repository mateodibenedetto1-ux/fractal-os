'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { APP_URL, DEMO } from './env';
import { supabaseServer } from './supabase/server';
import { supabaseAdmin } from './supabase/admin';
import { kindFromUrl, materializeCall } from './process';
import { requireStaff, requireViewer } from './data';
import { after } from 'next/server';
import { pushActionToNotion, pushDirtyActions, syncAtlasFromNotion, syncOrgFromNotion } from './sync';
import { NOTION_DB, createRow, hasNotion, isNotionId, updateRow } from './notion';
import { asVertical } from './verticals';
import type { Org } from './types';

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === 'string' && v.trim() ? v.trim() : null;
};

const slugify = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const asSegment = (v: string | null) => (v === 'consulting' || v === 'fractal' ? v : 'b2b');

function refresh() {
  revalidatePath('/', 'layout');
}

// ---------- Cliente (portal) ----------

export async function toggleAction(id: string, done: boolean) {
  if (DEMO) return;
  await requireViewer();
  const sb = await supabaseServer();
  // El update corre con la sesión del usuario (RLS decide si puede); queda marcado para subir a Notion
  const { error } = await sb.from('action_items').update({ done, notion_dirty: true }).eq('id', id);
  if (error) throw new Error(error.message);
  // Se refleja en la base de tareas del cliente en Notion. Si falla, queda en cola y se reintenta.
  await pushActionToNotion(supabaseAdmin(), id);
  refresh();
}

export async function signOut() {
  if (!DEMO) {
    const sb = await supabaseServer();
    await sb.auth.signOut();
  }
  redirect('/login');
}

// ---------- Panel Fractal ----------

export async function createClientAccount(form: FormData) {
  const name = str(form, 'name');
  if (!name || DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  const { data: agency } = await sb.from('organizations').select('id').eq('kind', 'agency').limit(1).single();
  let slug = slugify(name);
  const { data: clash } = await sb.from('organizations').select('id').eq('slug', slug).maybeSingle();
  if (clash) slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  const domains = (str(form, 'email_domains') ?? '').split(/[,\s]+/).filter(Boolean);
  const { error } = await sb.from('organizations').insert({
    parent_id: agency?.id, kind: 'client', name, slug,
    status: str(form, 'status') ?? 'onboarding',
    segment: asSegment(str(form, 'segment')),
    vertical: asVertical(str(form, 'vertical')),
    offer: str(form, 'offer'),
    contact_name: str(form, 'contact_name'),
    contact_email: str(form, 'contact_email')?.toLowerCase() ?? null,
    email_domains: domains,
    start_date: str(form, 'start_date'),
  });
  if (error) throw new Error(error.message);
  refresh();
  redirect(`/panel/clientes/${slug}`);
}

export async function updateClientAccount(form: FormData) {
  if (DEMO) return;
  await requireStaff();
  const id = str(form, 'id')!;
  const sb = await supabaseServer();
  const month = str(form, 'program_month');
  const { error } = await sb.from('organizations').update({
    name: str(form, 'name'),
    status: str(form, 'status'),
    ...(form.has('vertical') ? { vertical: asVertical(str(form, 'vertical')) } : {}),
    ...(str(form, 'segment') ? { segment: asSegment(str(form, 'segment')) } : {}),
    offer: str(form, 'offer'),
    program_month: month ? Number(month) : null,
    start_date: str(form, 'start_date'),
    next_step: str(form, 'next_step'),
    contact_name: str(form, 'contact_name'),
    contact_email: str(form, 'contact_email')?.toLowerCase() ?? null,
    email_domains: (str(form, 'email_domains') ?? '').split(/[,\s]+/).filter(Boolean),
    drive_url: str(form, 'drive_url'),
    tracker_url: str(form, 'tracker_url'),
    program_url: str(form, 'program_url'),
    notion_url: str(form, 'notion_url'),
  }).eq('id', id);
  if (error) throw new Error(error.message);
  // Las tareas del cliente que todavía no tienen vertical toman la del cliente (el cron las sube a Notion)
  const vertical = asVertical(str(form, 'vertical'));
  if (vertical) {
    await sb.from('action_items').update({ vertical, notion_dirty: true }).is('vertical', null).is('parent_id', null).or(`org_id.eq.${id},client_org_id.eq.${id}`);
  }
  refresh();
}

export async function addAction(form: FormData) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  const orgId = str(form, 'org_id');
  const { data: created, error } = await sb.from('action_items').insert({
    org_id: orgId,
    call_id: str(form, 'call_id'),
    parent_id: str(form, 'parent_id'),
    title: str(form, 'title'),
    why: str(form, 'why'),
    area: str(form, 'area'),
    priority: str(form, 'priority'),
    owner: await ownerFor(sb, orgId, str(form, 'responsable'), str(form, 'owner')),
    responsable: str(form, 'responsable'),
    client_org_id: str(form, 'client_org_id'),
    vertical: asVertical(str(form, 'vertical')) ?? await clientVertical(sb, str(form, 'client_org_id')),
    due_date: str(form, 'due_date'),
    source: 'manual',
    notion_dirty: true,
  }).select('id').single();
  if (error) throw new Error(error.message);
  // Se crea también en la base de tareas del cliente en Notion (respaldo)
  if (created) await pushActionToNotion(supabaseAdmin(), created.id);
  refresh();
}

async function ownerFor(sb: Awaited<ReturnType<typeof supabaseServer>>, orgId: string | null, responsable: string | null, fallback: string | null) {
  if (responsable && orgId) {
    const { data } = await sb.from('organizations').select('responsables').eq('id', orgId).single();
    const side = (data?.responsables as Org['responsables'])?.find((r) => r.name === responsable)?.side;
    if (side) return side;
  }
  return fallback === 'fractal' ? 'fractal' : 'cliente';
}

async function clientVertical(sb: Awaited<ReturnType<typeof supabaseServer>>, orgId: string | null) {
  if (!orgId) return null;
  const { data } = await sb.from('organizations').select('vertical').eq('id', orgId).single();
  return asVertical(data?.vertical);
}

/** Cambia la vertical de una tarea y la refleja en Notion. */
export async function setActionVertical(id: string, vertical: string | null) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  const { error } = await sb.from('action_items').update({ vertical: asVertical(vertical), notion_dirty: true }).eq('id', id);
  if (error) throw new Error(error.message);
  await pushActionToNotion(supabaseAdmin(), id);
  refresh();
}

/** Cambia el responsable de un accionable y lo refleja en Notion. */
export async function setActionResponsable(id: string, responsable: string | null) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  const { data: a } = await sb.from('action_items').select('org_id').eq('id', id).single();
  const owner = await ownerFor(sb, a?.org_id ?? null, responsable, null);
  const { error } = await sb.from('action_items').update({ responsable, owner, notion_dirty: true }).eq('id', id);
  if (error) throw new Error(error.message);
  await pushActionToNotion(supabaseAdmin(), id);
  refresh();
}

export async function deleteAction(id: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from('action_items').delete().eq('id', id);
  refresh();
}

export async function addResource(form: FormData) {
  if (DEMO) return;
  await requireStaff();
  const url = str(form, 'url');
  if (!url) return;
  const sb = await supabaseServer();
  const { error } = await sb.from('resources').upsert({
    org_id: str(form, 'org_id'),
    title: str(form, 'title') ?? url,
    url,
    kind: str(form, 'kind') ?? kindFromUrl(url),
    description: str(form, 'description'),
  }, { onConflict: 'org_id,url' });
  if (error) throw new Error(error.message);
  refresh();
}

export async function deleteResource(id: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from('resources').delete().eq('id', id);
  refresh();
}

export async function saveDoc(form: FormData) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  const id = str(form, 'id');
  const row = {
    org_id: str(form, 'org_id'),
    title: str(form, 'title') ?? 'Sin título',
    kind: str(form, 'kind') ?? 'nota',
    body_md: (form.get('body_md') as string) ?? '',
    visible_to_client: form.get('visible_to_client') === 'on',
    updated_at: new Date().toISOString(),
  };
  const q = id ? sb.from('documents').update(row).eq('id', id) : sb.from('documents').insert(row);
  const { error } = await q;
  if (error) throw new Error(error.message);
  refresh();
}

export async function deleteDoc(id: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from('documents').delete().eq('id', id);
  refresh();
}

export async function addMilestone(form: FormData) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  const { error } = await sb.from('milestones').insert({
    org_id: str(form, 'org_id'),
    title: str(form, 'title'),
    detail: str(form, 'detail'),
    due_date: str(form, 'due_date'),
    kind: str(form, 'kind') ?? 'hito',
    status: str(form, 'status') ?? 'pendiente',
  });
  if (error) throw new Error(error.message);
  refresh();
}

export async function setMilestoneStatus(id: string, status: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from('milestones').update({ status, auto_status: false }).eq('id', id);
  refresh();
}

export async function deleteMilestone(id: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from('milestones').delete().eq('id', id);
  refresh();
}

// ---------- Llamadas ----------

/** Asigna una llamada de la bandeja a un cliente y genera accionables/resumen. Opcionalmente recuerda el dominio. */
export async function assignCall(form: FormData) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  const callId = str(form, 'call_id')!;
  const target = str(form, 'org_id');
  if (!target) return;

  // "team:daily", "team:creativity"… → reunión interna, va al equipo (org agency)
  let orgId = target;
  let teamKind: string | null = null;
  if (target.startsWith('team:')) {
    const { data: agency } = await sb.from('organizations').select('id').eq('kind', 'agency').single();
    if (!agency) throw new Error('No encontré la organización del equipo');
    orgId = agency.id;
    teamKind = target.slice(5) || 'equipo';
  }
  await sb.from('calls').update({ org_id: orgId, team_kind: teamKind }).eq('id', callId);

  if (form.get('remember') === 'on') {
    const { data: call } = await sb.from('calls').select('title, invitee_emails').eq('id', callId).single();
    const { data: org } = await sb.from('organizations').select('email_domains, team_titles').eq('id', orgId).single();
    const patch: Record<string, unknown> = {};
    if (teamKind) {
      // En el equipo se recuerda el título (ej. "daily nacho") y los emails personales, no dominios enteros
      const { titleKey } = await import('./team');
      const key = titleKey(call?.title ?? '');
      const rules = ((org?.team_titles ?? []) as { pattern: string; kind: string }[]).filter((r) => r.pattern !== key);
      if (key.length >= 4) patch.team_titles = [...rules, { pattern: key, kind: teamKind }];
      const personal = (call?.invitee_emails ?? []).map((e: string) => e.toLowerCase());
      if (personal.length) patch.email_domains = Array.from(new Set([...(org?.email_domains ?? []), ...personal]));
    } else {
      const add = (call?.invitee_emails ?? []).map((e: string) => e.split('@')[1]).filter((d: string) => d && !/gmail|hotmail|outlook|yahoo|icloud/.test(d));
      const personal = (call?.invitee_emails ?? []).filter((e: string) => /gmail|hotmail|outlook|yahoo|icloud/.test(e));
      patch.email_domains = Array.from(new Set([...(org?.email_domains ?? []), ...add, ...personal]));
    }
    if (Object.keys(patch).length) await sb.from('organizations').update(patch).eq('id', orgId);
  }
  await materializeCall(sb, callId);
  refresh();
}

export async function reprocessCall(callId: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  await materializeCall(sb, callId);
  refresh();
}

export async function deleteCall(callId: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from('calls').delete().eq('id', callId);
  refresh();
}

/** Carga manual: pegar transcript (por si una llamada no pasó por Fathom). */
export async function addManualCall(form: FormData) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  const transcript = (form.get('transcript') as string) ?? '';
  const held = str(form, 'held_at');
  const { data, error } = await sb.from('calls').insert({
    org_id: str(form, 'org_id'),
    title: str(form, 'title') ?? 'Llamada 1:1',
    held_at: held ? new Date(held).toISOString() : new Date().toISOString(),
    source: 'manual',
    share_url: str(form, 'share_url'),
    transcript,
  }).select('id').single();
  if (error || !data) throw new Error(error?.message);
  await materializeCall(sb, data.id);
  refresh();
}

// ---------- Accesos ----------

export async function inviteClientUser(form: FormData) {
  if (DEMO) return;
  await requireStaff();
  const email = str(form, 'email')?.toLowerCase();
  const orgId = str(form, 'org_id');
  const role = str(form, 'role') ?? 'client';
  if (!email || !orgId) return;
  const admin = supabaseAdmin();
  let userId: string | undefined;
  const { data: invited, error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${APP_URL}/auth/callback?next=/set-password`,
    data: { full_name: str(form, 'name') },
  });
  if (invited?.user) userId = invited.user.id;
  if (error) {
    // Ya existe: lo buscamos y solo sumamos el acceso
    const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
    userId = list.users.find((u) => u.email?.toLowerCase() === email)?.id;
    if (!userId) throw new Error(error.message);
  }
  await admin.from('memberships').upsert({ user_id: userId, org_id: orgId, role }, { onConflict: 'user_id,org_id' });
  refresh();
}

export async function updateMyName(form: FormData) {
  if (DEMO) return;
  const v = await requireViewer();
  const name = str(form, 'full_name');
  if (!name) return;
  const sb = await supabaseServer();
  await sb.from('profiles').upsert({ id: v.id, email: v.email, full_name: name });
  refresh();
}

// ---------- Integraciones ----------

export async function createConnection(form: FormData) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from('fathom_connections').insert({ label: str(form, 'label') ?? 'Equipo' });
  refresh();
}

export async function saveConnectionSecret(form: FormData) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from('fathom_connections').update({ webhook_secret: str(form, 'secret') }).eq('id', str(form, 'id')!);
  refresh();
}

export async function deleteConnection(id: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from('fathom_connections').delete().eq('id', id);
  refresh();
}

export async function resetMilestoneAuto(id: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  await sb.from('milestones').update({ auto_status: true }).eq('id', id);
  refresh();
}

// ---------- Sincronización con Notion ----------

export async function syncClientNow(orgId: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = supabaseAdmin();
  await pushDirtyActions(sb);
  const { data: org } = await sb.from('organizations').select('*').eq('id', orgId).single();
  if (org) await syncOrgFromNotion(sb, org as Org);
  refresh();
}

export async function syncAtlasNow() {
  if (DEMO) return;
  await requireStaff();
  const sb = supabaseAdmin();
  await syncAtlasFromNotion(sb);
  const { backfillTeamCalls } = await import('./process');
  await backfillTeamCalls(sb);
  refresh();
}

// ---------- Laboratorio ----------

export async function addLabEntry(form: FormData) {
  if (DEMO) return;
  const v = await requireStaff();
  const sb = await supabaseServer();
  const row = {
    title: str(form, 'title')!,
    tipo: str(form, 'tipo') ?? 'Aprendizaje',
    area: str(form, 'area'),
    prioridad: str(form, 'prioridad'),
    cliente: str(form, 'cliente'),
    responsable: str(form, 'responsable') ?? v.name,
    fecha: str(form, 'fecha') ?? new Date().toISOString().slice(0, 10),
    fuente: str(form, 'fuente'),
    notas: str(form, 'notas'),
    estado: 'Capturado',
  };
  if (!row.title) return;
  const { data, error } = await sb.from('lab_entries').insert(row).select('id').single();
  if (error) throw new Error(error.message);
  // Respaldo en el Atlas de Notion
  if (hasNotion() && data) {
    try {
      const notionId = await createRow(NOTION_DB.atlas, {
        Registro: row.title, Tipo: row.tipo, 'Área': row.area, Estado: row.estado, Prioridad: row.prioridad,
        Cliente: row.cliente, Responsable: row.responsable, Fecha: row.fecha, Fuente: row.fuente, Notas: row.notas,
      });
      await sb.from('lab_entries').update({ notion_id: notionId }).eq('id', data.id);
    } catch (e) {
      console.error('No se pudo guardar en el Atlas de Notion', e);
    }
  }
  refresh();
}

export async function setLabEstado(id: string, estado: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  const { data } = await sb.from('lab_entries').update({ estado, updated_at: new Date().toISOString() }).eq('id', id).select('notion_id').single();
  if (isNotionId(data?.notion_id)) after(() => updateRow(data!.notion_id!, { Estado: estado }).catch(() => undefined));
  refresh();
}

// ---------- Objetivos (se editan directo en Notion) ----------

export async function updateGoalActual(form: FormData) {
  if (DEMO) return;
  await requireStaff();
  const id = str(form, 'id');
  const actual = str(form, 'actual');
  if (!isNotionId(id) || actual === null) return;
  const estado = str(form, 'estado');
  await updateRow(id, { Actual: Number(actual.replace(/[^0-9.,-]/g, '').replace(',', '.')), ...(estado ? { Estado: estado } : {}) });
  revalidateTag('goals');
  revalidatePath('/panel/objetivos');
}

/** Cambia el estado de un objetivo (por ejemplo, marcar un objetivo semanal como logrado). */
export async function setGoalEstado(id: string, estado: string) {
  if (DEMO) return;
  await requireStaff();
  if (!isNotionId(id)) return;
  await updateRow(id, { Estado: estado });
  revalidateTag('goals');
  revalidatePath('/panel/objetivos');
}

export async function setRewardEstado(id: string, estado: string) {
  if (DEMO) return;
  await requireStaff();
  if (!isNotionId(id)) return;
  await updateRow(id, { Estado: estado });
  revalidateTag('goals');
  revalidatePath('/panel/objetivos');
}

/** Marca como hechos los accionables abiertos con fecha anterior a `before` y lo refleja en Notion. */
export async function closeOverdueActions(orgId: string, before: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = await supabaseServer();
  const { data } = await sb.from('action_items').update({ done: true, notion_dirty: true })
    .eq('org_id', orgId).eq('done', false).is('parent_id', null).lt('due_date', before)
    .select('id');
  after(async () => {
    const admin = supabaseAdmin();
    for (const a of data ?? []) await pushActionToNotion(admin, a.id);
  });
  refresh();
}

// ---------- Fractal Consulting: Segundo cerebro y Recorrido ----------

/** Guarda respuestas del Segundo cerebro (lo puede hacer el cliente o el equipo). */
export async function saveBrain(orgId: string, patch: Record<string, string>) {
  if (DEMO) return;
  const v = await requireViewer();
  const sb = await supabaseServer();
  // Las claves fx.* (estado del recorrido del programa Fractal) solo las escribe el servidor o el equipo
  if (!v.isStaff) patch = Object.fromEntries(Object.entries(patch).filter(([k]) => !k.startsWith('fx.')));
  const { data: cur } = await sb.from('client_brain').select('data').eq('org_id', orgId).maybeSingle();
  const data = { ...((cur?.data as Record<string, string>) ?? {}), ...patch };
  const { error } = await sb.from('client_brain').upsert({ org_id: orgId, data, updated_at: new Date().toISOString(), updated_by: v.id ?? null });
  if (error) throw new Error(error.message);
  // Las tareas "Completar …" de cada etapa se tildan solas cuando la sección llega al 80 %
  const { BRAIN, sectionPct } = await import('./brain');
  const ready = BRAIN.filter((s) => sectionPct(data, s) >= 80).map((s) => s.k);
  if (ready.length) {
    await supabaseAdmin().from('action_items').update({ done: true })
      .eq('org_id', orgId).eq('done', false).eq('source', 'recorrido').like('title', 'Completar%').in('brain_section', ready);
  }
  // Al completar el Segundo cerebro se crea el roadmap personalizado (una sola vez; después se regenera a mano)
  const { brainPct } = await import('./brain');
  const { ROADMAP_THRESHOLD, generateRoadmap } = await import('./roadmap-ai');
  if (brainPct(data) >= ROADMAP_THRESHOLD) {
    const admin = supabaseAdmin();
    const [{ data: meta }, { data: org }] = await Promise.all([
      admin.from('client_brain').select('roadmap_status').eq('org_id', orgId).single(),
      admin.from('organizations').select('segment').eq('id', orgId).single(),
    ]);
    if (org?.segment === 'consulting' && !meta?.roadmap_status) {
      await admin.from('client_brain').update({ roadmap_status: 'generando' }).eq('org_id', orgId);
      after(() => generateRoadmap(orgId).then(() => undefined));
    }
  }
}

/** Crea el Recorrido Fractal de un cliente de Consulting: una fase por módulo del curso y sus tareas. */
export async function startJourney(orgId: string) {
  if (DEMO) return;
  await requireStaff();
  const sb = supabaseAdmin();
  const { data: org } = await sb.from('organizations').select('start_date, program_url').eq('id', orgId).single();
  const { buildJourney } = await import('./journey');
  await buildJourney(sb, orgId, org?.start_date ?? new Date().toISOString().slice(0, 10), org?.program_url ?? null);
  refresh();
}

// ---------- API key propia del cliente (Fractal IA) ----------

async function canManageOrg(orgId: string) {
  const v = await requireViewer();
  if (!v.isStaff && !v.clientOrgIds.includes(orgId)) throw new Error('No tenés acceso a este cliente');
  return v;
}

export async function connectAiKey(orgId: string, key: string): Promise<{ ok: boolean; error?: string }> {
  if (DEMO) return { ok: false, error: 'No disponible en modo demo.' };
  const v = await canManageOrg(orgId);
  const k = key.trim();
  if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k)) return { ok: false, error: 'Eso no parece una API key de Anthropic (empieza con "sk-ant-").' };
  const { verifyAnthropicKey, storeAiKey } = await import('./aikeys');
  const check = await verifyAnthropicKey(k);
  if (!check.ok) return check;
  await storeAiKey(orgId, k, v.id);
  refresh();
  return { ok: true };
}

export async function disconnectAiKey(orgId: string) {
  if (DEMO) return;
  await canManageOrg(orgId);
  const { deleteAiKey } = await import('./aikeys');
  await deleteAiKey(orgId);
  refresh();
}

// ---------- Programa Fractal: bienvenida, diagnóstico y check-ins ----------

async function fxPatch(orgId: string, patch: Record<string, string>) {
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from('client_brain').select('data').eq('org_id', orgId).maybeSingle();
  const { error } = await admin.from('client_brain').upsert({ org_id: orgId, data: { ...((cur?.data as Record<string, string>) ?? {}), ...patch }, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  return { ...((cur?.data as Record<string, string>) ?? {}), ...patch };
}

/** Cierra la bienvenida: guarda los datos básicos y los acuerdos aceptados. */
export async function completeOnboarding(orgId: string, fields: Record<string, string>) {
  if (DEMO) return;
  await canManageOrg(orgId);
  const clean = Object.fromEntries(Object.entries(fields).filter(([k]) => k.startsWith('onb.')).map(([k, v]) => [k, String(v).slice(0, 500)]));
  await fxPatch(orgId, { ...clean, 'fx.onboarding_at': new Date().toISOString() });
  const nombre = clean['onb.nombre'];
  if (nombre) await supabaseAdmin().from('organizations').update({ contact_name: nombre.split(' ')[0] }).eq('id', orgId).is('contact_name', null);
  refresh();
}

/** Envía el diagnóstico: la IA escribe el borrador y el equipo lo revisa antes de publicarlo. */
export async function submitDiagnostico(orgId: string): Promise<{ ok: boolean; error?: string }> {
  if (DEMO) return { ok: true };
  await canManageOrg(orgId);
  const { dxMissing } = await import('./fractal');
  const { data: cur } = await supabaseAdmin().from('client_brain').select('data').eq('org_id', orgId).maybeSingle();
  const missing = dxMissing((cur?.data as Record<string, string>) ?? {});
  if (missing.length) return { ok: false, error: `Te faltan ${missing.length} ${missing.length === 1 ? 'respuesta' : 'respuestas'}. La primera: "${missing[0].field.label}".` };
  await fxPatch(orgId, { 'fx.dx_submitted_at': new Date().toISOString(), 'fx.dx_status': 'generando' });
  const { generateDiagnostico } = await import('./fractal-ai');
  after(() => generateDiagnostico(orgId).then(() => undefined));
  refresh();
  return { ok: true };
}

/** Equipo: vuelve a escribir el borrador del diagnóstico con la IA. */
export async function regenerateDiagnostico(orgId: string): Promise<{ ok: boolean; error?: string }> {
  if (DEMO) return { ok: true };
  await requireStaff();
  const { generateDiagnostico } = await import('./fractal-ai');
  const r = await generateDiagnostico(orgId);
  refresh();
  return r;
}

/** Equipo: guarda cambios al borrador (prioridad, cuello de botella, pasos) sin publicarlo. */
export async function saveDiagnosticoDraft(orgId: string, edits: { prioridad?: string; cuello?: string; situacion?: string; pasos?: string[]; meta_90?: string; ruta?: string }) {
  if (DEMO) return;
  await requireStaff();
  const { parsePlan, planMarkdown, ROUTES } = await import('./fractal');
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from('client_brain').select('data').eq('org_id', orgId).maybeSingle();
  const d = (cur?.data as Record<string, string>) ?? {};
  const plan = parsePlan(d['fx.dx_plan']);
  if (!plan) throw new Error('Todavía no hay un borrador');
  const next = { ...plan, ...Object.fromEntries(Object.entries(edits).filter(([, v]) => v !== undefined)) } as typeof plan;
  if (!ROUTES.some((r) => r.k === next.ruta)) next.ruta = plan.ruta;
  await fxPatch(orgId, { 'fx.dx_plan': JSON.stringify(next), 'fx.route': next.ruta });
  await admin.from('documents').update({ body_md: planMarkdown(next, d) }).eq('org_id', orgId).eq('kind', 'diagnostico').like('title', 'Tu diagnóstico%');
  refresh();
}

/** Equipo: publica el diagnóstico y crea el roadmap de 90 días. */
export async function publishDiagnosticoAction(orgId: string): Promise<{ ok: boolean; error?: string }> {
  if (DEMO) return { ok: true };
  await requireStaff();
  try {
    const { publishDiagnostico } = await import('./fractal-ai');
    await publishDiagnostico(orgId);
    refresh();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Check-in semanal del alumno. Se guarda en la Biblioteca con la respuesta de la IA. */
export async function saveCheckin(orgId: string, answers: { label: string; value: string }[]): Promise<{ ok: boolean; reply?: string | null; error?: string }> {
  if (DEMO) return { ok: true, reply: null };
  await canManageOrg(orgId);
  const list = answers.map((a) => ({ label: String(a.label).slice(0, 200), value: String(a.value ?? '').trim().slice(0, 2000) })).filter((a) => a.value);
  if (list.length < 3) return { ok: false, error: 'Completá al menos tres respuestas.' };
  const admin = supabaseAdmin();
  const { data: org } = await admin.from('organizations').select('start_date').eq('id', orgId).single();
  const week = org?.start_date ? Math.max(1, Math.floor((Date.now() - new Date(org.start_date + 'T12:00:00').getTime()) / (7 * 864e5)) + 1) : null;
  const { checkinReply } = await import('./fractal-ai');
  const reply = await checkinReply(orgId, list, week);
  const fecha = new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
  const body = [...list.flatMap((a) => [`**${a.label}**`, a.value, '']), ...(reply ? ['---', '', reply] : [])].join('\n');
  const { error } = await admin.from('documents').insert({
    org_id: orgId, kind: 'reporte', visible_to_client: true,
    title: `Check-in${week ? ` · semana ${week}` : ''} · ${fecha}`, body_md: body,
  });
  if (error) return { ok: false, error: error.message };
  await fxPatch(orgId, { 'fx.last_checkin_at': new Date().toISOString() });
  refresh();
  return { ok: true, reply };
}
