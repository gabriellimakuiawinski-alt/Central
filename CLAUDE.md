# Central

App pessoal (PWA) do Gabriel, tudo-em-um: o trabalho com sites (clientes, projetos, pagamentos, despesas, acessos, Lead Finder) e a vida pessoal (treino, tempo, notícias, foco, escola, hábitos, notas, atalhos, finanças, agenda, assistente de IA, alarme). Uso individual, em português do Brasil. Também vira app Windows (Tauri) e Android (Capacitor), que abrem o site publicado.

## Stack
- Front-end estático, sem build: `index.html`, `app.js` (telas e lógica), `crypto.js` (cofre e biometria), `extras.js` (Pix, Google Drive, cronômetro, checklist), `styles.css`, `sw.js`, `manifest.webmanifest`, `drive-callback.html/.js` (retorno do login do Google).
- `vendor/qrcode.mjs` é o qrcode-generator 2.0.4 (MIT) copiado localmente.
- `vendor/supabase.js` é o supabase-js v2 (UMD) copiado localmente (a CSP só permite scripts de 'self').
- Backend: Supabase, projeto **Central** (ref `llpbtrobjfszgzlvdogr`, região sa-east-1, plano gratuito). URL e chave publishable estão em `config.js` (a chave pública é feita para ficar no navegador).
- Hospedagem: GitHub Pages, publicado em https://gabriellimakuiawinski-alt.github.io/Central/ (repo gabriellimakuiawinski-alt/Central, branch main, pasta raiz). Primeiro cadastro já feito (a vaga única está ocupada).

## Visual (refeito em 02/12/2026: minimalista)
- O usuário achou o visual de vidro/manchas/brilhos com "cara de AI slop" e pediu algo minimalista. O novo visual fica em **`minimal.css`**, carregado depois do `styles.css` e sobrescrevendo-o (para voltar ao antigo, basta tirar o `<link>` do index.html).
- Estilo dos apps nativos da Apple: fundo liso (claro `#f2f2f7`, escuro `#000`), superfícies sólidas (`--surface`, `--surface2`, `--fill`, `--sep`), sem sombras, gradientes, brilhos, manchas (`.aurora` escondida) ou desfoque (só na barra de abas). Fonte do sistema (-apple-system / Segoe UI / Roboto), títulos grandes em negrito. Uma única cor de destaque: `--accent` da paleta escolhida.
- Componentes: listas agrupadas (`.group` + `.g-row` com ícone, título, subtítulo, detalhe à direita e seta), abas como controle segmentado, botões "tinted" (fundo cinza, texto na cor de destaque) e `.btn.primary` sólido. Barra de abas padrão do iOS no celular (ícone + rótulo, ativo na cor de destaque) e barra lateral simples no computador. Dashboard com abas em texto sublinhadas.
- `theme.js` continua aplicando `data-style` (paleta = cor de destaque), `data-mode` e `data-motion`; a escolha de fonte (`data-font`) fica sem efeito, porque o minimal.css usa a fonte do sistema.
- Cores SEMPRE por variável em app.js/leads.js/modules (em SVG, `style="fill:var(--x)"`).
- Respeita `prefers-reduced-motion`.

