# Configurar o app pessoal da Central (feito em 02/12/2026)

O código de todas as fases está pronto. Faltam só os passos que dependem de você (acesso ao GitHub, ao painel do Supabase e às suas contas). Faça na ordem; cada passo é independente do seguinte, e a Central continua funcionando no meio do caminho.

## 1. Enviar o código para o GitHub (5 min)
No PC, na pasta `D:\Central`:

**Opção A — pelo patch (mantém o histórico):**
```
git checkout main
git pull
git am caminho\para\0001-central-app-pessoal.patch
git push
```

**Opção B — pelo zip:** extraia `central-app-pessoal.zip` por cima de `D:\Central` (substituindo os arquivos), depois:
```
git add -A
git commit -m "App pessoal: módulos, push, apps Windows e Android"
git push
```
O GitHub Pages publica sozinho em poucos minutos. Sem o passo 2, os módulos novos aparecem com o aviso "configurar" e todo o resto funciona igual.

## 2. Criar as tabelas novas no banco (2 min)
Escolha um:
- **Pelo Claude:** peça "aplica a migração 20261202_central_app_pessoal.sql da Central" e aprove quando o Supabase perguntar. (Foi isso que ficou travado à noite: o Supabase pediu confirmação e não tinha ninguém para responder.)
- **Pelo painel:** Supabase > projeto Central > SQL Editor > New query > cole o conteúdo de `supabase/migrations/20261202_central_app_pessoal.sql` > Run.

Isso cria as tabelas (com RLS e 2FA obrigatório, igual às outras), o agendador que roda a cada 5 minutos e o segredo dele no Vault. Depois, rode os advisors de segurança do Supabase para conferir.

As 3 Edge Functions novas (`news-feed`, `central-cron`, `assistant`) **já estão publicadas**.

## 3. Ligar as notificações (1 min, em cada aparelho)
Abra a Central > Ajustes > Notificações > **Ativar** > **Testar**. No celular, faça isso com o app instalado na tela inicial. Escolha também o horário do resumo da manhã (padrão 7h).

## 4. Primeiros passos nos módulos
- **Tempo:** Módulos > Tempo > escolha sua cidade.
- **Treino:** Módulos > Treino > "Carregar 53 exercícios básicos", depois crie os treinos e marque os dias da semana.
- **Notícias:** "Adicionar fontes sugeridas" (g1, BBC Brasil, Tecnoblog, Canaltech, Olhar Digital) ou cadastre as suas.
- **Projetos pessoais:** confirme a conta `gabriellimakuiawinski-alt` (pode adicionar as outras contas suas).
- **Escola:** cadastre as matérias; cada prazo cria um lembrete na véspera, às 18h.

## 5. Assistente de IA (opcional, tem custo por uso)
1. Crie uma chave em https://console.anthropic.com (API Keys) e, em Billing > Limits, defina um teto baixo (ex.: US$ 5/mês).
2. Supabase > Edge Functions > Secrets > adicione `ANTHROPIC_API_KEY` com a chave.
3. Na Central, Assistente > Ajustes: o limite padrão é 30 perguntas por 24 h.

Escolhi a API da Anthropic (modelo Haiku, o mais barato) porque era uma decisão em aberto no plano. Para trocar o modelo, crie o secret `ANTHROPIC_MODEL`.

## 6. Agenda Google (só leitura)
Usa o mesmo projeto do Google Cloud do backup no Drive:
1. "APIs e serviços" > "Biblioteca" > ative a **Google Calendar API**.
2. "Tela de consentimento OAuth" > Escopos > adicione `.../auth/calendar.readonly`.
3. Na Central, Módulos > Agenda Google > Conectar.

Se o backup no Drive ainda não foi configurado, siga primeiro Ajustes > Backup > "Como configurar".

## 7. Apps Windows e Android (10 min, uma vez)
As chaves de assinatura estão no arquivo separado `chaves-central.zip` (**não** coloque esse arquivo no repositório).
1. GitHub > repositório Central > Settings > Secrets and variables > Actions > New repository secret. Crie:
   - `TAURI_SIGNING_PRIVATE_KEY` = conteúdo do arquivo `tauri-updater.key`
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` = deixe vazio (se o GitHub não aceitar vazio, não crie este)
   - `ANDROID_KEYSTORE_BASE64` = conteúdo do arquivo `central-android.jks.base64.txt`
   - `ANDROID_KEYSTORE_PASSWORD` = conteúdo do arquivo `android-password.txt`
2. Gere a primeira versão: `git tag v1.0.0` e `git push origin v1.0.0` (ou Actions > "Apps (Windows e Android)" > Run workflow).
3. Em ~15 minutos aparece em Releases: o instalador `.exe` do Windows e o `Central-v1.0.0.apk`.
4. Guarde `chaves-central.zip` num lugar seguro fora do PC (pendrive ou nuvem com senha). Sem a chave do Android, o app instalado não aceita atualização por cima.

Depois disso:
- **Telas novas** chegam nos dois apps sozinhas a cada push (eles abrem o site).
- **Versão nova do app** (só quando mudar algo nativo): crie outra tag (`v1.0.1`…). O Windows se atualiza sozinho ao abrir; no Android, baixe o APK novo do Release.
- Para obrigar apps antigos a atualizar: no Supabase, mude `app_config.min_version`.

Observações:
- O Windows pode mostrar "o Windows protegeu o computador" na 1ª instalação (sem certificado pago). Clique em "Mais informações" > "Executar assim mesmo".
- O login do Google (Drive e Agenda) não funciona dentro dos apps; conecte pelo navegador.
- O alarme no relógio só funciona no app Android. No site, use lembretes com horário (chegam como notificação).
- Google Play (teste interno) não foi configurado: precisa de conta de desenvolvedor (taxa única de cerca de US$ 25).
