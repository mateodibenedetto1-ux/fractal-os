/**
 * Programa Fractal: consultoría grupal evergreen (sin camadas).
 * Cada alumno pasa por: bienvenida → diagnóstico → diagnóstico y roadmap de 90 días (revisado por el equipo) → check-ins semanales.
 * Todo se guarda en client_brain.data con estas claves:
 *   onb.*  datos del onboarding           dx.*  respuestas del diagnóstico
 *   fx.*   estado del recorrido (solo lo escribe el servidor o el equipo)
 * Este archivo no usa nada del servidor: lo pueden importar los componentes del cliente.
 */

export type FxData = Record<string, string>;

// ---------- Links del programa (se pueden pisar con variables de entorno) ----------

export const FX_LINKS = {
  skool: process.env.NEXT_PUBLIC_FRACTAL_SKOOL_URL || '',
  discord: process.env.NEXT_PUBLIC_FRACTAL_DISCORD_URL || '',
  calls: process.env.NEXT_PUBLIC_FRACTAL_CALLS_URL || '',
  video: process.env.NEXT_PUBLIC_FRACTAL_WELCOME_VIDEO_URL || '',
};

// ---------- Estado ----------

export type DxStatus = '' | 'generando' | 'borrador' | 'publicado' | 'error';

export function fxState(d: FxData) {
  const dx = (d['fx.dx_status'] ?? '') as DxStatus;
  return {
    onboarded: Boolean(d['fx.onboarding_at']),
    submitted: Boolean(d['fx.dx_submitted_at']),
    dx,
    published: dx === 'publicado',
    publishedAt: d['fx.dx_published_at'] || null,
    route: (d['fx.route'] || null) as RouteKey | null,
    plan: parsePlan(d['fx.dx_plan']),
  };
}

// ---------- Onboarding (5 minutos, justo después del pago) ----------

export const ONB_FIELDS: { k: string; label: string; help?: string; required?: boolean }[] = [
  { k: 'nombre', label: 'Nombre y apellido', required: true },
  { k: 'whatsapp', label: 'WhatsApp', help: 'Con código de país. Ej: +54 9 11 1234 5678', required: true },
  { k: 'pais', label: 'País y ciudad', help: 'Para acomodar los horarios de las llamadas.', required: true },
  { k: 'redes', label: 'Instagram y otras redes principales', help: 'Links o usuarios.' },
  { k: 'discord', label: 'Tu usuario de Discord', help: 'Si todavía no tenés, lo podés completar después.' },
];

export const AGREEMENTS = [
  'Entiendo que comprar no es implementar: voy a reservar tiempo cada semana.',
  'Voy a completar mi diagnóstico en las próximas 72 horas.',
  'Voy a responder el check-in semanal, aunque los números no sean los que quiero.',
  'Si algo no me funciona, lo voy a decir en las llamadas o en la comunidad.',
];

// ---------- Diagnóstico ----------

export type FieldType = 'short' | 'long' | 'select' | 'multi' | 'scale';

export interface DxField {
  k: string;
  label: string;
  type: FieldType;
  help?: string;
  options?: string[];
  optional?: boolean;
}

export interface DxSection {
  k: string;
  title: string;
  intro: string;
  fields: DxField[];
}

export const FACTURACION = ['Todavía no facturo', 'Menos de USD 1.000', 'USD 1.000–3.000', 'USD 3.000–5.000', 'USD 5.000–10.000', 'Más de USD 10.000'];
export const SEGUIDORES = ['Menos de 1.000', '1.000–5.000', '5.000–20.000', '20.000–100.000', 'Más de 100.000'];
export const FRECUENCIA = ['No publico', 'A veces', '1 a 2 veces por semana', '3 o más por semana', 'Todos los días'];
export const CONVERSACIONES = ['0', '1 a 5', '6 a 15', 'Más de 15'];
export const CIERRE = ['Ninguna', '1 de cada 10', '2 a 3 de cada 10', 'Más de 3 de cada 10'];
export const OFERTA = ['No', 'Sí, pero no se vende bien', 'Sí, y se vende'];

