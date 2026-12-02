# Central

App pessoal tudo-em-um do Gabriel. Junta o trabalho com sites (clientes, projetos, cobranças, Lead Finder) e a vida pessoal (treino, escola, hábitos, notas, agenda, assistente de IA e outros) num só lugar.

- **Site (PWA):** https://gabriellimakuiawinski-alt.github.io/Central/ — instale na tela inicial do celular ou pelo navegador do PC.
- **Apps Windows e Android:** em [Releases](https://github.com/gabriellimakuiawinski-alt/Central/releases/latest) (ainda não gerados, veja as pendências).
- **Configurar o que falta:** [`CONFIGURAR.md`](CONFIGURAR.md).
- **Detalhes técnicos e decisões:** [`CLAUDE.md`](CLAUDE.md).

Status em **02/12/2026**: todas as 10 fases do plano estão no ar. O que falta depende de configurações nas suas contas ou de testes com o login real (lista abaixo).

---

## O que tem

### Acesso
- Login com e-mail, senha e 2FA **uma vez por aparelho**. Depois disso, a Central abre direto.
- **Abre sem senha:** Início e os módulos pessoais.
- **Pede PIN (8 números) ou biometria:** o **Dashboard**, com tudo de sites e dinheiro. O PIN é criado na 1ª vez que o Dashboard é aberto e vale em todos os aparelhos.
- O Dashboard tranca sozinho depois de 5 minutos parado ou 1 minuto com o app em segundo plano. Os módulos pessoais continuam abertos.
- Banco com regras de acesso por linha (RLS) e 2FA obrigatório em todas as tabelas. As senhas de acesso dos projetos ficam num cofre criptografado no aparelho.

### Barra de navegação
**Início · Treino · Escola · Dashboard · Módulos**

### Início
Lista com o dia de hoje:
- botão principal **Perguntar à IA**;
- busca em tudo;
- grupo **Hoje**: próximo compromisso, tempo, treino do dia, próximo prazo da escola, hábitos e foco;
- lembretes de hoje e amanhã;
- acesso rápido a Notas, Agenda, Notícias e Atalhos.

### Módulos pessoais
| Módulo | O que faz |
|---|---|
| Treino | Biblioteca com 876 exercícios com fotos e nomes em português, importação do histórico do Hevy (CSV), treinos por dia da semana, registro de séries e gráfico da carga |
| Tempo | Previsão do dia e da semana (Open-Meteo) |
| Notícias | Manchetes das suas fontes RSS |
| Modo foco | Pomodoro ligado a projetos, matérias e trabalhos, com horas da semana |
| Lembretes | Com horário, repetição e notificação no celular |
| Escola | Trabalhos, provas e prazos por matéria, quadro de status e notas. Cada prazo cria um lembrete na véspera, às 18h |
| Hábitos e metas | Sequência de dias, pontos, níveis e conquistas. Alguns hábitos são marcados sozinhos (treino, foco, entrega) |
| Notas e links | Notas com tags e busca, links salvos por categoria |
| Atalhos | Seus sites e apps num toque |
| Agenda Google | Eventos do Google Calendar (só leitura) |
| Projetos pessoais | Acha sozinho seus repositórios com GitHub Pages e avisa se algum site cair |
| Assistente | IA que responde com base nos seus dados |
| Alarme | Cria alarmes no relógio do Android (só pelo app Android) |

### Dashboard (com PIN)
Visão geral, Clientes, Projetos, Lead Finder, Despesas, Finanças pessoais, Segurança e Configurar (ajustes do Dashboard: orçamento, Pix, backup e segurança). Os ajustes gerais (aparência, tela inicial, notificações e conta) ficam em `#/ajustes`, sem senha.
- **Projetos de clientes:** etapas, pagamentos, Pix com QR, mensalidades, meta do mês, checklist de entrega, horas, monitor de sites e backup no Google Drive.
- **Lead Finder:** prospecção pelo OpenStreetMap, análise de sites, Lead Score e CRM.
- **Finanças pessoais:** entradas e gastos, limite por categoria e importação dos recebimentos de clientes.
- **Segurança:** últimos logins, sair de todos os aparelhos e exportar tudo.

### Notificações
Um agendador no banco roda a cada 5 minutos. Ele envia:
- os lembretes na hora marcada;
- o **resumo da manhã** (padrão 7h): tempo, treino, lembretes, escola e pagamentos;
- um aviso quando algum site seu cai.

### Visual
Minimalista, no estilo dos apps nativos da Apple:
- fundo liso, cartões sólidos e listas agrupadas;
- fonte do sistema e uma só cor de destaque (a da paleta escolhida);
- tema claro ou escuro.

### Plataformas
- **Site/PWA:** atualiza a cada push no `main`.
- **Windows (Tauri):** abre o site e atualiza o próprio app pelos Releases.
- **Android (Capacitor):** abre o site e tem o plugin de alarme.
- Os dois apps são gerados pelo GitHub Actions quando uma tag `v*` é enviada.

---

## Histórico

| Data | O que mudou |
|---|---|
| 07/11/2026 | Primeira publicação: clientes, projetos, pagamentos, despesas e cofre de senhas |
| 16/11/2026 | Lead Finder (etapas 1 a 4) |
| 18/11/2026 | Fase 2: Pix, mensalidades, meta, checklist, horas, lembretes, monitor de sites, backup no Drive |
| 02/12/2026 | App pessoal: 13 módulos novos, notificações push, resumo da manhã, assistente de IA, apps Windows e Android, 3 Edge Functions novas e banco ampliado |
| 02/12/2026 | Acesso em dois níveis (só o Dashboard pede senha), Início novo, barra com Dashboard, visual minimalista |
| 02/12/2026 | Dashboard abre com PIN de 8 números (no lugar da senha); Pix com valor editável (entrada, parcela, qualquer valor) |

---

## Pendências

### Depende de você (configuração)
- [ ] **Notificações:** Ajustes > Notificações > Ativar e Testar, em cada aparelho.
- [ ] **Assistente de IA:** criar a chave em console.anthropic.com, definir um teto de gasto e salvar como secret `ANTHROPIC_API_KEY` no Supabase (Edge Functions > Secrets). Sem ela, o assistente avisa que não está ligado.
- [ ] **Agenda Google:** ativar a Google Calendar API e o escopo `calendar.readonly` no mesmo projeto do Google Cloud do Drive. Se o ID de cliente OAuth do Drive ainda não existe, criar antes.
- [ ] **Apps Windows e Android:** criar os 4 secrets no GitHub (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`) e enviar a tag `v1.0.0`. Os arquivos estão no `chaves-central.zip`, que não vai para o repositório.
- [ ] **Chaves:** guardar o `chaves-central.zip` e a chave de recuperação do cofre fora do PC.
- [ ] **Senha:** salvar num gerenciador de senhas e ativar a biometria no celular (ninguém consegue ver a senha no Supabase; para trocar, use Dashboard > Configurar > Trocar senha, ou o "Send password recovery" do Supabase com a chave de recuperação do cofre).
- [ ] **Primeiros passos:** escolher a cidade em Tempo, abrir a Biblioteca em Treino (ou importar o CSV do Hevy), adicionar fontes em Notícias e cadastrar as matérias em Escola.

### Testar com o login real
- [ ] **PIN do Dashboard:** criar o PIN na 1ª abertura (confirmando uma vez com biometria, senha ou chave de recuperação) e abrir em outro aparelho. Testado só com banco falso; as funções `central_pin_set`/`central_pin_unlock` já estão no Supabase.
- [ ] Tudo o que foi feito em 02/12 só foi testado com um banco falso no navegador (telas, fluxos, tema claro e escuro, celular e computador).
- [ ] Notificação push chegando no celular, resumo da manhã e aviso de site fora do ar.
- [ ] Notícias (Edge Function `news-feed`) e assistente com dados reais.
- [ ] Primeiro build dos apps no GitHub Actions: o APK e o instalador do Windows nunca foram gerados (aqui não dá para baixar o SDK do Android).
- [ ] Itens antigos ainda não confirmados: busca real do Lead Finder no Overpass, restaurar backup, `site-check` com sessão real.

### Para desenvolver
- [ ] **Calendário de vencimentos** de domínio e hospedagem dos clientes. É o único pedaço do plano original que ficou de fora.
- [ ] **Agenda Google com renovação automática do acesso** (refresh token guardado no servidor). Hoje o acesso expira a cada 1 hora e a agenda não entra no resumo da manhã. Criar eventos também está pendente.
- [ ] **Notas sem senha:** decidir se as notas vão para o Dashboard (hoje abrem sem senha).
- [x] **Aparência:** as escolhas de paleta e fonte foram trocadas por tema, cor de destaque e animações (Ajustes).
- [ ] **Limpeza do CSS:** o `styles.css` ainda tem o visual antigo (vidro), sobrescrito pelo `minimal.css`. Juntar os dois depois que o visual novo for aprovado.
- [ ] **Google Play (teste interno):** precisa de conta de desenvolvedor, com taxa única de cerca de US$ 25.
- [ ] **Lead Finder:** Google Places (exige faturamento), chave da PageSpeed Insights (`PAGESPEED_API_KEY`), apagar a função antiga `lf-search` no painel.
- [ ] **Ideias:** Pix/boleto com confirmação automática, Gmail, status de deploy do GitHub.

### Avisos conhecidos do Supabase
- "Leaked Password Protection" desligado: só existe no plano Pro.
- `central_vapid_public()` executável por usuário logado: de propósito, porque só devolve a chave pública das notificações.
