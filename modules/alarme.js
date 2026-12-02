// Alarme nativo: cria alarmes no relógio do Android a partir do app. Só funciona dentro do app Android
// (Capacitor + plugin CentralAlarm); no site e no PWA a lista fica salva e o botão explica o porquê.
import { C, M, rows, ins, upd, del, put, drop, e, head, empty, WEEK, SVG } from './ctx.js';

const native = () => window.Capacitor?.isNativePlatform?.() && window.Capacitor?.Plugins?.CentralAlarm;
const hm = (a) => `${String(a.hour).padStart(2, '0')}:${String(a.minute).padStart(2, '0')}`;
// Android usa Calendar.SUNDAY = 1 … SATURDAY = 7
const toAndroidDays = (wd) => (wd || []).map((d) => d + 1);
async function setNative(a) {
  const p = native();
  if (!p) throw new Error('Criar alarme no relógio só funciona no app Android da Central.');
  await p.setAlarm({ hour: a.hour, minute: a.minute, label: a.label, days: toAndroidDays(a.weekdays), skipUi: true });
}

export const mod = {
  id: 'alarme', name: 'Alarme', group: 'IA e nativo', desc: 'Alarmes no relógio do Android',
  icon: '<circle cx="12" cy="13" r="7"/><path d="M12 10v3l2 2M5 4 2.5 6.5M19 4l2.5 2.5"/>',
  tables: ['alarms'],
  async load() { M.alarms = await rows('alarms', 'hour', true); },
  view() {
    const nat = native();
    return head('Alarme', '<button class="btn primary" data-action="al-new">+ Alarme</button>') + `
    ${nat ? '<div class="notice">App Android: os alarmes vão direto para o relógio do celular.</div>' : '<div class="notice">Você está no site. A lista fica salva aqui, mas o alarme só é criado no relógio quando você abrir pelo app Android da Central. No site, use lembretes com horário (chegam como notificação).</div>'}
    <div class="stack">${M.alarms.sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute)).map((a) => `<div class="card item ${a.active ? '' : 'off'}"><div><div class="t num al-t">${hm(a)}</div><div class="small muted">${e(a.label)} · ${(a.weekdays || []).length ? a.weekdays.slice().sort().map((d) => WEEK[d]).join(', ') : 'uma vez'}</div></div>
      <div class="row">${nat ? `<button class="btn sm primary" data-action="al-push" data-id="${a.id}">Criar no relógio</button>` : ''}<button class="btn sm" data-action="al-edit" data-id="${a.id}">Editar</button></div></div>`).join('') || empty('Nenhum alarme salvo.')}</div>
    ${nat ? '<div class="row" style="margin-top:12px"><button class="btn" data-action="al-show">Abrir alarmes do relógio</button></div>' : ''}
    <p class="small muted">O Android não deixa um app apagar ou editar alarmes que já estão no relógio: para mudar um, ajuste no app Relógio.</p>`;
  },
};
function form(a = {}) {
  const rem = (C.reminders() || []).filter((r) => r.remind_at && !r.done_at && new Date(r.remind_at) > new Date()).slice(0, 20);
  const wos = (M.workouts || []);
  return `<form data-form="al" class="stack"><input type="hidden" name="id" value="${e(a.id || '')}">
    ${!a.id && (rem.length || wos.length) ? `<label>Usar como base<select data-action-change="al-from"><option value="">—</option>${rem.length ? `<optgroup label="Lembretes com horário">${rem.map((r) => `<option value="r:${r.id}">${e(r.title)} · ${C.fmtTs(r.remind_at)}</option>`).join('')}</optgroup>` : ''}${wos.length ? `<optgroup label="Treinos (nos dias do treino)">${wos.map((w) => `<option value="w:${w.id}">${e(w.name)}</option>`).join('')}</optgroup>` : ''}</select></label>` : ''}
    <label>Nome*<input name="label" required maxlength="60" value="${e(a.label || '')}" placeholder="Ex.: Acordar"></label>
    <label>Horário*<input name="time" type="time" required value="${a.hour != null ? hm(a) : '07:00'}"></label>
    <div><div class="small muted" style="margin-bottom:6px">Repetir</div><div class="row wd">${WEEK.map((n, i) => `<label class="chip"><input type="checkbox" name="wd${i}" ${(a.weekdays || []).includes(i) ? 'checked' : ''}>${n}</label>`).join('')}</div></div>
    <label class="switch"><input type="checkbox" name="active" ${a.active !== false ? 'checked' : ''}><span>Ativo</span></label>
    <div class="row"><button class="btn primary">${native() ? 'Salvar e criar no relógio' : 'Salvar'}</button>${a.id ? `<button type="button" class="btn danger" data-action="al-del" data-id="${a.id}">Excluir</button>` : ''}</div></form>`;
}
export const actions = {
  'al-new': () => C.openModal('Novo alarme', form()),
  'al-edit': (el) => C.openModal('Editar alarme', form(M.alarms.find((a) => a.id === el.dataset.id))),
  'al-del': (el) => C.guard(async () => { if (!(await C.confirmModal('Excluir este alarme da lista? (o do relógio continua até você apagar lá)'))) return; await del('alarms', el.dataset.id); drop(M.alarms, el.dataset.id); C.closeModal(); C.route(); }),
  'al-push': (el) => C.guard(async () => { await setNative(M.alarms.find((a) => a.id === el.dataset.id)); C.toast('Alarme criado no relógio'); }),
  'al-show': () => C.guard(async () => { await native()?.showAlarms(); }),
};
export function onChange(el) {
  if (el.dataset.actionChange !== 'al-from') return false;
  const [k, id] = el.value.split(':'), f = el.form;
  if (k === 'r') { const r = (C.reminders() || []).find((x) => x.id === id); if (r) { const d = new Date(r.remind_at); f.label.value = r.title.slice(0, 60); f.time.value = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; } }
  if (k === 'w') { const w = (M.workouts || []).find((x) => x.id === id); if (w) { f.label.value = ('Treino: ' + w.name).slice(0, 60); for (let i = 0; i < 7; i++) f['wd' + i].checked = (w.weekdays || []).includes(i); } }
  return true;
}
export const forms = {
  al: async (f, d) => {
    const [h, m] = String(d.time || '07:00').split(':').map(Number);
    const obj = { label: d.label.trim(), hour: h, minute: m, weekdays: WEEK.map((_, i) => (d['wd' + i] ? i : -1)).filter((i) => i >= 0), active: !!d.active };
    const row = d.id ? await upd('alarms', d.id, obj) : await ins('alarms', obj);
    put(M.alarms, row);
    if (native() && row.active) { await setNative(row); C.toast('Alarme criado no relógio'); } else C.toast('Alarme salvo');
    C.closeModal(); C.route();
  },
};
export const _icon = SVG;
