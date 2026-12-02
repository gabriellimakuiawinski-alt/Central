// Central — agendador. Chamado a cada 5 minutos pelo pg_cron do próprio banco (com um segredo guardado no Vault).
// 1) envia o push dos lembretes que chegaram na hora (e reagenda os repetidos);
// 2) envia o resumo da manhã no horário escolhido;
// 3) confere se os sites dos projetos do GitHub estão no ar e avisa quando algum cai.
// Também aceita { test: true } de um usuário logado com 2FA, para testar as notificações.
import webpush from "npm:web-push@3.6.7";
import { json, cors, userClient, serviceClient } from "./auth.ts";
import { safeFetch } from "./guard.ts";

const db = serviceClient();
let vapidReady = false;
async function secret(name: string): Promise<string | null> {
  const { data, error } = await db.rpc("central_secret", { secret_name: name });
  if (error) throw new Error("Vault: " + error.message);
  return data as string | null;
}
async function ensureVapid() {
  if (vapidReady) return;
  let pub = await secret("central_vapid_public"), priv = await secret("central_vapid_private");
  if (!pub || !priv) {
    // Primeira vez: cria o par de chaves do push e guarda no Vault.
    const k = webpush.generateVAPIDKeys();
    for (const [n, v] of [["central_vapid_public", k.publicKey], ["central_vapid_private", k.privateKey]]) {
      const { error } = await db.rpc("central_secret_set", { secret_name: n, secret_value: v });
      if (error) throw new Error("Vault: " + error.message);
    }
    pub = k.publicKey; priv = k.privateKey;
  }
  webpush.setVapidDetails("mailto:gabriel.limakuiawinski@gmail.com", pub, priv);
  vapidReady = true;
}
type Msg = { title: string; body: string; url?: string; tag?: string };
async function pushTo(userId: string, msg: Msg): Promise<number> {
  await ensureVapid();
  const { data: subs } = await db.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("user_id", userId);
  let sent = 0;
  for (const s of subs || []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), { TTL: 3600 });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from("push_subscriptions").delete().eq("id", s.id); // inscrição expirada
      else console.warn("push", code, String((e as Error).message).slice(0, 200));
    }
  }
  return sent;
}
function localParts(tz: string, d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz || "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute), weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}
const addDays = (s: string, n: number) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function nextTime(iso: string, repeat: string): Date {
  const d = new Date(iso);
  const now = Date.now();
  do {
    if (repeat === "daily") d.setUTCDate(d.getUTCDate() + 1);
    else if (repeat === "weekly") d.setUTCDate(d.getUTCDate() + 7);
    else d.setUTCMonth(d.getUTCMonth() + 1);
  } while (d.getTime() <= now);
  return d;
}

async function doReminders() {
  const { data: due, error } = await db.from("reminders").select("id,user_id,title,due_on,remind_at,repeat,project_id,client_id,company_id,source")
    .is("done_at", null).is("pushed_at", null).not("remind_at", "is", null).lte("remind_at", new Date().toISOString()).limit(50);
  if (error) throw new Error(error.message);
  let n = 0;
  for (const r of due || []) {
    const url = r.project_id ? `#/projetos/${r.project_id}` : r.client_id ? `#/clientes/${r.client_id}` : r.company_id ? `#/leads/${r.company_id}` : r.source === "escola" ? "#/m/escola" : "#/lembretes";
    n += await pushTo(r.user_id, { title: "Lembrete", body: r.title, url, tag: "rem-" + r.id });
    if (r.repeat && r.repeat !== "none") {
      const nx = nextTime(r.remind_at, r.repeat);
      await db.from("reminders").update({ remind_at: nx.toISOString(), due_on: nx.toISOString().slice(0, 10) }).eq("id", r.id);
    } else await db.from("reminders").update({ pushed_at: new Date().toISOString() }).eq("id", r.id);
  }
  return n;
}

const WMO: [number[], string][] = [[[0, 1], "céu limpo"], [[2], "parcialmente nublado"], [[3], "nublado"], [[45, 48], "neblina"], [[51, 53, 55, 56, 57], "garoa"], [[61, 63, 65, 66, 67, 80, 81, 82], "chuva"], [[71, 73, 75, 77, 85, 86], "neve"], [[95, 96, 99], "tempestade"]];
async function weather(lat: number, lon: number, tz: string) {
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=${encodeURIComponent(tz)}&forecast_days=1&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max`;
    const r = await fetch(u, { signal: AbortSignal.timeout(6000) });
    const j = await r.json();
    const c = j.daily.weather_code[0], txt = (WMO.find(([l]) => l.includes(c)) || [[], "tempo variável"])[1];
    return `${Math.round(j.daily.temperature_2m_min[0])}° a ${Math.round(j.daily.temperature_2m_max[0])}°, ${txt}, chuva ${j.daily.precipitation_probability_max[0] ?? 0}%`;
  } catch { return null; }
}
async function morningText(st: Record<string, unknown>, lp: ReturnType<typeof localParts>) {
  const uid = st.user_id as string, day = lp.date, lines: string[] = [];
  if (st.latitude != null && st.longitude != null) { const w = await weather(st.latitude as number, st.longitude as number, (st.timezone as string) || "America/Sao_Paulo"); if (w) lines.push(`Tempo: ${w}`); }
  const [wo, rem, sch, hab, pay] = await Promise.all([
    db.from("workouts").select("name,weekdays").eq("user_id", uid),
    db.from("reminders").select("title,due_on").eq("user_id", uid).is("done_at", null).lte("due_on", day).order("due_on").limit(6),
    db.from("school_tasks").select("title,due_on,kind").eq("user_id", uid).neq("status", "entregue").gte("due_on", day).lte("due_on", addDays(day, 2)).order("due_on").limit(5),
    db.from("habits").select("id").eq("user_id", uid).eq("archived", false),
    db.from("payments").select("amount,due_date").eq("user_id", uid).is("paid_at", null).lte("due_date", day).limit(20),
  ]);
  const ws = (wo.data || []).filter((w) => (w.weekdays || []).includes(lp.weekday)).map((w) => w.name);
  lines.push(ws.length ? `Treino: ${ws.join(" + ")}` : "Treino: descanso");
  const rs = rem.data || [];
  if (rs.length) lines.push(`Lembretes: ${rs.slice(0, 3).map((r) => r.title).join("; ")}${rs.length > 3 ? ` (+${rs.length - 3})` : ""}`);
  const ss = sch.data || [];
  if (ss.length) lines.push(`Escola: ${ss.map((s) => `${s.title} (${s.due_on === day ? "hoje" : s.due_on === addDays(day, 1) ? "amanhã" : s.due_on.slice(8) + "/" + s.due_on.slice(5, 7)})`).join("; ")}`);
  const ps = pay.data || [];
  if (ps.length) lines.push(`${ps.length} pagamento${ps.length > 1 ? "s" : ""} de cliente vencendo ou atrasado${ps.length > 1 ? "s" : ""}`);
  if ((hab.data || []).length) lines.push(`${hab.data!.length} hábito${hab.data!.length > 1 ? "s" : ""} para marcar hoje`);
  return lines.join("\n");
}
async function doMorning() {
  const { data } = await db.from("app_settings").select("user_id,morning_enabled,morning_hour,morning_sent_on,timezone,latitude,longitude").eq("morning_enabled", true);
  let n = 0;
  for (const st of data || []) {
    const lp = localParts(st.timezone || "America/Sao_Paulo");
    if (lp.hour !== Number(st.morning_hour ?? 7) || st.morning_sent_on === lp.date) continue;
    await db.from("app_settings").update({ morning_sent_on: lp.date }).eq("user_id", st.user_id);
    const body = await morningText(st, lp);
    n += await pushTo(st.user_id, { title: "Bom dia — resumo de hoje", body, url: "#/inicio", tag: "morning" });
  }
  return n;
}
async function doSites(onlyUser?: string) {
  const since = new Date(Date.now() - (onlyUser ? 60e3 : 6 * 3600e3)).toISOString();
  let q = db.from("gh_projects").select("id,user_id,repo,pages_url,online,down_notified_at,checked_at").eq("hidden", false).not("pages_url", "is", null)
    .or(`checked_at.is.null,checked_at.lt.${since}`).limit(onlyUser ? 40 : 15);
  if (onlyUser) q = q.eq("user_id", onlyUser);
  const { data } = await q;
  let n = 0;
  for (const g of data || []) {
    let ok = false, status: number | null = null, ms: number | null = null;
    try { const r = await safeFetch(g.pages_url, { maxBytes: 60_000, timeoutMs: 10_000 }); status = r.status; ms = r.ms; ok = r.status < 400; } catch { ok = false; }
    const patch: Record<string, unknown> = { online: ok, status, ms, checked_at: new Date().toISOString() };
    if (!ok && !g.down_notified_at) { patch.down_notified_at = new Date().toISOString(); n += await pushTo(g.user_id, { title: "Site fora do ar", body: `${g.repo} não respondeu${status ? " (erro " + status + ")" : ""}.`, url: "#/m/projetos", tag: "site-" + g.id }); }
    if (ok && g.down_notified_at) { patch.down_notified_at = null; n += await pushTo(g.user_id, { title: "Site voltou", body: `${g.repo} está no ar de novo.`, url: "#/m/projetos", tag: "site-" + g.id }); }
    await db.from("gh_projects").update(patch).eq("id", g.id);
  }
  return n;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, 405, { error: "Método não permitido." });
  const cronHeader = req.headers.get("x-central-cron");
  if (cronHeader) {
    const expected = await secret("central_cron_secret");
    if (!expected || cronHeader !== expected) return json(req, 401, { error: "não autorizado" });
    const out: Record<string, unknown> = {};
    for (const [k, f] of [["reminders", doReminders], ["morning", doMorning], ["sites", doSites]] as const) {
      try { out[k] = await f(); } catch (e) { out[k] = "erro: " + String((e as Error).message).slice(0, 200); }
    }
    return json(req, 200, out);
  }
  const auth = await userClient(req);
  if (auth instanceof Response) return auth;
  const body = await req.json().catch(() => ({}));
  if (body.vapid) {
    try { await ensureVapid(); return json(req, 200, { key: await secret("central_vapid_public") }); }
    catch (e) { return json(req, 500, { error: (e as Error).message }); }
  }
  if (body.test) {
    try {
      const sent = await pushTo(auth.userId, { title: "Central", body: "Notificações funcionando neste aparelho.", url: "#/config", tag: "test" });
      return json(req, 200, { sent });
    } catch (e) { return json(req, 500, { error: (e as Error).message }); }
  }
  if (body.check_sites) {
    try { await doSites(auth.userId); return json(req, 200, { ok: true }); }
    catch (e) { return json(req, 500, { error: (e as Error).message }); }
  }
  if (body.morning_preview) {
    const { data: st } = await auth.sb.from("app_settings").select("*").maybeSingle();
    if (!st) return json(req, 200, { text: "" });
    return json(req, 200, { text: await morningText(st, localParts(st.timezone || "America/Sao_Paulo")) });
  }
  return json(req, 400, { error: "Pedido inválido." });
});