/** Las 12 áreas de la autoauditoría, agrupadas en 4 bloques. */
export const AREAS: { k: string; area: string; block: BlockKey; statement: string }[] = [
  { k: 'posicionamiento', area: 'Posicionamiento', block: 'marca', statement: 'Está claro por qué me tienen que elegir a mí y no a otro.' },
  { k: 'icp', area: 'Cliente ideal', block: 'marca', statement: 'Sé exactamente a quién le hablo y qué necesita.' },
  { k: 'perspectiva', area: 'Perspectiva de marca', block: 'marca', statement: 'Tengo una forma propia de ver mi industria y la comunico.' },
  { k: 'narrativa', area: 'Narrativa', block: 'marca', statement: 'Mi historia conecta con mi cliente y explica por qué hago lo que hago.' },
  { k: 'perfil', area: 'Perfil', block: 'contenido', statement: 'Si alguien entra a mi perfil, entiende en 5 segundos qué hago y para quién.' },
  { k: 'sistema', area: 'Sistema de contenido', block: 'contenido', statement: 'Publico con una estrategia y un proceso, no improvisando.' },
  { k: 'alcance', area: 'Alcance y distribución', block: 'contenido', statement: 'Mi contenido llega a gente nueva de forma constante.' },
  { k: 'autoridad', area: 'Autoridad', block: 'demanda', statement: 'Mi audiencia me ve como referente en lo que hago.' },
  { k: 'conversion', area: 'Conversión', block: 'demanda', statement: 'Mi contenido genera conversaciones y leads.' },
  { k: 'oferta', area: 'Oferta', block: 'negocio', statement: 'Mi oferta es clara, deseable y fácil de entender.' },
  { k: 'monetizacion', area: 'Monetización', block: 'negocio', statement: 'Convierto esas conversaciones en ventas de forma predecible.' },
  { k: 'sistemas', area: 'Sistemas', block: 'negocio', statement: 'Mi negocio no depende de que yo esté en todo.' },
];

export type BlockKey = 'marca' | 'contenido' | 'demanda' | 'negocio';
export const BLOCKS: Record<BlockKey, string> = { marca: 'Marca', contenido: 'Contenido', demanda: 'Demanda', negocio: 'Negocio' };