- **Liquid Glass (02/12/2026, pedido do usuário):** `glass.css` é carregado depois do `minimal.css` e troca o visual por vidro translúcido (blur, borda de luz), fundo quase liso com leve toque de cor, cor de destaque azul iOS, barra de abas flutuante em pílula e botão grande da IA no Início (`.ai-hero`). O usuário não gosta de gradientes: manter poucos. Para voltar ao visual anterior, tirar o `<link>` do glass.css no index.html.
- **Design do Início (02/12/2026, desenho feito no Claude Design e aprovado pelo usuário):** fundo liso `#0C0F15` com três círculos lisos (`--c1..--c3`, sem gradiente nem desfoque; no claro, tons pastel), acento roxo `#7459D9` (`--accent`; texto de link usa `--link`, mais claro, por contraste), vidro `--gl-*` (fundo 10%, borda 24%, brilho de 38% no topo). No Início (`MOD.home()` em modules/index.js): botão redondo grande "Perguntar à IA" (`.ai-big`, ação `ai-open` abre um painel de vidro com sugestões e campo, via `openModal`; ao enviar vai para `#/m/assistente`) cercado por seis bolhas em órbita (`BUBBLES`: Tempo, Agenda, Notícias, Projetos, Lembretes, Alarme; cada cor é `--ob` da classe `.ob-<id>`), com valores calculados em `bubbleData()`; tocar numa bolha abre a janelinha `#peek` (ações `peek-open`/`peek-close`) com resumo e link "Abrir". Abaixo, cartão de vidro "Hoje" com lembretes de hoje/amanhã e marcar como feito (ação `rem-done`), busca, grupo "Resumo" (próximo compromisso, treino, escola, hábitos, foco) e Acesso rápido (Notas, Atalhos). Barra de baixo em pílula de vidro (68 px, 5 itens com ícone e rótulo; o ativo ganha fundo de vidro); no computador vira barra lateral. Animações respeitam `prefers-reduced-motion`.
- **Tela inicial personalizável (02/12/2026):** preferências só neste aparelho em `localStorage['central.home']` = `{mods, layout, rot}` (`homePrefs()` em modules/index.js). `CATALOG` tem os 12 módulos que podem virar bolha (até `MAX_MODS` = 8, ordem = ordem da roda); `DATA[id]` calcula o texto de cada bolha. Dois jeitos de mostrar: **roda** (bolhas em círculo, posição pela variável CSS `--x/--y` calculada por `posOf`; arrastar para o lado ou os botões ‹ › giram e encaixam em múltiplos de 360/n; `touch-action: pan-y` mantém a rolagem) e **grade** (3 colunas, ou 4 no computador); o botão do cabeçalho alterna e usa View Transitions (`view-transition-name: ob-<id>`, classe `html.vt-layout`) para as bolhas viajarem. Entrada animada só ao chegar no Início (`enterNext`). `data-motion="calm"` (Ajustes > Animações) desliga tudo.
- **Ajustes separados (02/12/2026):** `#/ajustes` (`vGeneral()` no app.js, SEM senha): aparência (tema, cor de destaque roxo/verde/vermelho/azul via `data-accent` no theme.js, animações), tela inicial (`MOD.homeSettingsHTML()`), notificações, link para o Dashboard e conta (sair, bloquear). `#/config` (`vSettings()`, COM senha, aba "Configurar" do Dashboard): dados de orçamento/Pix/meta/checklist, segurança (biometria, trocar senha, logins) e backup (Drive, exportar, restaurar). O avatar do Início abre `#/ajustes`.

## Decisões já tomadas
- Login principal: e-mail + senha + 2FA TOTP. Biometria (WebAuthn) é só atalho de desbloqueio no celular; o login normal sempre funciona.
- **Dois níveis de acesso (02/12/2026, pedido do usuário)**: login completo (e-mail + senha + 2FA) só uma vez por aparelho; a sessão fica salva. Ao abrir, a Central entra direto no **Início** (`#/inicio`, bloco "Hoje" + lembretes) e nos módulos pessoais, sem senha. Pedem senha/biometria (que também abre o cofre, `S.dk`): Painel, Clientes, Projetos de clientes, Despesas, Documentos, Lead Finder, Ajustes (`PROTECTED_ROUTES` no app.js) e os módulos com `locked: true` (Finanças pessoais, Segurança). `loadOpen()` carrega app_settings e reminders; `loadProtected()` o resto, só depois do desbloqueio. `lock()` (manual, 5 min parado ou 1 min em segundo plano) tranca só a parte protegida. Com a área bloqueada o assistente não recebe finanças/clientes (`allow_money`). Observação: é uma trava de interface; a sessão do Supabase no aparelho continua válida, como antes.
- O banco exige sessão `aal2` (2FA) em todas as tabelas (política restritiva), RLS por `user_id`, e um trigger em `auth.users` aceita apenas 1 usuário.
- Cofre: uma chave de dados aleatória é protegida pela senha (PBKDF2 600k) e por uma chave de recuperação offline. Senhas dos serviços são cifradas no aparelho (AES-GCM, amarradas ao id do registro). O servidor só vê texto cifrado. Se a senha e a chave de recuperação forem perdidas, as senhas guardadas não são recuperáveis.
- Etapas do projeto: demo, demo_mostrada, pagamento_inicial, producao, confirmacao, pagamento_final, publicacao (as duas últimas podem trocar de ordem). Cada projeto tem preço próprio.
- Sem mensalidade/recorrência por enquanto. Despesas existem para calcular lucro.

