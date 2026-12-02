// Central — notícias: lê os feeds RSS/Atom das fontes ativas do usuário e devolve as manchetes ordenadas por data.
// Só para quem está logado com 2FA. Busca com a mesma proteção SSRF do resto da Central.
import { json, cors, userClient } from "./auth.ts";
import { safeFetch } from "./guard.ts";

const entities = (s: string) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
// texto puro: tira CDATA, decodifica entidades (muitos feeds mandam o HTML escapado) e só depois remove as tags
const decode = (s: string) => entities(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const tag = (block: string, name: string) => { const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i")); return m ? m[1] : ""; };

const iso = (v: string) => { const t = Date.parse(decode(v)); return isNaN(t) ? null : new Date(t).toISOString(); };

function parse(xml: string, source: string) {
  const out: { title: string; link: string; date: string | null; summary: string; source: string }[] = [];
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  for (const it of items) {
    const title = decode(tag(it, "title"));
    let link = decode(tag(it, "link"));
    if (!link) link = decode(tag(it, "guid"));
    const d = tag(it, "pubDate") || tag(it, "dc:date");
    const summary = decode(tag(it, "description")).slice(0, 220);
    if (title && /^https?:\/\//.test(link)) out.push({ title: title.slice(0, 300), link, date: d ? iso(d) : null, summary, source });
  }
  if (!items.length) {
    for (const it of xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || []) {
      const title = decode(tag(it, "title"));
      const lm = it.match(/<link[^>]*href="([^"]+)"[^>]*>/i);
      const d = tag(it, "updated") || tag(it, "published");
      const summary = decode(tag(it, "summary") || tag(it, "content")).slice(0, 220);
      if (title && lm && /^https?:\/\//.test(lm[1])) out.push({ title: title.slice(0, 300), link: lm[1], date: d ? iso(d) : null, summary, source });
    }
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return json(req, 405, { error: "Método não permitido." });
  const auth = await userClient(req);
  if (auth instanceof Response) return auth;
  const { data: sources, error } = await auth.sb.from("news_sources").select("name,url").eq("active", true).limit(15);
  if (error) return json(req, 500, { error: error.message });
  const failed: string[] = [];
  const lists = await Promise.all((sources || []).map(async (s) => {
    try {
      const r = await safeFetch(s.url, { maxBytes: 1_500_000, timeoutMs: 9000 });
      if (r.status >= 400) throw new Error(String(r.status));
      return parse(r.body, s.name).slice(0, 25);
    } catch { failed.push(s.name); return []; }
  }));
  const seen = new Set<string>();
  const items = lists.flat().filter((i) => { const k = i.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 80);
  return json(req, 200, { items, failed });
});