export const DX: DxSection[] = [
  {
    k: 'negocio', title: 'Tu negocio hoy', intro: 'Dónde está tu negocio hoy. Sé honesto: no hay respuestas correctas.',
    fields: [
      { k: 'rol', label: '¿A qué te dedicás?', type: 'select', options: ['Dueño de negocio', 'Agencia', 'Consultor, coach o mentor', 'Freelancer', 'Operador o empleado que quiere construir lo propio', 'Otro'] },
      { k: 'descripcion', label: 'Describí tu negocio en 2 o 3 líneas', type: 'long', help: 'Qué hacés, para quién y cómo lo cobrás.' },
      { k: 'facturacion', label: 'Facturación mensual promedio de los últimos 3 meses', type: 'select', options: FACTURACION },
      { k: 'origen', label: '¿De dónde vienen hoy tus clientes?', type: 'multi', options: ['Referidos', 'Instagram', 'Otras redes', 'Anuncios', 'Prospección', 'Alianzas', 'Todavía no tengo clientes'] },
      { k: 'equipo', label: '¿Tenés equipo?', type: 'select', options: ['Solo yo', '1 a 2 personas', '3 a 5', 'Más de 5'] },
      { k: 'horas', label: '¿Cuántas horas por semana podés dedicarle a Fractal?', type: 'select', options: ['Menos de 3', '3 a 5', '5 a 10', 'Más de 10'] },
    ],
  },
  {
    k: 'marca', title: 'Tu marca y tu audiencia', intro: 'Cómo se ve hoy tu marca desde afuera.',
    fields: [
      { k: 'seguidores', label: 'Seguidores en tu red principal', type: 'select', options: SEGUIDORES },
      { k: 'red', label: '¿Cuál es tu red principal hoy?', type: 'select', options: ['Instagram', 'TikTok', 'YouTube', 'LinkedIn', 'X', 'Ninguna'] },
      { k: 'frecuencia', label: '¿Con qué frecuencia publicás?', type: 'select', options: FRECUENCIA },
      { k: 'formato', label: '¿Qué formato publicás más?', type: 'multi', options: ['Reels', 'Carruseles', 'Historias', 'YouTube', 'Texto', 'Ninguno'] },
      { k: 'frase', label: '¿Cómo describirías hoy tu marca en una frase?', type: 'short' },
      { k: 'reconocimiento', label: '¿Por qué te gustaría que te reconozcan?', type: 'long' },
      { k: 'links', label: 'Pegá el link de 3 contenidos tuyos que te representen', type: 'long', optional: true },
    ],
  },
  {
    k: 'cliente', title: 'Tu cliente ideal', intro: 'Cuanto más nítido sea tu cliente, mejor se arma todo lo demás.',
    fields: [
      { k: 'quien', label: '¿A quién le querés vender?', type: 'long', help: 'Quién es, qué hace, qué le pasa.' },
      { k: 'problema', label: '¿Cuál es el problema principal que le resolvés?', type: 'long' },
      { k: 'frases', label: '¿Qué te dicen tus clientes cuando te contratan?', type: 'long', help: 'Frases textuales, si las tenés.', optional: true },
      { k: 'parecido', label: '¿Tu audiencia actual se parece a tu cliente ideal?', type: 'select', options: ['Sí', 'En parte', 'No', 'No sé'] },
    ],
  },
  {
    k: 'ventas', title: 'Tu oferta y tus ventas', intro: 'Qué vendés y cómo se vende hoy.',
    fields: [
      { k: 'oferta', label: '¿Tenés una oferta definida?', type: 'select', options: OFERTA },
      { k: 'detalle', label: 'Describí tu oferta principal', type: 'long', help: 'Qué incluye, cuánto dura y cuánto cuesta.', optional: true },
      { k: 'conversaciones', label: '¿Cuántas conversaciones de venta tenés por mes?', type: 'select', options: CONVERSACIONES },
      { k: 'cierre', label: '¿Cuántas de esas terminan en venta?', type: 'select', options: CIERRE },
      { k: 'quien_vende', label: '¿Quién vende hoy en tu negocio?', type: 'select', options: ['Yo', 'Alguien del equipo', 'Un setter o closer', 'No hay proceso'] },
    ],
  },
  {
    k: 'auditoria', title: 'Autoauditoría', intro: 'Del 1 al 5, ¿qué tan identificado te sentís con cada frase? 1 es nada, 5 es totalmente.',
    fields: AREAS.map((a) => ({ k: a.k, label: a.statement, help: a.area, type: 'scale' as const })),
  },
  {
    k: 'objetivos', title: 'Objetivos y bloqueos', intro: 'A dónde querés llegar y qué te está frenando.',
    fields: [
      { k: 'meta_90', label: '¿Qué querés lograr en los próximos 90 días?', type: 'long', help: 'Concreto: un número, un hito o un resultado.' },
      { k: 'meta_12', label: '¿Y en 12 meses?', type: 'long' },
      { k: 'freno', label: '¿Qué sentís que te está frenando hoy?', type: 'long' },
      { k: 'intentos', label: '¿Qué intentaste antes que no funcionó?', type: 'long', optional: true },
      { k: 'exito', label: 'Si en 90 días esto sale bien, ¿qué cambió en tu negocio?', type: 'long' },
      { k: 'lanzar', label: '¿Tu objetivo de los próximos 90 días incluye lanzar una oferta nueva o subir tus precios?', type: 'select', options: ['Sí', 'No', 'No sé'] },
      { k: 'extra', label: '¿Hay algo más que tengamos que saber de vos o de tu negocio?', type: 'long', optional: true },
    ],
  },
];

export const dxKey = (s: string, f: string) => `dx.${s}.${f}`;
const filled = (v?: string) => !!v && v.trim().length > 0;

export function dxSectionPct(d: FxData, s: DxSection) {
  const req = s.fields.filter((f) => !f.optional);
  if (!req.length) return 100;
  return Math.round((req.filter((f) => filled(d[dxKey(s.k, f.k)])).length / req.length) * 100);
}

export function dxPct(d: FxData) {
  const req = DX.flatMap((s) => s.fields.filter((f) => !f.optional).map((f) => dxKey(s.k, f.k)));
  return Math.round((req.filter((k) => filled(d[k])).length / req.length) * 100);
}

export const dxMissing = (d: FxData) =>
  DX.flatMap((s) => s.fields.filter((f) => !f.optional && !filled(d[dxKey(s.k, f.k)])).map((f) => ({ section: s, field: f })));

// ---------- Puntajes y ruta ----------

