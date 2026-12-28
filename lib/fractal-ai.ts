import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { supabaseAdmin } from './supabase/admin';
import { ROUTES, dxMarkdown, parsePlan, planMarkdown, routeOf, scores, suggestRoute, type DxPlan, type FxData, type RouteKey } from './fractal';

const DAY = 864e5;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (s: string, n: number) => iso(new Date(new Date(s + 'T12:00:00').getTime() + n * DAY));
const today = () => iso(new Date(Date.now() - 3 * 3600e3));
const model = () => process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';

async function readBrain(orgId: string) {
  const sb = supabaseAdmin();
  const { data } = await sb.from('client_brain').select('data').eq('org_id', orgId).maybeSingle();
  return (data?.data as FxData) ?? {};
}

async function patchBrain(orgId: string, patch: Record<string, string>) {
  const sb = supabaseAdmin();
  const cur = await readBrain(orgId);
  const { error } = await sb.from('client_brain').upsert({ org_id: orgId, data: { ...cur, ...patch }, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

const ROUTE_KEYS = ROUTES.map((r) => r.k);

const TOOL: Anthropic.Tool = {
  name: 'guardar_diagnostico',
  description: 'Guarda el diagnóstico y el roadmap de 90 días del alumno.',
  input_schema: {
    type: 'object',
    properties: {
      ruta: { type: 'string', enum: ROUTE_KEYS },
      situacion: { type: 'string', description: '3 o 4 líneas: dónde está hoy, con sus datos y sus palabras.' },
      cuello: { type: 'string', description: 'Su cuello de botella principal y por qué.' },
      prioridad: { type: 'string', description: 'Una sola frase que empieza con "Tu prioridad ahora es".' },
      fortalezas: { type: 'array', items: { type: 'string' }, description: 'Las 2 fortalezas que tiene que aprovechar.' },
      pasos: { type: 'array', items: { type: 'string' }, description: 'Exactamente 3 pasos concretos para esta semana.' },
      meta_90: { type: 'string', description: 'Su norte a 90 días, medible.' },
      semanas: {
        type: 'array',
        description: 'Exactamente 12 semanas, en orden.',
        items: {
          type: 'object',
          properties: {
            semana: { type: 'integer' },
            prioridad: { type: 'string' },
            tareas: {
              type: 'array',
              description: 'Exactamente 3 tareas.',
              items: { type: 'object', properties: { titulo: { type: 'string' }, terminado: { type: 'string' } }, required: ['titulo', 'terminado'] },
            },
          },
          required: ['semana', 'prioridad', 'tareas'],
        },
      },
    },
    required: ['ruta', 'situacion', 'cuello', 'prioridad', 'fortalezas', 'pasos', 'meta_90', 'semanas'],
  },
};

const SYSTEM = `Sos el estratega de Fractal, la consultoría grupal de Mateo y Lore para dueños de negocio, founders y profesionales.
Mateo lidera oferta, ventas, operaciones, sistemas y métricas. Lore lidera creatividad, posicionamiento, narrativa y contenido.
Tu trabajo: con el diagnóstico de un alumno, escribir su diagnóstico y su roadmap de 90 días.

Reglas:
- Basate solo en lo que respondió. No inventes datos, números ni clientes.
- La ruta sugerida por las reglas es un punto de partida. Cambiala solo si las respuestas abiertas la contradicen claramente.
- El roadmap sigue la plantilla de la ruta: 3 fases de 4 semanas. Para cada semana, personalizá la prioridad con su negocio (no copies el título de la plantilla tal cual) y escribí 3 tareas con verbo, de menos de 90 caracteres, y un criterio concreto de "terminado".
- Si tiene pocas horas por semana, tareas más chicas. Nada de "ver clases" como tarea.
- "prioridad" es una sola frase que empieza con "Tu prioridad ahora es".
- Ejemplo de cuello de botella bien escrito: "Tu contenido no es tu principal problema. Tu cuello de botella está en posicionamiento: la gente te ve, pero no sabe por qué elegirte."
- Español natural, de vos, directo y cálido. Sin exagerar ni prometer resultados.
- Respondé únicamente llamando a la herramienta guardar_diagnostico.`;

/** Escribe el diagnóstico y el roadmap en borrador. Queda para que el equipo lo revise y publique. */
export async function generateDiagnostico(orgId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error('Falta ANTHROPIC_API_KEY en Vercel');
    const sb = supabaseAdmin();
    const { data: org } = await sb.from('organizations').select('id, name').eq('id', orgId).single();
    if (!org) throw new Error('No encontré al alumno');
    const d = await readBrain(orgId);
    await patchBrain(orgId, { 'fx.dx_status': 'generando', 'fx.dx_error': '' });

    const sug = suggestRoute(d);
    const sc = scores(d);
    const templates = ROUTES.map((r) => `### ${r.k} · ${r.title}\n${r.phases.map((p, i) => `Fase ${i + 1} ${p.title} (${p.goal}): ${p.weeks.map((w, j) => `S${i * 4 + j + 1} ${w}`).join(' · ')}`).join('\n')}`).join('\n\n');

    const anthropic = new Anthropic({ apiKey: key });
    const msg = await anthropic.messages.stream({
      model: model(),
      max_tokens: 12000,
      system: SYSTEM,
      tools: [TOOL],
      tool_choice: { type: 'tool', name: 'guardar_diagnostico' },
      messages: [{
        role: 'user',
        content: `Alumno: ${org.name}\n\n<respuestas>\n${dxMarkdown(d, org.name)}\n</respuestas>\n\n<puntajes>\n${sc.blocks.map((b) => `${b.label}: ${b.avg}/5`).join('\n')}\nBloque más bajo: ${sc.weakest?.label ?? '—'}\nFortalezas: ${sc.strengths.map((s) => `${s.area} (${s.score})`).join(', ') || '—'}\n</puntajes>\n\n<ruta_sugerida>${sug.route} — ${sug.why}</ruta_sugerida>\n\n<plantillas_de_rutas>\n${templates}\n</plantillas_de_rutas>`,
      }],
    }).finalMessage();
    const block = msg.content.find((b) => b.type === 'tool_use');
    if (!block || block.type !== 'tool_use') throw new Error('La IA no devolvió el diagnóstico en el formato esperado');
    const plan = block.input as DxPlan;
    if (!ROUTE_KEYS.includes(plan.ruta)) plan.ruta = sug.route;
    plan.semanas = (plan.semanas ?? []).slice(0, 12).map((s, i) => ({ ...s, semana: i + 1, tareas: (s.tareas ?? []).slice(0, 3) }));

    // Borrador visible solo para el equipo
    await sb.from('documents').delete().eq('org_id', orgId).eq('kind', 'diagnostico').like('title', 'Tu diagnóstico%');
    await sb.from('documents').insert({ org_id: orgId, kind: 'diagnostico', visible_to_client: false, title: 'Tu diagnóstico y tu roadmap de 90 días', body_md: planMarkdown(plan, d) });
    await patchBrain(orgId, { 'fx.dx_status': 'borrador', 'fx.dx_plan': JSON.stringify(plan), 'fx.route': plan.ruta, 'fx.dx_generated_at': new Date().toISOString() });
    return { ok: true };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error('No se pudo generar el diagnóstico', message);
    await patchBrain(orgId, { 'fx.dx_status': 'error', 'fx.dx_error': message.slice(0, 400) }).catch(() => undefined);
    return { ok: false, error: message };
  }
}

/** Publica el diagnóstico: el documento pasa a ser visible y se crea el roadmap (fases, semanas y tareas). */
export async function publishDiagnostico(orgId: string, editedPlan?: DxPlan) {
  const sb = supabaseAdmin();
  const d = await readBrain(orgId);
  const plan = editedPlan ?? parsePlan(d['fx.dx_plan']);
  if (!plan) throw new Error('Todavía no hay un diagnóstico para publicar');
  const route = routeOf(plan.ruta) ?? ROUTES[0];
  const start = today();

  // Reemplaza un roadmap anterior del diagnóstico
  await sb.from('milestones').delete().eq('org_id', orgId).eq('source', 'diagnostico');
  await sb.from('action_items').delete().eq('org_id', orgId).eq('source', 'diagnostico').eq('done', false);

  const phases = route.phases.map((p, i) => ({
    org_id: orgId, title: `Días ${i * 30 + 1}–${i * 30 + 30} · ${p.title}`, detail: p.goal, due_date: addDays(start, i * 28),
    kind: 'fase', position: i + 1, source: 'diagnostico', status: i === 0 ? 'en_curso' : 'pendiente',
  }));
  const weeks = plan.semanas.map((s) => ({
    org_id: orgId, title: `Semana ${s.semana} · ${s.prioridad}`.slice(0, 160), detail: s.tareas.map((t) => `- ${t.titulo}`).join('\n'),
    due_date: addDays(start, s.semana * 7 - 1), kind: 'hito', position: 10 + s.semana, source: 'diagnostico', status: 'pendiente',
  }));
  const ms = await sb.from('milestones').insert([...phases, ...weeks]);
  if (ms.error) throw new Error(ms.error.message);

  const tasks = plan.semanas.flatMap((s) => s.tareas.map((t, j) => ({
    org_id: orgId, title: t.titulo.slice(0, 200), why: `Semana ${s.semana} · ${s.prioridad}. Listo cuando: ${t.terminado}`,
    owner: 'cliente', due_date: addDays(start, s.semana * 7 - 1), position: s.semana * 10 + j, source: 'diagnostico', area: 'Roadmap',
  })));
  if (tasks.length) {
    const t = await sb.from('action_items').insert(tasks);
    if (t.error) throw new Error(t.error.message);
  }

  await sb.from('documents').delete().eq('org_id', orgId).eq('kind', 'diagnostico').like('title', 'Tu diagnóstico%');
  await sb.from('documents').insert({ org_id: orgId, kind: 'diagnostico', visible_to_client: true, title: 'Tu diagnóstico y tu roadmap de 90 días', body_md: planMarkdown(plan, d) });
  await sb.from('organizations').update({ start_date: start, status: 'activo', next_step: plan.prioridad.slice(0, 200) }).eq('id', orgId);
  await patchBrain(orgId, { 'fx.dx_status': 'publicado', 'fx.dx_plan': JSON.stringify(plan), 'fx.route': plan.ruta, 'fx.dx_published_at': new Date().toISOString() });
}

/** Respuesta al check-in semanal: lo que hizo → lo que aprendimos → cuello de botella → próximo movimiento. */
export async function checkinReply(orgId: string, answers: { label: string; value: string }[], week: number | null): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const d = await readBrain(orgId);
  const plan = parsePlan(d['fx.dx_plan']);
  const thisWeek = plan && week ? plan.semanas.find((s) => s.semana === week) : null;
  try {
    const anthropic = new Anthropic({ apiKey: key });
    const msg = await anthropic.messages.create({
      model: model(),
      max_tokens: 900,
      system: `Sos el acompañamiento de Fractal (Mateo y Lore). Respondés el check-in semanal de un alumno en español natural, de vos, cálido y directo, en menos de 180 palabras.
Estructura en Markdown con estos títulos: "**Lo que hiciste**", "**Lo que aprendimos**", "**Tu cuello de botella**", "**Tu próximo movimiento**" (una sola acción concreta).
Si dice que algo no funciona, primero preguntá qué aplicó, cuánto tiempo y con qué datos: diagnóstico antes que consejo. No inventes datos.`,
      messages: [{
        role: 'user',
        content: `${plan ? `Prioridad del alumno: ${plan.prioridad}\nRuta: ${routeOf(plan.ruta)?.title}\n` : ''}${thisWeek ? `Semana ${thisWeek.semana} del roadmap: ${thisWeek.prioridad} (${thisWeek.tareas.map((t) => t.titulo).join('; ')})\n` : ''}\nCheck-in:\n${answers.map((a) => `- ${a.label}: ${a.value}`).join('\n')}`,
      }],
    });
    const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('').trim();
    return text || null;
  } catch (e) {
    console.error('No se pudo responder el check-in', e instanceof Error ? e.message : e);
    return null;
  }
}

export type { RouteKey };
