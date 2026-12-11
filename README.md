# Clínica+

Webapp de gestão para clínicas de saúde: agenda por profissional, clientes, estoque de insumos, caixa e relatório de horas atendidas × ociosas. Multi-clínica (cada clínica tem seus próprios dados), pronto para a Vercel.

**Stack:** Next.js 16 (App Router, Server Actions) · TypeScript · Tailwind CSS 4 · Prisma 6 · PostgreSQL · sessão JWT em cookie httpOnly (`jose` + `bcryptjs`).

## Funcionalidades

| Módulo | O que faz |
|---|---|
| **Contas e perfis** | Cada pessoa tem uma **conta própria, independente de clínica**. Profissionais de saúde têm perfil (especialidade, registro no conselho, apresentação) e podem se cadastrar sem estar em nenhuma clínica. |
| **Vínculos com clínicas** | O acesso a uma clínica é feito por **vínculo** (perfil *Administrador*, *Profissional de saúde* ou *Atendente*). Uma conta pode ter vínculos com várias clínicas e escolhe em qual está atuando (“Minhas clínicas”). Se o e-mail já tem conta, a clínica envia um **convite** que precisa ser aceito; senão, a conta é criada já vinculada. Quem cria uma clínica vira seu administrador (e pode marcar que também atende). A clínica sempre mantém ao menos um administrador ativo. |
| **Senhas** | Não há “esqueci minha senha” nem envio de mensagens. A senha é redefinida por um administrador, que gera uma **senha provisória** para entregar pessoalmente: a pessoa é desconectada de todos os aparelhos e precisa criar uma senha nova no próximo login. O **administrador da clínica** só redefine a senha de quem atua apenas na clínica dele; quem atua em mais de uma clínica só pode ser atendido pelo **administrador do app** (painel `/admin`, que também ativa/desativa contas e não mostra dados de pacientes). Cada redefinição fica registrada com autor, data e hora. |
| **Isolamento entre clínicas** | Clientes, agenda, prontuários, estoque e caixa pertencem à clínica. Tudo é lido e gravado **somente no contexto da clínica ativa**, e o vínculo é revalidado no banco a cada requisição: pacientes da clínica A nunca aparecem na clínica B, nem por link direto. Ao desvincular alguém, o acesso some na hora. Para um profissional em várias clínicas, compromissos em outra clínica só bloqueiam o horário (sem expor paciente ou clínica), e a disponibilidade não pode se sobrepor entre clínicas. |
| **Disponibilidade** | Cada profissional informa sua grade semanal (várias faixas por dia, ex.: 08–12 e 14–18). O admin pode editar a de qualquer profissional. |
| **Bloqueios de agenda** | Férias, folgas e feriados, de um profissional ou da clínica inteira, por dia inteiro ou faixa de horário. Nesses períodos não há horários livres, agendar é recusado e as horas não contam como ociosas. |
| **LGPD** | Consentimento do paciente (registro e revogação, com autor e data); registro de **quem visualizou** anamnese, histórico de consultas e prontuários (aba visível ao administrador); alterações nos dados cadastrais também entram no histórico com antes/depois. |
| **Documentos para impressão** | Na tela da consulta: **receita**, **pedido de exame** e **atestado** (só o profissional da consulta; o texto é escrito pelo médico e impresso exatamente como digitado, com os dias de afastamento também por extenso) e **declaração de comparecimento** (qualquer perfil, depois que a consulta começou, com o horário real). Saem em A4 com o timbre da clínica, assinatura com especialidade e registro, e número sequencial por clínica. Ficam guardados para reimpressão e cada emissão entra no histórico. Atendentes não veem documentos clínicos. |
| **Confirmações** | Lista das consultas do dia seguinte (ou de qualquer dia) com horário, paciente, telefone e profissional, botões de confirmar e cancelar, progresso e versão para imprimir. Sem envio de mensagens. |
| **Exportação LGPD** | O administrador gera, a pedido do paciente, o relatório completo dos dados dele (cadastro, consentimento, anamnese, consultas e registros, documentos, pagamentos, acessos e histórico) para imprimir/salvar em PDF ou baixar em JSON. A exportação fica registrada. |
| **Agenda** | Visão diária (todos os profissionais lado a lado) ou semanal (um profissional). Mostra a disponibilidade, os agendamentos por status e os horários livres clicáveis. O profissional vê só a própria agenda; atendente e admin veem a de todos. Ao agendar, o sistema sugere horários livres e bloqueia conflitos (permite “encaixe” fora da grade). |
| **Ficha de anamnese** | Uma por cliente: queixa principal, história da doença atual, antecedentes pessoais e familiares, cirurgias, alergias, medicamentos, hábitos e observações. Editada por profissionais de saúde. |
| **Registro da consulta** | Em cada consulta o profissional responsável registra **análise, tratamento, receita e indicação**. Na ficha do cliente, o profissional vê a anamnese e o histórico de todas as consultas com seus registros. |
| **Datas do agendamento** | Agendado em, confirmação de comparecimento, cancelamento (com motivo), falta, início e fim reais da consulta — preenchidos automaticamente pelos botões de status e corrigíveis manualmente. Exibidos no fuso da clínica (`America/Sao_Paulo` por padrão). |
| **Histórico de alterações** | Toda inclusão/alteração na anamnese, no registro da consulta, no agendamento (status, horários, valor) e nos pagamentos grava data/hora, autor, perfil e o valor **antes e depois** de cada campo. |
| **Atendimento** | Confirmar, marcar como atendido, falta, cancelar, remarcar; registrar pagamento (vai para o caixa) e insumos usados (baixa no estoque). Mostra recebido − custo de insumos = margem. |
| **Estoque** | Produtos com unidade, estoque mínimo e **custo médio ponderado**. Movimentações: compra (pode lançar a despesa no caixa automaticamente), uso/consumo, ajustes de entrada e saída/perda. Alerta de reposição. |
| **Financeiro** | Entradas e saídas por mês, saldo, por categoria e por forma de pagamento, custo dos insumos consumidos no período. Lançamentos manuais (aluguel, salários etc.). |
| **Horas trabalhadas** | Por profissional e período: disponível, atendido, **ocioso**, agendado futuro, faltas e taxa de ocupação. |