export function scores(d: FxData) {
  const areas = AREAS.map((a) => ({ ...a, score: Number(d[dxKey('auditoria', a.k)]) || 0 }));
  const blocks = (Object.keys(BLOCKS) as BlockKey[]).map((b) => {
    const list = areas.filter((a) => a.block === b && a.score > 0);
    const avg = list.length ? list.reduce((s, a) => s + a.score, 0) / list.length : 0;
    return { k: b, label: BLOCKS[b], avg: Math.round(avg * 10) / 10 };
  });
  const rated = blocks.filter((b) => b.avg > 0);
  const weakest = rated.length ? [...rated].sort((a, b) => a.avg - b.avg)[0] : null;
  const strengths = [...areas].filter((a) => a.score > 0).sort((a, b) => b.score - a.score).slice(0, 2);
  return { areas, blocks, weakest, strengths };
}

export type RouteKey = 'cero' | 'posicionamiento' | 'demanda' | 'monetizacion' | 'dependencia' | 'oferta';

const idx = (list: string[], v?: string) => (v ? list.indexOf(v) : -1);

/** Reglas de partida para la ruta. La IA puede cambiarla si las respuestas abiertas la contradicen. */
export function suggestRoute(d: FxData): { route: RouteKey; why: string } {
  const g = (s: string, f: string) => d[dxKey(s, f)];
  const seg = idx(SEGUIDORES, g('marca', 'seguidores'));
  const fac = idx(FACTURACION, g('negocio', 'facturacion'));
  const ofe = idx(OFERTA, g('ventas', 'oferta'));
  const frec = idx(FRECUENCIA, g('marca', 'frecuencia'));
  const conv = idx(CONVERSACIONES, g('ventas', 'conversaciones'));
  const cierre = idx(CIERRE, g('ventas', 'cierre'));
  const lanzar = g('objetivos', 'lanzar') === 'Sí';
  const { weakest } = scores(d);

  const matches: { route: RouteKey; why: string; block: BlockKey }[] = [];
  if (seg === 0 || ofe === 0 || fac <= 1) matches.push({ route: 'cero', why: 'Audiencia chica, sin oferta definida o con facturación inicial.', block: 'marca' });
  if (seg >= 2 && weakest?.k === 'marca') matches.push({ route: 'posicionamiento', why: 'Tiene audiencia, pero el bloque Marca es el más bajo.', block: 'marca' });
  if (frec >= 3 && conv >= 0 && conv <= 1) matches.push({ route: 'demanda', why: 'Publica seguido, pero casi no genera conversaciones.', block: 'demanda' });
  if (conv >= 1 && (cierre >= 0 && cierre <= 1 || ofe === 1)) matches.push({ route: 'monetizacion', why: 'Tiene conversaciones, pero cierra poco o su oferta no se vende.', block: 'negocio' });
  if (fac >= 4 && weakest?.k === 'negocio') matches.push({ route: 'dependencia', why: 'Factura bien, pero el negocio depende de su presencia.', block: 'negocio' });
  if (lanzar && seg >= 1 && conv >= 1) matches.push({ route: 'oferta', why: 'Tiene audiencia y demanda, y quiere lanzar o subir precios.', block: 'negocio' });

  if (!matches.length) {
    const byBlock: Record<BlockKey, RouteKey> = { marca: 'posicionamiento', contenido: 'demanda', demanda: 'demanda', negocio: 'monetizacion' };
    const r = weakest ? byBlock[weakest.k] : 'cero';
    return { route: r, why: weakest ? `Su bloque más bajo es ${weakest.label}.` : 'Sin datos suficientes.' };
  }
  const best = matches.find((m) => m.block === weakest?.k) ?? matches[0];
  return { route: best.route, why: best.why };
}

// ---------- Rutas y plantillas de roadmap (3 fases × 4 semanas) ----------

export interface RouteDef {
  k: RouteKey;
  title: string;
  about: string;
  phases: { title: string; goal: string; weeks: string[] }[];
}