## Tabelas (schema public)
vault_keys, clients, projects, project_services, payments, expenses, project_links, activity_log, app_settings, time_entries, reminders, site_checks (+ tabelas `lf_*`). Migrações já aplicadas: schema inicial, links/config/2FA obrigatório, cadastro único, lead finder, `central_fase2` (18/11/2026, arquivo em `supabase/migrations/20261118_central_fase2.sql`).

## Regras ao mexer no código
- Todo texto vindo do usuário vai para o HTML via `esc()`. Nunca usar scripts ou handlers inline (a CSP bloqueia).
- Nunca guardar senha em texto puro, nem em logs. Campo "Observações" do serviço NÃO é criptografado.
- Mudou o schema? Use migração e rode os advisors de segurança do Supabase.
- Ao publicar nova versão, aumente o nome do cache em `sw.js`.

## Checklist de configuração (confirmar)
- Supabase > Authentication > URL Configuration: Site URL = a URL publicada acima (senão e-mails de confirmação/redefinição apontam para o lugar errado).
- Chave de recuperação do cofre guardada offline, fora do celular.
- 2FA TOTP ativo; biometria testada no celular (o login normal deve continuar funcionando).
- App instalado na tela inicial do celular.
- Cadastro de segundo usuário: trigger `apenas_um_usuario` em auth.users conferido e ativo.
- Supabase advisor: só resta "Leaked Password Protection" desligado (precisa de plano Pro; ignorar no plano gratuito).

## Fase 2 (18/11/2026)
- **Pix**: `extras.js` gera o BR Code (CRC16 conferido com o exemplo do Banco Central) e o QR em SVG. Usa `pix_key`, `business_name` e `pix_city` de app_settings. Botão "Pix" em cada pagamento pendente e "Pix de R$ X" no resumo do projeto; a mensagem "Cobrar pagamento" leva o copia e cola.
- **Lead vira cliente**: botão "Virou cliente" na ficha do lead (`convertLead` no app.js, passado ao leads.js pelo `LF.init`). Cria cliente + projeto com `lead_id`, marca o lead como venda concluída e registra no histórico.
- **Mensalidades**: projeto tem `monthly_fee`, `monthly_day`, `monthly_start`, `monthly_end`. `ensureMonthly()` (no loadAll) cria um pagamento `kind='mensalidade'` com `ref_month` por mês até o atual (índice único project_id+kind+ref_month). Mensalidade NÃO entra no saldo do projeto (`paidOf`), mas entra no faturamento.
- **Meta do mês** (`app_settings.monthly_goal`) e mensalidades ativas: cartão no Painel.
- **Checklist de entrega**: modelo em `app_settings.checklist_template` (null = padrão `DEFAULT_CHECKLIST`); marcações em `projects.checklist` ({item: data}). Aba "Entrega" do projeto.
- **Horas**: tabela `time_entries`; aba "Horas" com cronômetro (localStorage `central.timer`, um por vez, chip flutuante) e lançamento manual; mostra valor por hora.
- **Lembretes**: tabela `reminders` (cliente, projeto ou lead); página `#/lembretes`, bloco no Painel e alertas. Também lista as próximas ações dos leads (`lf_companies.next_action_at`).
- **Monitor de sites**: Edge Function `site-check` (`supabase/functions/site-check/`, `verify_jwt` desligado, confere getUser + aal2, mesma proteção SSRF do lf-analyze). Verifica status, tempo, HTTPS e vencimento do domínio (RDAP; registro.br para .br). Roda sozinha 1x/dia ao abrir o app e pelo "verificar agora". Resultados em `site_checks`; alertas no Painel.
- **Backup no Google Drive**: OAuth do Google só no navegador (token implícito, escopo `drive.file`), retorno em `drive-callback.html` (token na sessionStorage da aba). Precisa de um ID de cliente OAuth criado pelo usuário no Google Cloud (passo a passo em Ajustes > Backup); redirecionamento `.../Central/drive-callback.html`. Envio diário ao abrir o app se o token ainda valer; senão aparece alerta e o botão "Enviar agora". CSP libera `https://www.googleapis.com`.
- Pendente de teste com login real: tudo da fase 2 foi testado só na prévia com dados de exemplo; a Edge Function `site-check` está publicada mas não foi chamada com sessão real; o Drive depende do ID de cliente do usuário.

