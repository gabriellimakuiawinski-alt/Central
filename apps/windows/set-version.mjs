// Usado pelo workflow: põe a versão da tag (v1.2.3) no tauri.conf.json, no Cargo.toml e no user agent.
import fs from 'node:fs';
const ver = (process.argv[2] || '1.0.0').replace(/^v/, '');
if (!/^\d+\.\d+\.\d+$/.test(ver)) throw new Error('versão inválida: ' + ver);
const p = 'src-tauri/tauri.conf.json';
const c = JSON.parse(fs.readFileSync(p, 'utf8'));
c.version = ver;
c.app.windows[0].userAgent = c.app.windows[0].userAgent.replace(/CentralWindows\/[\d.]+/, 'CentralWindows/' + ver);
fs.writeFileSync(p, JSON.stringify(c, null, 2));
const t = 'src-tauri/Cargo.toml';
fs.writeFileSync(t, fs.readFileSync(t, 'utf8').replace(/^version = "[^"]*"/m, `version = "${ver}"`));
console.log('versão', ver);