export const ROUTES: RouteDef[] = [
  {
    k: 'cero', title: 'Estoy construyendo desde cero', about: 'Primero claridad y base, después contenido constante y las primeras ventas.',
    phases: [
      { title: 'Base', goal: 'Definir a quién le hablás, qué resolvés y cómo te presentás.', weeks: ['Cliente ideal y problema principal', 'Posicionamiento y promesa', 'Perfil optimizado', 'Primera oferta simple'] },
      { title: 'Tracción', goal: 'Publicar con un sistema y empezar a atraer a las personas correctas.', weeks: ['Pilares y sistema de contenido', 'Hooks y guiones', 'Publicar con constancia', 'Historias que generan conversación'] },
      { title: 'Conversión', goal: 'Convertir la atención en conversaciones y las conversaciones en clientes.', weeks: ['CTA y captación de conversaciones', 'Conversación de venta', 'Primeros clientes y seguimiento', 'Medir y ajustar'] },
    ],
  },
  {
    k: 'posicionamiento', title: 'Tengo audiencia pero no posicionamiento', about: 'Ordenar la marca para que la audiencia que ya tenés sepa por qué elegirte.',
    phases: [
      { title: 'Base', goal: 'Redefinir tu posicionamiento, tu perspectiva y tu narrativa.', weeks: ['Auditoría de audiencia y cliente ideal', 'Perspectiva de marca', 'Narrativa', 'Perfil y bio reposicionados'] },
      { title: 'Tracción', goal: 'Que el contenido refuerce el nuevo posicionamiento todas las semanas.', weeks: ['Territorios y pilares de contenido', 'Contenido de autoridad', 'Contenido de asociación: casos y proceso', 'Historias con posicionamiento'] },
      { title: 'Conversión', goal: 'Monetizar la audiencia con una oferta alineada a la marca.', weeks: ['Oferta alineada al posicionamiento', 'CTA y captación', 'Conversaciones de venta', 'Métricas y ajuste'] },
    ],
  },
  {
    k: 'demanda', title: 'Creo contenido pero no genero demanda', about: 'Conectar el contenido con un problema de alto valor y con tu oferta.',
    phases: [
      { title: 'Base', goal: 'Entender por qué el contenido no convierte y conectarlo con la oferta.', weeks: ['Diagnóstico de contenido y métricas', 'Cliente ideal y problemas de alto valor', 'Oferta clara y deseable', 'Conexión entre contenido y oferta'] },
      { title: 'Tracción', goal: 'Crear contenido que genere deseo y conversaciones.', weeks: ['Contenido de demanda: problema y solución', 'Prueba social y casos', 'Historias de venta', 'CTAs y palabras clave'] },
      { title: 'Conversión', goal: 'Tener un sistema que convierta la demanda en ventas.', weeks: ['Sistema de conversaciones por mensaje', 'Guion de venta', 'Seguimiento', 'Métricas de demanda'] },
    ],
  },
  {
    k: 'monetizacion', title: 'Tengo demanda pero no monetizo', about: 'Ordenar la oferta y el proceso de venta para cerrar de forma predecible.',
    phases: [
      { title: 'Base', goal: 'Una oferta clara, bien empaquetada y con un precio que la sostenga.', weeks: ['Auditoría de oferta y ventas', 'Oferta y precio', 'Garantía, bonos y empaque', 'Proceso de venta'] },
      { title: 'Tracción', goal: 'Un proceso comercial que califica, conversa y hace seguimiento.', weeks: ['Calificación de leads', 'Guion de llamada o chat', 'Manejo de objeciones', 'Seguimiento y CRM'] },
      { title: 'Conversión', goal: 'Aumentar el valor de cada cliente y documentar los resultados.', weeks: ['Escalera de valor', 'Upsell y retención', 'Casos de éxito', 'Métricas de ventas'] },
    ],
  },
  {
    k: 'dependencia', title: 'Tengo negocio pero mi marca depende demasiado de mí', about: 'Sistemas, equipo e IA para que el negocio crezca sin que estés en todo.',
    phases: [
      { title: 'Base', goal: 'Ver dónde está el cuello de botella y documentar cómo funciona el negocio.', weeks: ['Mapa del negocio y cuellos de botella', 'Procesos clave documentados', 'Roles y delegación', 'Sistema de contenido delegable'] },
      { title: 'Tracción', goal: 'Delegar contenido y ventas con procesos, equipo y automatizaciones.', weeks: ['Equipo de contenido y edición', 'Proceso comercial con setter', 'Automatizaciones e IA', 'Tablero de métricas'] },
      { title: 'Conversión', goal: 'Una oferta y una gestión que escalen.', weeks: ['Oferta escalable', 'Precios y márgenes', 'Rutina de gestión semanal', 'Plan del próximo trimestre'] },
    ],
  },
  {
    k: 'oferta', title: 'Quiero lanzar o mejorar mi oferta', about: 'Diseñar, validar y lanzar una oferta con la audiencia y la demanda que ya tenés.',
    phases: [
      { title: 'Base', goal: 'Diseñar y validar la oferta antes de lanzarla.', weeks: ['Investigación de cliente y demanda', 'Diseño de la oferta', 'Precio y escalera de valor', 'Validación en conversaciones'] },
      { title: 'Tracción', goal: 'Preparar el lanzamiento y juntar demanda.', weeks: ['Narrativa de lanzamiento', 'Contenido de prelanzamiento', 'Lista de espera y captación', 'Evento o masterclass'] },
      { title: 'Conversión', goal: 'Vender, entregar bien y aprender para la próxima.', weeks: ['Venta activa', 'Seguimiento y cierre', 'Onboarding de clientes', 'Aprendizajes y relanzamiento'] },
    ],
  },
];