## Pendências / ideias
A lista atualizada (configuração, testes com login real e desenvolvimento) fica no **README.md, seção Pendências**. Manter as duas em sincronia ao concluir algo.
- Principais em aberto (02/12/2026): calendário de vencimentos de domínio/hospedagem dos clientes; Agenda Google com refresh token no servidor (e criar eventos); decidir se Notas vão para o Dashboard; opção de fonte em Ajustes ficou sem efeito no minimal.css; juntar styles.css + minimal.css; primeiro build dos apps no Actions; tudo de 02/12 testado só com banco falso.

## Lead Finder (módulo de prospecção, pessoal — sem relação com a Founders)
- Arquivos: `leads.js` (telas, CRM), `lead-providers.js` (fontes de dados + normalização). Ligado ao `app.js` por `LF.init/view/actions/forms/onChange`; rota `#/leads` e `#/leads/<id>`.
- Fonte gratuita: OpenStreetMap (Nominatim + Overpass) chamada **pelo navegador** (servidores de nuvem são recusados pelo Overpass; testado). Hosts liberados na CSP do `index.html`. Fontes com chave (Google Places) devem ir em Edge Function.
- Banco: tabelas `lf_*` (settings, searches, companies, company_sources, site_analyses, scores, events, tasks, errors, api_usage), mesmo padrão RLS + 2FA. Funções: `lf_begin_search` (limite por hora no servidor), `lf_ingest` (deduplicação: id da fonte, telefone, domínio+nome, nome+proximidade), trigger `lf_log_company_changes` (histórico). Migração em `supabase/migrations/`.
- Regras: nunca mostrar dado fictício; "sem site" = "não encontrado na fonte"; WhatsApp só por clique, um lead por vez, e desativado em "Não contatar"; manter a atribuição do OpenStreetMap.
- Etapas 1 a 4 FEITAS (16/11/2026). Arquivos extras: `lead-score.js` (Lead Score + textos dos achados), `lead-messages.js` (mensagens por modelos, sem IA).
- Análise de sites: Edge Function `lf-analyze` (código em `supabase/functions/lf-analyze/`: `index.ts` sessão+banco, `analyze.ts` núcleo, `guard.ts` proteção SSRF). `verify_jwt` desligado de propósito: a função confere a sessão com `getUser` + `aal2`. Achados em 3 níveis: comprovado, sugestão, inconclusivo (bloqueio ou falta de resposta nunca vira "fora do ar").
- PageSpeed sem chave quase sempre responde "cota esgotada". Para medir desempenho: criar uma chave gratuita da PageSpeed Insights API e salvar como secret `PAGESPEED_API_KEY` da função.
- Lead Score é calculado no navegador a partir do lead (`computeScore`); indício não confirmado vale metade. O usuário confirma "não tem site" na ficha (`site_confirmed`).
- Pesquisas agendadas ficam em `lf_tasks` e rodam só com o app aberto, por toque em Executar (o Overpass recusa servidores de nuvem, então não há execução em segundo plano).
- Google Places: NÃO implementado (exige conta de faturamento). Só há o aviso em Ajustes.
- Pendências: a busca real no Overpass e o fluxo com login real ainda não foram confirmados pelo usuário; a 1ª tentativa dele (São Paulo inteira, "serviços") ficou travada, e por isso o raio padrão virou 2 km e área grande falha rápido.
- A Edge Function `lf-search` no Supabase é um resto desativado (responde 410); pode ser apagada no painel.
- Plano gratuito do Supabase só mantém 2 projetos ativos: em 16/11/2026 o Macacadas Map foi pausado para a Central voltar.