### Permissões

| | Admin | Atendente | Profissional |
|---|:-:|:-:|:-:|
| Agenda de todos | ✔ | ✔ | só a própria |
| Agendar / remarcar / status | ✔ | ✔ | só na própria agenda |
| Valor da consulta, pagamento (método e data/hora) | ✔ | ✔ | — |
| Dados básicos do cliente | ✔ | ✔ | ✔ |
| Ficha de anamnese | leitura | — | leitura e edição |
| Registro da consulta (análise, tratamento, receita, indicação) | leitura | — | leitura; edição só nas próprias consultas |
| Iniciar / finalizar consulta | ✔ | — | só as próprias |
| Clientes | ✔ | ✔ | ✔ |
| Estoque: registrar uso | ✔ | ✔ | ✔ |
| Estoque: produtos, compras, ajustes | ✔ | — | — |
| Disponibilidade | de todos | — | a própria |
| Financeiro, Equipe, Serviços, Clínica | ✔ | — | — |
| Relatório de horas | de todos | — | o próprio |

### Como o tempo ocioso é calculado

- **Disponível** = soma das faixas da disponibilidade semanal em cada dia do período.
- **Atendido** = duração dos agendamentos com status *Atendido*.
- **Bloqueado** = parte da disponibilidade que caiu em férias, folgas ou feriados; é descontada do disponível.
- **Ocioso** = disponibilidade **já transcorrida** (até agora) em que o profissional não estava em atendimento concluído. Horários vagos e faltas contam como ociosos.
- **Ocupação** = atendido dentro da disponibilidade ÷ disponibilidade transcorrida.

Horários são gravados em UTC e exibidos no fuso da clínica (padrão `America/Sao_Paulo`, configurável em *Clínica*).

## Rodando localmente

```bash
cp .env.example .env      # ajuste DATABASE_URL, DIRECT_URL e SESSION_SECRET
npm install
npm run db:migrate        # cria as tabelas
npm run db:seed           # opcional: dados de demonstração
npm run dev
```

Logins do seed (senha `demo1234`):

| E-mail | Situação |
|---|---|
| `admin@demo.com` | Administradora da Clínica Demo Saúde |
| `recepcao@demo.com` | Atendente da Clínica Demo Saúde |
| `carlos@demo.com` | Profissional da Clínica Demo Saúde |
| `beatriz@demo.com` | Profissional vinculada a **duas** clínicas (Demo Saúde e Bem-Estar) |
| `adminb@demo.com` | Administrador da Clínica Bem-Estar (B), que tem um paciente exclusivo |
| `paulo@demo.com` | Profissional com perfil, **sem vínculo** com clínica |
| `master@demo.com` | Administrador do app (com `SUPERADMIN_EMAILS="master@demo.com"` no `.env`) |

## Testes

```bash
createdb clinica_test        # uma vez; o nome precisa conter "test"
npm test                     # Vitest: unidade + integração com Postgres
```

- `tests/unit`: datas e fuso, intervalos, valores em reais, diff da auditoria.
- `tests/integration`: horários livres, conflitos entre clínicas, bloqueios, relatório de horas, **isolamento entre clínicas** (sessão, vínculos, convites, pacientes, anamnese, prontuário), consentimento e registro de acesso. Só a leitura do cookie é simulada; a validação do vínculo no banco é a real.
- O banco de teste vem de `TEST_DATABASE_URL` (padrão `postgresql://postgres:postgres@localhost:5432/clinica_test`). As migrações são aplicadas antes da suíte e as tabelas são limpas entre os testes.

O GitHub Actions (`.github/workflows/ci.yml`) roda tipos, lint, testes e build a cada push na `main` e em pull requests.

## Deploy na Vercel

1. Suba o repositório para o GitHub e importe na Vercel.
2. Crie um banco Postgres (Vercel → *Storage* → Neon, ou Supabase/Neon direto).
3. Em *Settings → Environment Variables* defina:
   - `DATABASE_URL` — URL com pooling
   - `DIRECT_URL` — URL direta (sem pooler), usada nas migrações
   - `SESSION_SECRET` — string aleatória com 32+ caracteres
   - `SUPERADMIN_EMAILS` — e-mail(s) do administrador do app, separados por vírgula (a conta é criada normalmente em `/cadastro`)
4. Deploy. O script `vercel-build` roda `prisma generate && prisma migrate deploy && next build`, então as migrações são aplicadas automaticamente.
5. Acesse `/cadastro` para criar a primeira conta (e, se quiser, a primeira clínica).

## Estrutura

```
prisma/schema.prisma        modelo de dados (User = conta, Membership = vínculo com clínica, Clinic,
                            Patient, Anamnesis, Appointment, ConsultationRecord, AuditLog, ...)
src/proxy.ts                redireciona para /login sem cookie de sessão
src/lib/                    auth/sessão, cálculo de agenda e horas, datas/fuso, formatação
src/app/actions/            server actions (toda escrita valida clínica e perfil do usuário)
src/app/(auth)/             login e cadastro da clínica
src/app/(app)/              telas autenticadas
src/components/             formulários e componentes de UI
```