export const routeOf = (k: string | null | undefined) => ROUTES.find((r) => r.k === k) ?? null;

// ---------- Plan generado (lo que escribe la IA y revisa el equipo) ----------

export interface DxPlan {
  ruta: RouteKey;
  situacion: string;
  cuello: string;
  prioridad: string;
  fortalezas: string[];
  pasos: string[];
  semanas: { semana: number; prioridad: string; tareas: { titulo: string; terminado: string }[] }[];
  meta_90: string;
}

export function parsePlan(raw?: string): DxPlan | null {
  if (!raw) return null;
  try { return JSON.parse(raw) as DxPlan; } catch { return null; }
}

/** Documento del diagnóstico para el alumno (Markdown). */
export function planMarkdown(plan: DxPlan, d: FxData) {
  const r = routeOf(plan.ruta);
  const sc = scores(d);
  const out = [
    `## Tu prioridad ahora`, '', `**${plan.prioridad}**`, '',
    `## Dónde estás hoy`, '', plan.situacion, '',
    `## Tu cuello de botella`, '', plan.cuello, '',
    `## Tus fortalezas`, '', ...plan.fortalezas.map((f) => `- ${f}`), '',
    `## Tu ruta: ${r?.title ?? plan.ruta}`, '', r?.about ?? '', '',
    `## Tus próximos 3 pasos`, '', ...plan.pasos.map((p, i) => `${i + 1}. ${p}`), '',
    `## Tu norte a 90 días`, '', plan.meta_90, '',
    `## Tu autoauditoría`, '', ...sc.blocks.map((b) => `- **${b.label}:** ${b.avg || '–'} / 5`), '',
    `## Tu roadmap de 90 días`, '',
  ];
  (r?.phases ?? []).forEach((ph, pi) => {
    out.push(`### Días ${pi * 30 + 1}–${pi * 30 + 30} · ${ph.title}`, '', ph.goal, '');
    plan.semanas.filter((s) => Math.ceil(s.semana / 4) === pi + 1).forEach((s) => {
      out.push(`**Semana ${s.semana} · ${s.prioridad}**`, '', ...s.tareas.map((t) => `- ${t.titulo} — *Listo cuando:* ${t.terminado}`), '');
    });
  });
  return out.join('\n');
}

/** Respuestas del diagnóstico en Markdown (para la IA y para el equipo). */
export function dxMarkdown(d: FxData, name: string) {
  const out = [`# Diagnóstico · ${name}`, ''];
  const onb = ONB_FIELDS.map((f) => d[`onb.${f.k}`] ? `- ${f.label}: ${d[`onb.${f.k}`]}` : '').filter(Boolean);
  if (onb.length) out.push('## Datos', '', ...onb, '');
  for (const s of DX) {
    out.push(`## ${s.title}`, '');
    for (const f of s.fields) {
      const v = d[dxKey(s.k, f.k)]?.trim();
      if (!v) continue;
      if (f.type === 'scale') out.push(`- ${f.help}: ${v}/5 — "${f.label}"`);
      else out.push(`**${f.label}**`, v.split('|').join(', '), '');
    }
    out.push('');
  }
  return out.join('\n');
}
