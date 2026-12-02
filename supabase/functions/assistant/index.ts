// Central — assistente de IA. Responde com base nos dados do painel do próprio usuário.
// A chave da API fica só aqui, como secret (ANTHROPIC_API_KEY). A função lê apenas o que a pergunta precisa
// (treino de hoje, lembretes, escola, hábitos, metas e agenda enviada pelo app), nunca o banco inteiro.
// Finanças e clientes só entram quando o usuário marca "incluir dinheiro" na pergunta (ou deixou isso ligado nos ajustes).
import { json, cors, userClient } from "./auth.ts";

const MODEL = Deno.env.get("ANTHROPIC_MODEL") || "claude-haiku-5-5";
const fmtDay = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
function localDate(tz: string, d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), time: `${p.hour}:${p.minute}` };
}
const addDays = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const WD = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const clip = (v: unknown, n = 300) => String(v ?? "").replace(/\s+/g, " ").slice(0, n);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, 405, { error: "Método não permitido." });
  const auth = await userClient(req);
  if (auth instanceof Response) return auth;
  const sb = auth.sb;
  const body = await req.json().catch(() => ({}));
  const message = clip(body.message, 2000).trim();
  if (!message) return json(req, 400, { error: "Escreva uma pergunta." });
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json(req, 503, { error: "O assistente ainda não foi ligado: falta cadastrar a chave ANTHROPIC_API_KEY nos secrets da função (Supabase > Edge Functions > Secrets)." });

  const { data: st } = await sb.from("app_settings").select("timezone,ai_daily_limit,ai_include_money,city").maybeSingle();
  const tz = st?.timezone || "America/Sao_Paulo", now = localDate(tz), day = now.date;
  const limit = Number(st?.ai_daily_limit ?? 30);
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const { count } = await sb.from("assistant_messages").select("id", { count: "exact", head: true }).eq("role", "user").gte("created_at", since);
  if ((count ?? 0) >= limit) return json(req, 429, { error: `Limite de ${limit} perguntas em 24 horas atingido. Dá para mudar o limite nos ajustes do assistente.` });
  // allow_money = false quando a área protegida do app está bloqueada
  const money = body.allow_money !== false && (!!body.include_money || !!st?.ai_include_money);

  // ---- contexto mínimo ----
  const [wo, items, ex, rem, sch, subj, hab, hlog, goals, gh, foc] = await Promise.all([
    sb.from("workouts").select("id,name,weekdays"),
    sb.from("workout_items").select("workout_id,exercise_id,sets,reps,position"),
    sb.from("exercises").select("id,name"),
    sb.from("reminders").select("title,due_on,remind_at").is("done_at", null).lte("due_on", addDays(day, 7)).order("due_on").limit(25),
    sb.from("school_tasks").select("title,kind,due_on,status,subject_id").neq("status", "entregue").lte("due_on", addDays(day, 21)).order("due_on").limit(20),
    sb.from("subjects").select("id,name"),
    sb.from("habits").select("id,name").eq("archived", false),
    sb.from("habit_logs").select("habit_id,day").eq("day", day),
    sb.from("goals").select("title,target,progress,unit,due_on").is("done_at", null).limit(15),
    sb.from("gh_projects").select("repo,online").eq("hidden", false).eq("online", false),
    sb.from("focus_sessions").select("minutes,started_at").gte("started_at", addDays(day, -6) + "T00:00:00Z"),
  ]);
  const exName = new Map((ex.data || []).map((x) => [x.id, x.name]));
  const subName = new Map((subj.data || []).map((x) => [x.id, x.name]));
  const todayWo = (wo.data || []).filter((w) => (w.weekdays || []).includes(now.wd));
  const ctx: string[] = [];
  ctx.push(`Hoje é ${WD[now.wd]}, ${fmtDay(day)}, ${now.time} (fuso ${tz})${st?.city ? `, cidade ${st.city}` : ""}.`);
  ctx.push(todayWo.length ? "Treino de hoje: " + todayWo.map((w) => `${w.name} (${(items.data || []).filter((i) => i.workout_id === w.id).sort((a, b) => a.position - b.position).map((i) => `${exName.get(i.exercise_id) || "?"} ${i.sets}x${i.reps}`).join(", ")})`).join("; ") : "Sem treino marcado para hoje.");
  const others = (wo.data || []).filter((w) => !todayWo.includes(w));
  if (others.length) ctx.push("Outros treinos: " + others.map((w) => `${w.name} (${(w.weekdays || []).map((d: number) => WD[d]).join("/") || "sem dia"})`).join("; "));
  ctx.push((rem.data || []).length ? "Lembretes pendentes (até 7 dias): " + rem.data!.map((r) => `${fmtDay(r.due_on)} ${r.due_on < day ? "(atrasado) " : ""}${clip(r.title, 120)}`).join("; ") : "Nenhum lembrete pendente.");
  ctx.push((sch.data || []).length ? "Escola: " + sch.data!.map((t) => `${t.kind} ${clip(t.title, 100)}${t.subject_id ? " de " + subName.get(t.subject_id) : ""} para ${t.due_on ? fmtDay(t.due_on) : "sem data"} (${t.status.replace("_", " ")})`).join("; ") : "Nenhum trabalho ou prova pendente.");
  const done = new Set((hlog.data || []).map((l) => l.habit_id));
  if ((hab.data || []).length) ctx.push("Hábitos de hoje: " + hab.data!.map((h) => `${h.name} ${done.has(h.id) ? "(feito)" : "(pendente)"}`).join("; "));
  if ((goals.data || []).length) ctx.push("Metas abertas: " + goals.data!.map((g) => `${g.title} ${+g.progress}/${+g.target}${g.unit ? " " + g.unit : ""}${g.due_on ? " até " + fmtDay(g.due_on) : ""}`).join("; "));
  if ((gh.data || []).length) ctx.push("Sites pessoais fora do ar: " + gh.data!.map((g) => g.repo).join(", "));
  const fm = (foc.data || []).reduce((a, s) => a + s.minutes, 0);
  if (fm) ctx.push(`Foco nos últimos 7 dias: ${Math.round(fm / 6) / 10} h.`);
  if (Array.isArray(body.calendar) && body.calendar.length) ctx.push("Agenda (Google): " + body.calendar.slice(0, 20).map((x: unknown) => clip(x, 140)).join("; "));
  if (body.weather) ctx.push("Tempo: " + clip(body.weather, 200));
  if (money) {
    const month = day.slice(0, 7);
    const [tx, pay, prj, cli] = await Promise.all([
      sb.from("fin_transactions").select("kind,amount,category").gte("happened_on", month + "-01"),
      sb.from("payments").select("amount,due_date,project_id,kind").is("paid_at", null).limit(30),
      sb.from("projects").select("id,name,stage,client_id"),
      sb.from("clients").select("id,name"),
    ]);
    const inc = (tx.data || []).filter((t) => t.kind === "entrada").reduce((a, t) => a + Number(t.amount), 0);
    const out = (tx.data || []).filter((t) => t.kind === "gasto").reduce((a, t) => a + Number(t.amount), 0);
    const byCat: Record<string, number> = {};
    for (const t of (tx.data || []).filter((t) => t.kind === "gasto")) byCat[t.category] = (byCat[t.category] || 0) + Number(t.amount);
    ctx.push(`Finanças pessoais do mês: entradas R$ ${inc.toFixed(2)}, gastos R$ ${out.toFixed(2)}. Gastos por categoria: ${Object.entries(byCat).map(([k, v]) => `${k} R$ ${v.toFixed(2)}`).join(", ") || "nenhum"}.`);
    const pn = new Map((prj.data || []).map((p) => [p.id, p])), cn = new Map((cli.data || []).map((c) => [c.id, c.name]));
    if ((pay.data || []).length) ctx.push("Pagamentos de clientes a receber: " + pay.data!.map((p) => { const pr = pn.get(p.project_id); return `R$ ${Number(p.amount).toFixed(2)} ${pr ? pr.name + " (" + (cn.get(pr.client_id) || "") + ")" : ""}${p.due_date ? " vence " + fmtDay(p.due_date) : ""}`; }).join("; "));
    if ((prj.data || []).length) ctx.push("Projetos de clientes: " + prj.data!.map((p) => `${p.name} (${p.stage})`).join("; "));
  }

  const { data: hist } = await sb.from("assistant_messages").select("role,content").order("created_at", { ascending: false }).limit(10);
  const messages = [...(hist || []).reverse().map((m) => ({ role: m.role, content: m.content })), { role: "user", content: message }];
  // a API exige alternância começando por "user"
  while (messages.length && messages[0].role !== "user") messages.shift();
  const merged: { role: string; content: string }[] = [];
  for (const m of messages) { const last = merged[merged.length - 1]; if (last && last.role === m.role) last.content += "\n" + m.content; else merged.push({ ...m }); }

  const system = `Você é o assistente pessoal da Central, o painel do Gabriel (estudante e programador). Responda em português do Brasil, direto e curto (até ~8 linhas), em texto simples sem tabelas. Use só os dados abaixo quando falar da vida dele; se algo não está nos dados, diga que não aparece no painel. Não invente compromissos. ${money ? "" : "Finanças e clientes NÃO foram incluídos nesta pergunta; se ele perguntar de dinheiro, explique que precisa marcar 'incluir finanças e clientes'."}\n\nDados do painel:\n${ctx.join("\n")}`;
  let reply = "";
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: AbortSignal.timeout(45_000),
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 700, system, messages: merged }),
    });
    const j = await r.json();
    if (!r.ok) return json(req, 502, { error: "A API de IA recusou: " + clip(j?.error?.message || r.status, 200) });
    reply = (j.content || []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("\n").trim().slice(0, 8000);
  } catch { return json(req, 504, { error: "A IA demorou demais para responder. Tente de novo." }); }

  // grava em duas etapas para a ordem por created_at ficar certa
  const q1 = await sb.from("assistant_messages").insert({ role: "user", content: message }).select().single();
  if (q1.error) return json(req, 500, { error: q1.error.message });
  const q2 = await sb.from("assistant_messages").insert({ role: "assistant", content: reply || "(sem resposta)", created_at: new Date(new Date(q1.data.created_at).getTime() + 1).toISOString() }).select().single();
  if (q2.error) return json(req, 500, { error: q2.error.message });
  return json(req, 200, { reply, messages: [q1.data, q2.data], used: (count ?? 0) + 1, limit });
});