## App pessoal (02/12/2026) — módulos em `modules/`
Plano completo no doc "Plano da Central — app pessoal tudo-em-um" (Claude Docs). Cada módulo é um arquivo em `modules/` que exporta `mod` ({ id, name, group, desc, icon, tables, load(), view(sub), dash(), search(q), summary() }) e, se precisar, `actions`, `forms`, `onChange`, `onInput`. `modules/index.js` registra todos, monta o hub (`#/m`), a busca global (`#/m/busca`) e o bloco "Hoje" do Painel; `modules/ctx.js` tem os utilitários comuns (C = contexto vindo do app.js, M = dados carregados).
- Rotas: `#/inicio` (padrão), `#/m/<id>` (treino, tempo, noticias, foco, projetos, financas, escola, habitos, notas, atalhos, agenda, assistente, alarme, seguranca). Nav: Início, Treino, Escola, **Dashboard** (`#/painel`, título "Visão geral") e Módulos. O Dashboard reúne tudo de sites e dinheiro atrás da senha, com abas (`dashTabs()` no app.js): Visão geral, Clientes, Projetos, Lead Finder, Despesas, Finanças, Segurança, Configurar. Bolinha dourada = bloqueado. Finanças e Segurança saem do hub (ficam só no Dashboard).
- **Início** (`MOD.home()` em modules/index.js), lista agrupada: data + saudação, botões de tema e lembretes, botão principal "Perguntar à IA" (ação `ai-open`, abre o assistente com o campo focado), busca, grupo "Hoje" (próximo compromisso, tempo, treino, próximo prazo da escola, hábitos, foco), Lembretes de hoje e amanhã e Acesso rápido (Notas, Agenda, Notícias, Atalhos). O hub `#/m` também é lista agrupada.
- **Módulo independente**: se o load() falhar (ex.: tabela ainda não existe), só ele mostra "configurar"; o resto funciona. `MOD.hasNewSchema()` testa se `reminders.remind_at` existe — sem a migração nova, o formulário de lembrete esconde horário/repetição e Ajustes esconde Notificações.
- Ao bloquear/sair, `MOD.reset()` apaga os dados dos módulos da memória.
- **Banco**: migração `supabase/migrations/20261202_central_app_pessoal.sql` (tabelas novas com RLS + aal2, colunas novas em app_settings e reminders, `app_config` com versão mínima dos apps, funções do Vault e o agendador pg_cron). Aplicada em 02/12/2026 às 7h30; o agendador já roda.
- **Edge Functions novas** (publicadas em 02/12, `verify_jwt` desligado, conferem getUser + aal2 em `auth.ts`): `news-feed` (lê RSS das fontes, com o guard SSRF), `central-cron` (push de lembretes com horário e repetição, resumo da manhã, monitor dos sites do GitHub; chamada pelo pg_cron a cada 5 min com o header `x-central-cron` = segredo `central_cron_secret` do Vault; também atende o app: `{vapid}`, `{test}`, `{check_sites}`, `{morning_preview}`), `assistant` (IA via API da Anthropic, chave no secret `ANTHROPIC_API_KEY`, modelo em `ANTHROPIC_MODEL`, padrão claude-haiku-5-5). Código comum em `supabase/functions/_shared/` copiado para cada função (o deploy pelo MCP não aceita import de fora da pasta).
- **Push (Web Push)**: chaves VAPID criadas pela própria `central-cron` na 1ª chamada e guardadas no Vault (`central_vapid_public/private`); o app lê a pública pela RPC `central_vapid_public()`. O `sw.js` mostra a notificação e abre a rota certa ao tocar.
- **Tempo**: Open-Meteo direto do navegador (CSP libera api.open-meteo.com e geocoding-api.open-meteo.com). Cidade em app_settings (city, latitude, longitude, timezone).
- **Projetos pessoais**: lista dos repositórios com GitHub Pages vem da API pública do GitHub pelo navegador (CSP libera api.github.com; 60 consultas/h sem login), 1x por dia ao abrir; `central-cron` confere se os sites estão no ar.
- **Agenda Google**: só leitura, token implícito no navegador com o mesmo ID de cliente OAuth do Drive (escopo calendar.readonly; o `drive-callback.js` atende os dois pelo `central.oauth.kind`). Eventos ficam em localStorage (`central.gcal.events`) para o painel. O login do Google não funciona dentro dos apps Windows/Android (WebView); conectar pelo navegador.
- **Hábitos automáticos**: `autoHabit('treino'|'foco'|'escola')` marca hábitos com `auto` quando treino é registrado, foco concluído ou trabalho entregue.
- **Escola**: cada prazo cria/atualiza um lembrete (reminders.source = 'escola') no dia anterior às 18h.
- **Finanças pessoais**: separadas das despesas dos projetos; "Lançar como entrada" importa pagamentos recebidos de clientes (fin_transactions.payment_id único).
- **Backup**: "Exportar tudo" inclui as tabelas dos módulos (`MOD.dumpTables()`), e a restauração também (`MOD.RESTORE_ORDER`).

## Apps Windows e Android (`apps/`)
- Os dois abrem `https://gabriellimakuiawinski-alt.github.io/Central/`, então telas e lógica se atualizam com o push no main (GitHub Pages). Só a "casca" nativa precisa de versão nova.
- `apps/windows`: Tauri 2, instalador NSIS, atualizador (plugin updater) que lê `releases/latest/download/latest.json` e instala versões assinadas. Chave pública no `tauri.conf.json`; a privada vai no secret `TAURI_SIGNING_PRIVATE_KEY` do GitHub.
- `apps/android`: Capacitor 7 + plugin próprio `CentralAlarm` (Java, `apps/android/plugin/`) que cria alarmes no Relógio (AlarmClock.ACTION_SET_ALARM). `scripts/patch-android.mjs` roda depois do `cap add android` (copia plugin e ícones, permissão SET_ALARM, assinatura por variáveis de ambiente, versão).
- `.github/workflows/apps.yml`: tag `v*` (ou Run workflow) gera o instalador do Windows e o APK e publica no Release. Secrets: TAURI_SIGNING_PRIVATE_KEY, TAURI_SIGNING_PRIVATE_KEY_PASSWORD (vazio), ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD (alias `central`).
- Os apps mandam a versão no user agent (`CentralWindows/x.y.z`, `CentralAndroid/x.y.z`); se `app_config.min_version` for maior, o site pede para atualizar.
- Google Play (teste interno) não configurado: precisa de conta de desenvolvedor (taxa única). Hoje o APK é instalado direto.

## Testes locais
Sem acesso ao Supabase real, a interface foi testada com um cliente Supabase falso em memória (Playwright, servindo a pasta com `python3 -m http.server 8080`). Nada disso fica no repositório.
