# couple-finance — Especificação v1 (idealização)

> **Status:** proposta para aprovação · **Data:** 11/11/2026 · **Escopo desta etapa:** idealização completa, sem código de aplicação.
>
> **Convenções deste documento:** textos de interface em português do Brasil; nomes de tabelas, colunas e código em inglês (`snake_case` no banco). Todo valor monetário é inteiro em centavos (`bigint`), moeda BRL. Datas civis (dia de uma compra, vencimento) são `date` interpretadas no fuso `America/Sao_Paulo`; instantes (criação, login) são `timestamptz`.
>
> As credenciais iniciais **não aparecem neste documento** de propósito: ele vai para o repositório. Elas existem só no `.env` do servidor (seção 9).

## Sumário

- 0 · Resumo executivo
- 1 · Visão do produto
- 2 · Funcionalidades priorizadas (MVP, v1.1, futuro)
- 3 · Fluxos principais (inclui o layout exato da planilha exportada)
- 4 · Mapa de telas
- 5 · Modelo de dados (inclui regras de cálculo e diagramas ER)
- 6 · Motor de importação e classificação
- 7 · Arquitetura
- 8 · Segurança e privacidade
- 9 · Deploy
- 10 · Roadmap de implementação
- 11 · Dúvidas e decisões em aberto
- Apêndice A · Matriz de cobertura (requisito → dados → telas → fase)
- Apêndice B · Onde proponho fazer diferente do pedido
- Apêndice C · Glossário
- Apêndice D · Fontes do levantamento técnico

---

## 0. Resumo executivo

**O que é.** Um PWA de finanças do casal que substitui a planilha atual. Ele importa extratos e faturas de Nubank, Inter, C6 e PicPay, classifica os gastos sozinho (regras, depois aprendizado, depois IA opcional), mostra quanto sobra no mês, monta o custo de vida, acompanha dívidas com plano de quitação e metas, e exporta a planilha no formato de hoje, com fórmulas que continuam funcionando.

**Stack proposta (versões atuais em novembro de 2026):**

| Camada | Escolha |
|---|---|
| App | Next.js 16.4 (App Router, Turbopack, React 19.2) + TypeScript estrito |
| Banco | PostgreSQL 18 no VPS (Docker Compose) |
| ORM | Drizzle ORM 0.45.x + drizzle-kit (justificativa na 7.2) |
| Autenticação | Better Auth 1.7 + argon2id (`@node-rs/argon2`) |
| UI | Tailwind CSS v4 + shadcn/ui; gráficos com Recharts 3 (componentes Chart do shadcn) |
| PWA | Serwist 9.5 (`@serwist/turbopack`) + manifest nativo do Next |
| Jobs | pg-boss 12 (fila e agendamento no próprio Postgres, sem Redis) |
| Planilha | ExcelJS (.xlsx com fórmulas, formatos e validação) |
| Proxy/HTTPS | Caddy (certificado automático) |

**Três decisões de modelagem que sustentam todo o resto:**

1. **Pessoa ≠ login.** A Agatha existe no sistema desde o primeiro dia como *membro titular* (dona dos cartões, autora de gastos), mesmo sem login. Quando ela for convidada, o login dela é ligado ao mesmo membro e nada precisa ser migrado.
2. **O gasto do cartão vem da fatura; o pagamento da fatura é transferência.** Compras no cartão são despesas; o débito "pagamento de fatura" na conta do Igor é uma transferência entre contas próprias e nunca entra como gasto. O mesmo vale para PIX entre contas de vocês e para aplicações em caixinhas e cofrinhos.
3. **Cada transação tem um "mês de referência".** Ele define em que mês ela conta para sobra, custo de vida e orçamento. Padrão proposto: compra no cartão conta no mês de **vencimento da fatura**, que é quando o dinheiro sai de fato (regime de caixa). Dá para trocar para "mês da compra" nas configurações.

**Alerta que muda a prioridade pedida.** Pelo levantamento (Apêndice D), só o **C6 exporta a fatura em CSV/XLS**. Nubank, Inter e PicPay aparentam oferecer a fatura **apenas em PDF**, e o extrato do PicPay talvez também. Já os extratos de conta de Nubank e Inter saem em OFX e CSV. Se isso se confirmar, deixar o PDF para depois significaria digitar à mão os gastos de três cartões. Por isso proponho **trazer a importação de PDF para o MVP**: um parser por banco e por documento, com conferência automática da soma contra o total. Também proponho avaliar, como passo futuro, a sincronização automática via **Open Finance (Meu Pluggy)**. Isso precisa ser confirmado por vocês antes da Fase 4 (pergunta 11.1).

**Como chegamos lá.** São 12 fases pequenas até o MVP (Fases 0 a 11) e mais 7 na v1.1. Vocês começam a usar com dados reais a partir da Fase 4 (importação de extratos) e param de usar a planilha ao fim da Fase 11.

---

## 1. Visão do produto

### 1.1 Problema

- **Dinheiro espalhado.** São quatro bancos, uma conta corrente do Igor, cartões no nome da Agatha e duas pessoas gastando. Nenhum lugar mostra o mês consolidado.
- **A planilha depende de digitação.** Ela fica desatualizada e não distingue transferência de gasto. Também não acompanha parcelas nem diz qual dívida atacar primeiro.
- **O cartão engana.** O gasto aparece um mês depois, na fatura. As parcelas escondem compromissos futuros, e o pagamento da fatura costuma ser contado como gasto pela segunda vez.
- **As dívidas têm naturezas diferentes:** acordos com parcela fixa, dívidas com pessoas, dívidas a negociar. Sem uma visão única, não dá para planejar a quitação.

### 1.2 Objetivos e como medir

| Objetivo | Indicador de sucesso |
|---|---|
| Saber para onde vai o dinheiro | ≥ 95% das transações do mês classificadas; ≥ 80% classificadas automaticamente a partir do 3º mês de uso |
| Saber quanto sobra | "Sobra do mês" realizada e prevista sempre visível; saldos do app batem com os dos bancos após a conferência (diferença < R$ 1) |
| Quitar as dívidas de forma inteligente | Plano com data prevista de quitação por dívida, comparando métodos, e progresso mensal visível |
| Montar a reserva de emergência | Meta com valor-alvo, aporte mensal e previsão de conclusão |
| Substituir a planilha | Exportação .xlsx no mesmo formato, com fórmulas funcionando ao editar |
| Pouco atrito | Importar e classificar o mês em ≤ 15 min; lançar um gasto manual em ≤ 10 s (≈ 5 toques) |

### 1.3 Usuários

| Pessoa | Papel | O que faz no app |
|---|---|---|
| **Igor** | Dono do workspace (`owner`), única renda hoje (salário fixo + bonificações eventuais), titular da conta corrente | Importa extratos e faturas, cria regras, planeja dívidas e metas, exporta a planilha. Usa celular e desktop. |
| **Agatha** | Membro titular, dona dos cartões de crédito | Faz gastos. No início não tem login (aparece como titular). Na v1.1, ou antes se vocês quiserem (pergunta 11.9), ganha login próprio para lançar e classificar pelo celular. |
| **Casal** | Visão consolidada | É o filtro padrão em todas as telas. |

**Princípio:** transparência total entre os dois. Na v1 não há dados "privados" de um membro.

### 1.4 Princípios de produto

1. **Importar é melhor que digitar.** O lançamento manual é exceção: dinheiro vivo, um gasto anotado na hora, ajustes.
2. **Nada conta duas vezes.** Transferências, pagamento de fatura, duplicatas e lançamentos manuais que depois chegam pelo extrato são tratados explicitamente.
3. **O sistema sugere, vocês decidem.** A IA nunca aplica nada sozinha. Regras e aprendizado são visíveis, explicados ("por quê?") e reversíveis ("desfazer").
4. **Celular primeiro.** Valores grandes, toques grandes, cor sempre acompanhada de sinal e ícone.
5. **Os dados ficam com vocês.** Tudo fica no VPS de vocês. Serviços de terceiros (IA, Open Finance, e-mail) só com opt-in explícito.

### 1.5 Fora do escopo da v1

- **Movimentar dinheiro** (pagar boleto, fazer PIX). O app só registra.
- **Investimentos** (rentabilidade, carteira). Caixinhas, cofrinhos e poupança aparecem só como contas do tipo "Reserva", com saldo.
- **Multimoeda.** Compras internacionais entram em reais, como vêm na fatura (com o IOF como lançamento próprio).
- **Imposto de renda**, notas fiscais e leitura de recibos por foto.
- **Divisão de contas entre vocês** (estilo Splitwise, "quem deve a quem").
- **App nativo** nas lojas e **SaaS multi-cliente.** O modelo suporta vários workspaces, mas não haverá cadastro público nem cobrança.
- **Sincronização automática com os bancos** (Open Finance). É avaliada como passo futuro, com um teste rápido antes (seção 2 e pergunta 11.18).
- **Chat com IA, previsões com IA, relatórios anuais elaborados.**

---

## 2. Funcionalidades priorizadas

**Critério.** Entra no **MVP** o que é necessário para substituir a planilha e usar no dia a dia com números confiáveis. Entra na **v1.1** o que depende de 1–2 meses de dados reais ou tem custo/risco que vale adiar. O resto fica para o **futuro**.

### 2.1 MVP

| # | Funcionalidade | Justificativa |
|---|---|---|
| F01 | Login com e-mail e senha (argon2id), sessão em cookie seguro, limite de tentativas e bloqueio temporário | Nenhum dado real entra antes disso |
| F02 | Troca de senha obrigatória no primeiro acesso | Pedido; a senha inicial é fraca |
| F03 | Conta inicial criada por seed a partir de variáveis de ambiente, mais comandos de manutenção no servidor (resetar senha, criar login de um membro) | Cobre "esqueci minha senha" sem depender de e-mail no MVP |
| F04 | Workspace do casal com membros: Igor com login, Agatha como titular sem login | O modelo precisa nascer certo; mudar depois é caro |
| F05 | Contas (corrente, digital, carteira, dinheiro, reserva) com banco, titular e saldo inicial | Base de tudo |
| F06 | Cartões (limite, fechamento, vencimento, finais do cartão → quem usa) e faturas por mês | Base dos gastos de cartão |
| F07 | Conferência de saldo com o banco (gera ajuste com motivo) | Garante que os números batem (não pedido, recomendado) |
| F08 | Categorias e subcategorias editáveis, com ícone e cor, e seed inicial | Base da classificação |
| F09 | Lançamento manual online: gasto, receita, transferência, parcelado | Dinheiro vivo, ajustes e uso antes dos importadores |
| F10 | Lista de transações com busca, filtros e edição individual e em lote | Uso diário |
| F11 | Importação **OFX** com pré-visualização e confirmação | Peça central; prioridade pedida |
| F12 | Importação **CSV** com presets e mapeamento de colunas salvo por banco | Fatura do C6 e extratos em CSV |
| F13 | Importação de **PDF** — faturas e, se for o caso, extratos (parser por banco + conferência do total) | Antecipada: pelo levantamento, as faturas de Nubank, Inter e PicPay (e talvez o extrato do PicPay) só saem em PDF |
| F14 | Deduplicação (FITID, ID do banco ou hash, mais detecção de "possível duplicata") com contadores | Pedido |
| F15 | Desfazer importação | Permite errar sem medo (não pedido) |
| F16 | Detecção de transferências entre contas próprias e de pagamento de fatura | Sem isso os números ficam errados |
| F17 | Parcelas: ligar "Parcela n/N" à compra e projetar as parcelas futuras; tratar parcelamento de fatura e rotativo como dívida, sem contar o gasto duas vezes | Pedido; mostra o comprometido futuro |
| F18 | Conciliação de lançamento manual com o importado depois | Evita duplicata (não pedido) |
| F19 | Classificação por regras e por aprendizado (histórico do estabelecimento) | Pedido |
| F20 | Caixa "A classificar" (modo cartão e modo lista agrupada, lote, deslizar, atalhos), "criar regra a partir disto" e aba **Revisar** (vínculos sugeridos, possíveis duplicatas, parcelas faltantes) | Pedido; é onde o tempo de vocês é gasto |
| F21 | Recorrências (salário em dia útil, aluguel, carnês, acordos, assinaturas) com previsões e conciliação automática | Base do custo de vida e das próximas contas |
| F22 | Custo de vida: renda, gastos lançados, sobra, itens "Preencher", total em dívidas | É a planilha dentro do app |
| F23 | Dívidas: cadastro, progresso e pagamentos ligados a transações | É a aba Dívidas da planilha |
| F24 | Plano de quitação: bola de neve × avalanche × ordem personalizada, com valor extra mensal e data prevista por dívida | Objetivo explícito; o cálculo é barato |
| F25 | Início (dashboard) com filtros de titular, conta, período e categoria e comparação com o mês anterior | Objetivo "saber para onde vai" |
| F26 | Relatórios básicos: por categoria, evolução mês a mês, comparativo | Idem |
| F27 | Exportação .xlsx (Custo de vida, Dívidas, Transações) com fórmulas, e CSV | Substitui a planilha |
| F28 | PWA instalável (manifest, ícones, splash, service worker com página offline) e tema claro/escuro | Pedido; barato de fazer cedo |
| F29 | Avisos dentro do app (sininho): vencimentos, faturas, itens a classificar, saldo divergente | Cobre os alertas até o push chegar |
| F30 | Deploy no VPS com HTTPS e backup diário criptografado fora do servidor | Tem que existir antes de qualquer dado real |

### 2.2 v1.1

| # | Funcionalidade | Justificativa |
|---|---|---|
| F31 | Orçamento mensal por categoria, com barra de progresso, alertas de 80% e 100% e sugestão pela média | Limites realistas exigem 1–2 meses de dados classificados |
| F32 | Metas (reserva de emergência, CNH, entrada de carro/moto) com aportes e previsão de conclusão | O alvo da reserva depende do custo de vida medido. No MVP, a reserva aparece como saldo da conta "Reserva". |
| F33 | Web push: vencimentos de contas e faturas, orçamento estourado, itens novos em "A classificar" | Depende de recorrências e faturas já cadastradas; no MVP os avisos ficam no app |
| F34 | Lançamento manual offline com sincronização | A sincronização é a parte complexa, e a maior parte dos dados chega por importação |
| F35 | Sugestão de categoria por IA (Claude) e extração de fatura PDF por IA como plano B | Regras e aprendizado resolvem a maior parte; IA tem custo e envia dados a terceiro (opt-in) |
| F36 | Fechamento do mês guiado (checklist, resumo, fotografia do mês) | Junta peças do MVP num ritual; no MVP os passos são feitos pelas telas |
| F37 | Convite da Agatha (login próprio) e "esqueci minha senha" por e-mail | Pode subir para o MVP (pergunta 11.9) |
| F38 | Receber arquivo compartilhado direto do app do banco (Android) e abrir .ofx no desktop | Atalho de importação |
| F39 | Importar a planilha atual no onboarding | São poucos itens; dá para cadastrar à mão no começo |
| F40 | Relatórios avançados: 12 meses, ranking de estabelecimentos, painel de parcelas | Vale depois de ter histórico |

### 2.3 Futuro

| # | Funcionalidade | Observação |
|---|---|---|
| F41 | Sincronização automática via Open Finance (Meu Pluggy) | Acabaria com a exportação manual e traria os gastos do cartão diariamente. Depende de terceiro e dos termos do plano. Teste de 1 dia antes de decidir. |
| F42 | Notificações por WhatsApp (API oficial do WhatsApp Business) | O modelo já prevê o canal (seção 5, `notification_deliveries`) |
| F43 | Dividir uma transação em várias categorias | Ex.: compra no mercado com parte pessoal |
| F44 | Anexos (comprovantes, fotos de nota) | |
| F45 | Entrar com biometria (passkeys) e bloqueio do app por inatividade | |
| F46 | Tags livres, projeção de fluxo de caixa de 12 meses, relatório anual | |

---

## 3. Fluxos principais

### 3.1 Primeiro login com troca de senha

**Pré-condição:** o comando de seed rodou no servidor lendo `SEED_OWNER_EMAIL`, `SEED_OWNER_PASSWORD` e `SEED_OWNER_NAME` do `.env`. O usuário existe com `must_change_password = true`.

1. O Igor abre o app (navegador ou PWA). Qualquer rota sem sessão redireciona para **/entrar**.
2. Ele digita e-mail e senha inicial. O servidor:
   - aplica limite de tentativas por IP (ex.: 5 por minuto) e por conta;
   - se a conta estiver bloqueada (`locked_until > agora`), responde "Muitas tentativas. Tente de novo em X min." sem verificar a senha;
   - verifica o hash argon2id.
3. **Senha errada:** a mensagem é sempre genérica ("E-mail ou senha incorretos"), para não revelar se o e-mail existe. O contador de falhas sobe. Na 5ª falha seguida dentro de 15 min, a conta é bloqueada por 15 min. Cada novo bloqueio dobra o tempo, até 24 h. Tudo vai para a auditoria (`audit_logs`).
4. **Senha certa:** a sessão é criada (cookie `httpOnly`, `Secure`, `SameSite=Lax`) e o contador zera. Como `must_change_password = true`, o servidor só libera **/trocar-senha** e **/sair**:
   - qualquer outra página redireciona para /trocar-senha;
   - qualquer server action ou API responde **403 `PASSWORD_CHANGE_REQUIRED`**. A checagem fica na camada de acesso a dados, não só nas páginas (seção 7.5).
5. **Tela "Crie sua senha":** nova senha e confirmação, com medidor de força e regras visíveis:
   - mínimo de 12 caracteres (frase-senha incentivada);
   - diferente da senha inicial e sem conter o e-mail;
   - checada contra senhas vazadas (Have I Been Pwned, por k-anonimidade: só os 5 primeiros caracteres do hash saem do servidor).
6. **Ao salvar**, o servidor grava o novo hash, define `must_change_password = false` e `password_changed_at`, revoga todas as outras sessões e registra na auditoria.
7. Redireciona para o **onboarding** (/boas-vindas), em 4 passos que podem ser pulados:
   1. **Vocês:** confirmar nomes e cores do Igor e da Agatha, e informar como o nome de cada um aparece nos extratos (ex.: "IGOR D S CARDOSO"). Isso ajuda a detectar PIX entre vocês.
   2. **Contas e cartões:** atalhos para Nubank, Inter, C6, PicPay e Dinheiro, com titular, saldo inicial e data do saldo. Para cartões: fechamento, vencimento, limite e finais.
   3. **Renda e contas fixas:** salário (valor, dia fixo ou "5º dia útil", conta onde cai), aluguel, carnê, acordos, assinaturas.
   4. **Dívidas atuais:** credor, quanto falta, parcela, situação.
8. **Fim:** o Início abre num estado vazio que orienta: "Importe o primeiro extrato".

**Bordas:**
- Sessão expira no meio da troca → volta ao login.
- Sem internet → aviso "É preciso estar conectado para entrar".
- **Senha inicial com prazo:** se a senha inicial não for trocada em 72 h após o seed, ela deixa de funcionar e só um reset pelo comando do servidor a reativa. Isso reduz a janela de exposição da senha fraca.

### 3.2 Importação de extrato ou fatura

1. **Entrada:** botão "Importar" no Início, ou Mais → Importações → Nova. Na v1.1, no Android, dá para usar "Compartilhar" no app do banco e escolher o couple-finance.
2. **Escolher a conta.** A lista mostra banco e titular, com a última usada no topo. Se o arquivo identificar a conta (número da conta no OFX, comparado por hash; final do cartão no CSV ou PDF), o sistema pré-seleciona e pede confirmação.
3. **Enviar o arquivo** (.ofx, .csv, .pdf; até 10 MB). O servidor calcula o SHA-256. Se o mesmo arquivo já foi importado, avisa: "Este arquivo já foi importado em 03/11. Continuar?" (todas as linhas seriam duplicatas).
4. **Identificação automática:**
   - formato pelo conteúdo (não pela extensão);
   - codificação (UTF-8 ou Windows-1252);
   - banco e layout (assinatura do cabeçalho);
   - tipo: extrato de conta ou fatura. Para fatura, também o vencimento. Se o arquivo não trouxer o vencimento, o app pergunta: "Fatura com vencimento em [10/12/2026]".

   **CSV sem layout conhecido** → tela de mapeamento:
   - mostra as 10 primeiras linhas;
   - vocês apontam as colunas: data, descrição, e valor (ou débito e crédito separados); parcela, final do cartão e categoria do banco são opcionais;
   - definem formato de data, separador decimal e o que significa o sinal;
   - "Salvar como layout do banco X" fica disponível para as próximas vezes.

   **PDF protegido por senha** → o app pede a senha do PDF. Ela é usada só nessa leitura e nunca é gravada.
5. **Processamento** (segundos), nesta ordem: leitura → normalização → deduplicação → vínculos → classificação (regras, depois aprendizado). Os vínculos são: transferências, pagamento de fatura, parcelas, contas previstas e lançamentos manuais pendentes.
6. **Pré-visualização.**
   - **Resumo no topo**, ex.: "48 novas · 12 duplicadas (serão ignoradas) · 2 possíveis duplicatas · 3 transferências · 5 parcelas · 4 contas previstas conciliadas · 31 já classificadas · 17 para classificar".
   - **Abas:** Novas | Possíveis duplicatas | Duplicadas | Erros.
   - **Cada linha:** data, descrição, valor colorido com sinal, categoria sugerida com a origem (regra ou histórico) e selos (parcela 3/10, transferência, previsto).
   - **Ações:** desmarcar uma linha, decidir cada possível duplicata ("importar mesmo assim" ou "é a mesma"), trocar a categoria.
   - **Faturas:** a conferência fica em destaque, ex.: "Soma dos lançamentos R$ 2.345,67 · Total da fatura R$ 2.345,67 ✓". Se divergir, o alerta é vermelho e a confirmação exige um clique extra ("Importar mesmo assim").
   - **Extratos OFX:** saldo final informado pelo banco × saldo calculado pelo app depois da importação.
7. **Confirmar.** A gravação é atômica (tudo ou nada). O resultado diz, ex.: "48 transações importadas · 17 aguardam classificação", com os botões **Classificar agora** e **Ver transações**. O arquivo original é apagado nesse momento; ficam só o hash e as linhas extraídas.
8. **Em segundo plano:** sugestões por IA para as não classificadas (se ligada), checagem de orçamento e aviso para o outro membro ("17 itens para classificar").
9. **Desfazer.** Em Importações → detalhe → "Desfazer importação", o app remove as transações criadas por ela e os vínculos que ela gerou. Pede confirmação e mostra o que será desfeito. O registro da importação fica, marcado como desfeito.

**Erros e bordas:**
- Arquivo ilegível, sem transações ou com layout desconhecido → mensagem com dica, ex.: "Ainda não conheço este modelo de PDF do PicPay. Tente o CSV ou OFX, se existir, ou guarde este arquivo como exemplo para criarmos o leitor."
- Linhas com erro vão para a aba Erros com o motivo e não bloqueiam as demais.
- Saldo do OFX diferente do calculado → aviso "Diferença de R$ 12,30. Conferir saldo?", que leva à conferência (F07).
- Arquivo de outra conta (número diferente do esperado) → bloqueia, com a opção de trocar a conta.

### 3.3 Classificação na caixa "A classificar"

**O que entra na caixa:** gastos e receitas sem categoria. A aba **Revisar** reúne o que precisa de confirmação, guardado em `review_items` (5.3): vínculos sugeridos de baixa confiança (transferência, conciliação, possível duplicata surgida depois), parcelas não encontradas, possíveis parcelamentos de fatura e saldos divergentes. Cada item tem "Confirmar" e "Descartar".

1. **Badge** na navegação inferior com o número de pendentes.
2. **Modo cartão** (padrão no celular), um item por vez:
   - em destaque: estabelecimento, valor, data, conta e titular, e a descrição original em letra menor;
   - até 3 sugestões em chips, cada uma com a origem: "regra", "você usou 4×", "IA 82%" (v1.1);
   - **tocar numa sugestão** aplica e passa ao próximo;
   - **deslizar** para a direita aceita a 1ª sugestão; para a esquerda pula (o item vai para o fim). Sempre há botões equivalentes ao gesto (acessibilidade) e um toast com "Desfazer";
   - **"Outra categoria"** abre a grade de categorias, com as recentes e frequentes primeiro e campo de busca;
   - **ajustes rápidos** no mesmo cartão: titular (Igor/Agatha), casa/pessoal, editar descrição.
3. **Modo lista** (padrão no desktop):
   - agrupado por estabelecimento, ex.: "UBER · 14 itens · R$ 236,40"; o grupo inteiro é classificado com um toque;
   - seleção múltipla (checkbox; Shift+clique no desktop) com barra de ações em lote: categoria, titular, casa/pessoal, ignorar.
4. **Atalhos de teclado** (desktop):

   | Tecla | Ação |
   |---|---|
   | 1–9 | Categorias favoritas |
   | Enter | Aceitar a sugestão |
   | S | Pular |
   | Z | Desfazer |
   | / | Buscar categoria |
   | J / K | Próximo / anterior |
5. **Criar regra a partir disto.** Quando vocês classificam o mesmo estabelecimento pela 2ª vez com a mesma categoria, ou classificam um grupo, o app oferece: "Criar regra: descrição contém 'UBER' → Transporte › Uber?" [Criar regra] [Agora não].
   - A regra vem pré-preenchida e editável.
   - Ao criar, o app pergunta: "Aplicar às 9 transações antigas sem categoria?".
6. Toda classificação manual **alimenta o aprendizado** daquele estabelecimento.
7. **Caixa vazia** → estado "Tudo em dia", com a data da última importação de cada conta e um atalho para importar.

### 3.4 Fechamento do mês

**Na v1.1** isso vira um assistente guiado. **No MVP**, os mesmos passos são feitos pelas telas de Custo de vida, Contas e A classificar.

**Quando:** depois da virada do mês, entre os dias 1 e 10. Há um lembrete (no app no MVP; por push na v1.1).

1. **Planejamento → "Fechar outubro"** abre um checklist com status:
   1. **Importações em dia:** para cada conta, a data do último lançamento importado. Aparece um ⚠ se ela não cobre até o último dia do mês, com o atalho "Importar".
   2. **A classificar = 0**, com atalho.
   3. **Contas previstas do mês:** conciliadas, pendentes e atrasadas. Para cada pendente: "Marcar como paga" (cria a transação), "Pular este mês" ou "Ajustar valor". Os itens "Preencher" precisam estar resolvidos.
   4. **Faturas:** a fatura do mês foi paga? O valor pago bate com o total?
   5. **Saldos conferidos:** vocês informam o saldo de cada banco no último dia. O app mostra a diferença e oferece criar um ajuste (com motivo).
2. **Resumo do mês:**
   - renda, gastos e sobra;
   - % da renda por categoria;
   - comparação com o mês anterior e com o orçamento (v1.1);
   - maiores gastos;
   - parcelas que terminaram e que começaram;
   - quanto as dívidas caíram;
   - aportes nas metas.
3. **Destino da sobra:** o app sugere conforme a divisão que vocês configuraram (ex.: 70% dívidas / 30% reserva) e registra como plano do mês seguinte. O app não move dinheiro.
4. **Orçamento do próximo mês** (v1.1): copiar e ajustar.
5. **"Fechar mês"** grava a fotografia dos totais e marca o mês como fechado. Editar uma transação de mês fechado pede confirmação e marca o fechamento como "alterado depois de fechado".
6. **Oferece exportar** a planilha do mês.

### 3.5 Exportação

1. **Entrada:** Mais → Exportar, ou o botão "Exportar" na tela Custo de vida.
2. **Escolhas:**
   - **período:** um mês (padrão: o último mês fechado, ou o atual) ou um intervalo;
   - **formato:** .xlsx (padrão) ou CSV;
   - **conteúdo:** ☑ Custo de vida ☑ Dívidas ☑ Transações. Marcar Custo de vida marca Dívidas automaticamente, porque o "Total em dívidas" aponta para essa aba;
   - **titular:** Casal, Igor ou Agatha.
3. **"Gerar":** o servidor monta o arquivo em segundos.
   - **No celular:** "Compartilhar" (WhatsApp, Drive, Arquivos), pela API de compartilhamento do sistema, ou "Baixar".
   - **No desktop:** download direto.
4. **Nome do arquivo:** `couple-finance_2026-10.xlsx` (mês) ou `couple-finance_2026-08_a_2026-10.xlsx` (intervalo).
5. **Intervalo de vários meses:** uma aba "Custo de vida AAAA-MM" por mês, mais "Dívidas" (situação atual) e "Transações" (o período todo). Nas abas de meses anteriores, "Total em dívidas" é o valor **histórico** do fim daquele mês (calculado pelos `debt_events`), gravado como valor e com um comentário na célula. Só o mês mais recente usa a fórmula que aponta para a aba Dívidas.
6. **CSV:** um .zip com `custo-de-vida.csv`, `dividas.csv` e `transacoes.csv`. Separador `;`, vírgula decimal, UTF-8 com BOM, para abrir certo no Excel em português. Os valores já vêm calculados, porque CSV não guarda fórmulas.

### 3.6 Layout exato da planilha exportada (.xlsx)

> **A confirmar com o arquivo atual de vocês** (pergunta 11.5). A posição de linhas e colunas abaixo segue a descrição da seção 6 do pedido.

**Formatação geral:**
- **Moeda:** formato de número `[$R$-416] #,##0.00;[Red]-[$R$-416] #,##0.00`. Em Excel, LibreOffice ou Google Sheets em português ele aparece como `R$ 1.234,56`. O valor fica guardado como número, não como texto.
- **Fórmulas:** gravadas no arquivo com nomes e separadores em inglês (`SUM`, `COUNTIF`, `,`), que é o padrão interno do formato .xlsx. O Excel em português mostra `SOMA`, `CONT.SE` e `;` automaticamente. O arquivo é marcado para recalcular ao abrir.
- **Proteção contra fórmula injetada:** descrições vindas do banco que comecem com `=`, `+`, `-` ou `@` são gravadas como texto literal.

**Aba "Custo de vida"**

| Linha | A | B |
|---|---|---|
| 1 | Renda mensal | valor: receitas realizadas + receitas previstas ainda não recebidas (ex.: salário que cai no 5º dia útil) |
| 2 | Gastos lançados | `=SUM(B9:B{última})` |
| 3 | Sobra no mês | `=B1-B2` |
| 4 | Itens ainda sem valor | `=COUNTIF(C9:C{última},"Preencher")` |
| 5 | Total em dívidas | `='Dívidas'!B{linha do Total}` |
| 6 | *(vazia)* | |
| 7 | **Gastos mensais** (título) | |
| 8 | **Item** · **Valor/mês** · **Status** · **Categoria** · **Observação** (cabeçalho, colunas A–E) | |
| 9… | itens | |

**Quais itens entram na tabela "Gastos mensais"** (regra completa na seção 5.5):
- **Uma linha por conta recorrente do mês** marcada como "entra no custo de vida": aluguel, luz, internet, carnê, acordos, assinaturas etc.
  - Valor = valor real (se já conciliado) ou valor fixo previsto.
  - Status = **Confirmado** quando há valor; **Preencher** quando é conta variável ainda sem valor. Nesse caso a célula de valor fica vazia, e a SUM ignora.
- **Uma linha por categoria de gasto variável** (Mercado, Uber, Delivery…) com o total realizado no mês, sem repetir o que já está nas linhas de recorrência.
  - Mês em aberto: o valor é parcial, e a Observação diz "parcial até 11/11".
- **Uma linha por fatura de cartão do mês ainda não importada:** "Fatura Nubank (informada)", com o total que vocês digitaram, ou "Parcelas previstas — Nubank". Status Confirmado ou Preencher.
- **Linhas de aporte:** cada aporte planejado (ex.: "Reserva"), com o valor real ou previsto, e "Outros aportes" para transferências avulsas para a reserva.
- Com isso, a "Sobra no mês" da planilha é exatamente a **sobra prevista após aportes** do app (regra 5.5.7).
- **Coluna Status:** lista suspensa (validação de dados) com "Confirmado" e "Preencher". Linhas "Preencher" ganham fundo âmbar por formatação condicional, então a planilha continua funcionando se vocês editarem.

**Aba "Dívidas"**

| Linha | A | B | C | D |
|---|---|---|---|---|
| 1 | **Credor** | **Quanto falta** | **Parcela/mês** | **Situação** |
| 2… | uma dívida por linha (ativas; quitadas só se marcado na exportação) | | | Em dia / Atrasada / A negociar / Pessoal / Quitada |
| última | **Total** | `=SUM(B2:B{n})` | `=SUM(C2:C{n})` | |

**Aba "Transações"** (lista completa do período)

Colunas: Data · Descrição · Valor (negativo = saída) · Tipo (Gasto/Receita/Transferência/Ajuste) · Categoria · Subcategoria · Conta · Banco · Titular · Casa/Pessoal · Parcela (ex.: 3/10) · Status (Confirmada/Pendente) · Observação · Origem (Importação/Manual).

- Cabeçalho congelado e filtro automático.
- Larguras ajustadas ao conteúdo.
- Totais por tipo no rodapé com `SUBTOTAL(9, …)`, para respeitarem o filtro.

---

## 4. Mapa de telas

### 4.1 Princípios visuais e componentes globais

**Layout no celular** (largura de 360 a 430 px):
- barra superior com título, seletor de mês "◀ Nov 2026 ▶" onde fizer sentido, chip de titular "Casal ▾" e sininho;
- conteúdo rolável;
- botão flutuante **+** (novo lançamento) no Início e em Transações;
- navegação inferior fixa com **Início · Transações · A classificar (badge) · Planejamento · Mais**;
- áreas seguras do iOS respeitadas (entalhe e barra inferior).

**Layout no desktop** (≥ 1024 px):
- barra lateral com os mesmos itens e os subitens de Planejamento e Mais;
- conteúdo em grade de 2–3 colunas;
- detalhes abrem em painel lateral em vez de página nova;
- atalhos globais: **N** novo lançamento, **I** importar, **/** buscar.

**Valores:**
- números grandes e legíveis: "Sobra do mês" em ~40 px; valores de lista alinhados à direita;
- fonte com algarismos tabulares (Inter ou Geist), para os números não "dançarem";
- formato pt-BR (`R$ 1.234,56`) e datas curtas ("11 nov", "hoje", "ontem").

**Cores com significado, nunca sozinhas:**

| Significado | Cor | Sinal e ícone |
|---|---|---|
| Entrou | verde | `+` e ↓ |
| Saiu | vermelho | `−` e ↑ |
| Pendente / previsto / "Preencher" | âmbar | ícone de relógio |
| Transferência | neutro | ícone ⇄, sem cor de ganho/perda |

- Contraste mínimo de 4,5:1 nos dois temas (WCAG 2.2 AA).
- Os tons exatos saem do design system na Fase 0.

**Temas:** claro e escuro, seguindo o sistema por padrão, com opção manual em Configurações.

**Acessibilidade:**
- áreas de toque ≥ 44 × 44 px;
- foco visível;
- todo gesto tem botão equivalente;
- valores com rótulo para leitor de tela ("saída de R$ 23,90");
- respeita "reduzir movimento";
- formulários com rótulos visíveis e erros em texto.

**Padrão de estados** (vale para todas as telas):
- **Carregando:** esqueleto com o formato do conteúdo. Nunca spinner de página inteira. Botões em ação mostram spinner próprio e ficam desabilitados.
- **Erro:** card com mensagem humana ("Não consegui carregar as contas"), botão "Tentar de novo" e um código curto para diagnóstico. O resto da tela continua funcionando: cada widget falha sozinho.
- **Vazio:** ilustração simples, uma frase do que fazer e a ação principal.
- **Offline:** faixa "Sem conexão: mostrando dados de 14:32"; ações que exigem servidor ficam desabilitadas com explicação.
- **Nova versão:** faixa "Nova versão disponível — Atualizar", que nunca aparece no meio de um formulário.

**Componentes compartilhados:**
- `MoneyText` (cor, sinal e rótulo acessível);
- `MonthPicker`, `MemberFilter` (Casal/Igor/Agatha), `AccountChip`;
- `CategoryPicker` (grade com busca, recentes e frequentes);
- `CategoryIcon`, `EmptyState`, `ConfirmDialog`;
- `BottomSheet` (gaveta no celular, painel no desktop);
- `Toast` com "Desfazer".

### 4.2 Navegação

```mermaid
flowchart TD
  entrar["/entrar"] --> troca["/trocar-senha (1º acesso)"] --> boas["/boas-vindas (onboarding)"] --> inicio
  subgraph NAV["Navegação inferior"]
    inicio["Início /"]
    trans["Transações /transacoes"]
    caixa["A classificar /a-classificar"]
    plan["Planejamento /planejamento"]
    mais["Mais /mais"]
  end
  inicio --> rel["Relatórios /relatorios"]
  inicio --> notif["Notificações"]
  inicio --> lancar["Novo lançamento (+)"]
  trans --> det["Detalhe da transação"]
  det --> compra["Compra parcelada"]
  caixa --> det
  plan --> cv["Custo de vida"]
  plan --> rec["Recorrências"]
  plan --> orc["Orçamento (v1.1)"]
  plan --> div["Dívidas"] --> planoq["Plano de quitação"]
  plan --> metas["Metas (v1.1)"]
  plan --> fech["Fechamento do mês (v1.1)"]
  mais --> contas["Contas e cartões"] --> faturas["Faturas do cartão"]
  mais --> imp["Importar / Importações"]
  mais --> cats["Categorias"]
  mais --> regras["Regras"]
  mais --> exp["Exportar"]
  mais --> membros["Membros"]
  mais --> config["Configurações"]
```

### 4.3 Telas

Cada tela traz: **objetivo · componentes · estados específicos** (além do padrão da 4.1) · **fase**.

#### Autenticação e onboarding

**T01 · Entrar (`/entrar`)** · MVP (Fase 1)
- **Objetivo:** autenticar.
- **Componentes:** logo e nome do app, e-mail, senha com botão "mostrar", botão Entrar, link "Esqueci minha senha". No MVP, o link explica "Peça ao administrador para resetar a senha"; na v1.1 abre o fluxo por e-mail.
- **Estados:** erro de credenciais (genérico, abaixo do formulário); conta bloqueada (contagem regressiva); muitas tentativas por IP; offline; carregando (botão com spinner).

**T02 · Criar nova senha (`/trocar-senha`)** · MVP (Fase 1)
- **Objetivo:** troca obrigatória no primeiro acesso, e troca voluntária pelas Configurações.
- **Componentes:** texto explicativo, nova senha, confirmação, medidor de força, checklist de regras que acendem conforme o usuário digita, botão "Salvar e continuar", link "Sair".
- **Estados:** senha fraca ou vazada (mensagem inline), senhas não conferem, sucesso (redireciona).

**T03 · Esqueci a senha / Redefinir (`/esqueci-senha`, `/redefinir-senha/[token]`)** · v1.1 (Fase 18)
- **Componentes:** e-mail → mensagem neutra "Se o e-mail existir, enviamos um link"; tela de nova senha.
- **Estados:** link expirado ou usado; sucesso.

**T04 · Aceitar convite (`/convite/[token]`)** · v1.1 (Fase 18)
- **Componentes:** "O Igor convidou você para couple-finance", nome (pré-preenchido pelo membro), senha, confirmar.
- **Estados:** convite expirado ou revogado; e-mail já cadastrado.

**T05 · Boas-vindas (`/boas-vindas`)** · MVP (Fase 3: passos 1 e 2; o passo 3 chega na Fase 8 e o passo 4 na Fase 9)
- **Objetivo:** onboarding em 4 passos (fluxo 3.1).
- **Componentes:** indicador de progresso, cards de banco para adicionar contas, formulário curto de salário e contas fixas, lista de dívidas, botão "Pular".
- **Estados:** cada passo salva sozinho, então dá para sair e voltar.

#### Principal

**T10 · Início (`/`)** · MVP (Fase 10)
- **Objetivo:** responder em 5 segundos: quanto sobra, o que está pendente e para onde foi o dinheiro.
- **Componentes, em ordem no celular:**
  1. Cabeçalho com o **período** (mês por padrão; "Personalizado" abre um intervalo de datas), o chip de titular e "Filtros" (contas, categorias, casa/pessoal).
  2. **Card Sobra do mês** (definições na 5.5.7):
     - **sobra realizada** em destaque, com ▲▼ versus o mês anterior;
     - "Entrou X · Saiu Y";
     - "Prevista até 30/11: R$ Z" e "Após aportes: R$ W".
     
     Tocar abre o Custo de vida, cuja "Sobra no mês" é a mesma "após aportes".
  3. **Pendências** em chips: "17 para classificar", "Luz vence em 2 dias", "Fatura Nubank: informar valor", "Saldo do Inter divergente".
  4. **Saldos por conta** num carrossel horizontal. Cartões mostram fatura atual, vencimento e limite disponível.
  5. **Gasto por categoria:** barras horizontais com as 6 maiores, % do total e ▲▼ versus o mês anterior. Tocar filtra Transações.
  6. **Próximas contas** (14 dias): data, nome, valor ou "Preencher", status.
  7. **Evolução** (6 meses): barras de receitas × gastos e linha da sobra.
  8. **Dívidas:** total restante, % quitado, próxima quitação prevista.
  9. **Metas** (v1.1): anéis de progresso.
- **Desktop:** grade com Sobra e Pendências no topo; Saldos; Categorias e Evolução lado a lado; Próximas contas, Dívidas e Metas.
- **Estados:**
  - vazio sem contas → "Cadastre suas contas";
  - vazio sem transações → "Importe o primeiro extrato";
  - mês futuro → só previstos, em âmbar.

```
┌────────────────────────────────────┐
│ ◀ Novembro 2026 ▶   [Casal ▾]  🔔  │
├────────────────────────────────────┤
│ Sobra do mês                       │
│ R$ 1.284,50              ▲ 8% out  │
│ Entrou R$ 6.200 · Saiu R$ 4.915    │
│ Previsto até 30/11: R$ 640,00      │
├────────────────────────────────────┤
│ [17 para classificar ›] [Luz 2d ›] │
├────────────────────────────────────┤
│ Contas  ┌─────────┐ ┌──────────┐   │
│         │Inter Igor│ │Nubank Ag.│ ⇢ │
│         │R$ 2.310 │ │fat. 1.980│   │
│         └─────────┘ └──────────┘   │
├────────────────────────────────────┤
│ Gastos por categoria               │
│ Moradia      ██████████   1.850    │
│ Alimentação  ██████       1.020    │
│ Transporte   ███            410    │
│                     Ver todas ›    │
├────────────────────────────────────┤
│ Próximas contas · Dívidas · Metas  │
├────────────────────────────────────┤
│ Início Trans. Classif.(17) Plan. ⋯ │
└────────────────────────────────────┘
```

**T11 · Notificações (gaveta do sininho)** · MVP (Fase 8)
- **Componentes:** lista com tipo, título, quando e ação ("Ver"); "Marcar todas como lidas".
- **Estados:** vazio "Nenhum aviso".

**T12 · Relatórios (`/relatorios`)** · MVP básico (Fase 10), avançado na v1.1
- **Abas:** Por categoria (rosca até 5 fatias + "Outros", e tabela) · Evolução (12 meses) · Comparativo (mês × mês anterior, por categoria, com Δ R$ e Δ %) · Estabelecimentos (v1.1).
- **Filtros:** titular, conta, período, categoria, casa/pessoal.
- **Estados:** período sem dados.

**T20 · Transações (`/transacoes`)** · MVP (Fase 3)
- **Componentes:**
  - busca (descrição, valor, observação);
  - filtros em chips: período, titular, conta, categoria, tipo, casa/pessoal, status (pendente, a classificar, conciliada);
  - lista agrupada por dia, com o total do dia;
  - cada linha: ícone e cor da categoria, descrição, conta e titular, valor com cor e sinal, e selos (Parcela 3/10, ⇄ Transferência, Previsto conciliado, Manual, Pendente de sincronização);
  - rolagem infinita (virtualizada).
- **Seleção múltipla:** pressionar e segurar no celular, checkbox no desktop. A barra de lote permite: categoria, titular, casa/pessoal, ignorar, excluir (só manuais).
- **Estados:** filtro sem resultado ("Limpar filtros"); vazio total ("Importe um extrato ou lance à mão").

**T21 · Detalhe da transação (gaveta; `/transacoes/[id]`)** · MVP (Fase 3)
- **Campos editáveis:** valor (só manuais), data, descrição, categoria, titular, casa/pessoal, observação, conta (só manuais).
- **Somente leitura:** descrição original do banco, origem ("Importação de 03/11 · linha 14"), FITID, mês de referência.
- **Vínculos:** par da transferência, compra parcelada (com linha do tempo das parcelas), conta prevista conciliada, dívida, meta, estorno de qual compra.
- **Ações:**
  - criar regra a partir disto;
  - marcar e desmarcar como transferência;
  - desfazer conciliação;
  - **"Ignorar"** para importadas: sai de saldos e relatórios, mas segue bloqueando a reimportação;
  - **"Excluir"** só para manuais.
- **Estados:** transação de mês fechado (aviso antes de salvar).

**T22 · Novo lançamento (gaveta; `/lancar`)** · MVP online (Fase 3; parcelado na Fase 7); offline v1.1 (Fase 15)
- **Componentes:**
  - abas Gasto | Receita | Transferência;
  - campo de valor grande com teclado numérico do sistema, digitado como calculadora (2-3-9-0 → R$ 23,90);
  - grade de categorias (recentes primeiro);
  - conta (padrão: a última usada);
  - "quem gastou" (Casal | Igor | Agatha): só aparece com a configuração "Registrar quem gastou" ligada; o padrão é **Casal**;
  - data (chips Hoje e Ontem, e calendário);
  - "Mais detalhes": descrição, casa/pessoal, observação, **parcelado** (só em cartão; 2 a 24×; informar o total ou o valor da parcela, com prévia "10× de R$ 120,00"). Para carnê ou boleto parcelado fora do cartão, o app sugere criar uma recorrência;
  - botões "Salvar" e "Salvar e lançar outro".
- **Regras:**
  - na conta de cartão, o lançamento vai para a fatura certa pela data de fechamento;
  - em conta que recebe importação, nasce **pendente** (âmbar) até ser conciliado com o extrato.
- **Estados:** offline (v1.1: "Será sincronizado"); validação inline.

```
┌────────────────────────────────────┐
│ (Gasto●) (Receita) (Transferência) │
│                                    │
│             R$ 23,90               │
│                                    │
│ [Mercado][Uber][Delivery][Lazer][…]│
│ Conta: Nubank Agatha ▾   (Hoje)    │
│ + Mais detalhes                    │
│                                    │
│ [Salvar e lançar outro]  [Salvar]  │
└────────────────────────────────────┘
```

**T23 · Compra parcelada (`/parcelas/[id]`)** · MVP (Fase 7)
- **Componentes:** descrição, cartão, total, "Parcela 4 de 10"; linha do tempo das parcelas (pagas, desta fatura, futuras, faltantes); categoria; ações "cancelar parcelas futuras" (estorno ou antecipação) e "editar".
- **Estados:** parcela faltante em destaque.

**T30 · A classificar (`/a-classificar`)** · MVP (Fase 5)
- **Componentes:** contador e progresso ("12 de 30"); alternância Cartões | Lista; aba **Revisar** com contador; cartão de classificação (fluxo 3.3); lista agrupada por estabelecimento com lote; atalhos (desktop); toast com Desfazer; sugestão "Criar regra".
- **Estados:** vazio = "Tudo em dia ✓" com a última importação de cada conta; carregando com esqueleto do cartão; erro ao salvar (o item volta ao lugar e aparece um aviso).

```
┌────────────────────────────────────┐
│ A classificar          12 de 30    │
│ [Cartões | Lista]      Revisar (3) │
├────────────────────────────────────┤
│            UBER *TRIP              │
│             − R$ 23,90             │
│   seg, 10 nov · Nubank (Agatha)    │
│                                    │
│ [Transporte › Uber · regra]        │
│ [Lazer · você usou 2×]             │
│ [Outra categoria…]                 │
│                                    │
│ Titular: (Igor) (Agatha●)          │
│ (Casa●) (Pessoal)                  │
├────────────────────────────────────┤
│ ← Pular            Aceitar 1ª →    │
└────────────────────────────────────┘
```

#### Planejamento

**T40 · Planejamento (`/planejamento`)** · MVP (Fase 8)
- **Componentes:** atalhos em cards (Custo de vida, Recorrências, Dívidas, Plano de quitação; na v1.1 também Orçamento, Metas e Fechamento), cada um com um número-resumo ("Sobra prevista R$ 640", "3 contas esta semana", "Dívidas R$ 18.420").

**T41 · Custo de vida (`/planejamento/custo-de-vida`)** · MVP (Fase 8)
- **Componentes:**
  - seletor de mês;
  - **resumo** igual ao topo da planilha: Renda mensal (realizada + prevista), Gastos lançados, Sobra no mês (= sobra prevista após aportes, 5.5.7), Itens ainda sem valor, Total em dívidas;
  - **tabela** Item | Valor/mês | Status | Categoria | Observação. Itens "Preencher" ficam em âmbar com um campo inline para informar o valor (ex.: chegou a conta de luz) ou com "Ver transação";
  - "Somente fixos / Tudo";
  - botão **Exportar**.
- **Estados:**
  - mês sem recorrências → "Cadastre suas contas fixas" (atalho para Recorrências);
  - mês aberto → selo "parcial até hoje".

**T42 · Recorrências (`/planejamento/recorrencias`)** · MVP (Fase 8)
- **Lista:** agrupada em Receitas · Moradia e contas · Assinaturas · Carnês e parcelamentos · Acordos · Aportes. Cada item mostra o próximo vencimento, o valor (ou "variável") e o status do mês (✓ conciliado, previsto, atrasado).
- **Formulário (T42a):**
  - nome e tipo (receita, gasto ou aporte);
  - valor: fixo, variável ou estimado;
  - frequência: mensal, semanal, anual ou a cada N meses;
  - dia: dia fixo, N-ésimo dia útil ou último dia útil, com ajuste se cair em fim de semana ou feriado;
  - início e fim, ou nº de parcelas (com "já paguei X");
  - conta, categoria, titular, casa/pessoal;
  - "como aparece no extrato" (texto para conciliação);
  - tolerâncias de valor e data;
  - avisar N dias antes;
  - ligar a uma dívida ou meta.
  
  Toda recorrência de gasto aparece no Custo de vida (5.5.10).
- **Ações por ocorrência:** marcar como paga, pular, ajustar valor, desvincular.
- **Estados:** vazio com sugestões ("Salário", "Aluguel", "Internet"…).

**T43 · Orçamento (`/planejamento/orcamento`)** · v1.1 (Fase 12)
- **Componentes:**
  - mês;
  - total orçado × gasto;
  - por categoria: barra de progresso (âmbar a partir de 80%, vermelha a partir de 100%, sempre com % e ícone);
  - "na fatura aberta (conta no mês que vem): R$ X" quando o modo é mês da fatura;
  - edição inline;
  - "Copiar do mês anterior"; "Sugerir pela média de 3 meses".
- **Estados:** vazio → "Defina limites" com a sugestão automática.

**T44 · Dívidas (`/planejamento/dividas`)** · MVP (Fase 9)
- **Componentes:**
  - resumo: total restante, soma das parcelas por mês, % quitado, previsão de quitação total;
  - cards por dívida: credor, quanto falta, parcela, "x de y pagas", situação (selo com texto, não só cor), próximo vencimento;
  - filtros por situação.
- **Detalhe (T44a):** histórico (pagamentos, ajustes, renegociações), editar, registrar pagamento ou ajuste, ligar recorrência, proposta de quitação à vista.
- **Formulário:** credor, em nome de quem, situação (Em dia, Atrasada, A negociar, Pessoal, Quitada), valor original, quanto falta, parcela, nº de parcelas e pagas, dia de vencimento, juros ao mês (opcional), proposta de quitação (opcional), observações. Dívidas criadas a partir de um parcelamento de fatura (6.8.1) mostram o cartão de origem.
- **Estados:** vazio → "Nenhuma dívida cadastrada 🎉 ou cadastre a primeira".

**T45 · Plano de quitação (`/planejamento/dividas/plano`)** · MVP (Fase 9)
- **Componentes:**
  - **valor extra por mês** (campo e controle deslizante);
  - método: Bola de neve | Avalanche | Personalizado (arrastar para ordenar);
  - incluir as dívidas com situação "Pessoal"? (sim/não);
  - **comparativo** lado a lado: data de quitação total, total de juros pagos, meses;
  - **tabela por dívida:** ordem, data prevista de quitação, juros pagos;
  - **gráfico** de saldo devedor ao longo do tempo (área empilhada por dívida);
  - **cronograma mês a mês** (expansível).
- **Avisos:**
  - "Avalanche precisa da taxa de juros: 3 dívidas sem taxa ficam por último";
  - "Dívida a negociar sem parcela não entra na simulação até ter valor".
- **Estados:** sem dívidas; extra = 0 (mostra só o cronograma normal).

**T46 · Metas (`/planejamento/metas`)** · v1.1 (Fase 13)
- **Componentes:**
  - lista com anel de progresso, valor atual e alvo, aporte mensal e "Conclui em mar/2027";
  - **Reserva de emergência** com alvo sugerido = N meses × custo de vida essencial (N configurável);
  - detalhe com aportes e resgates, e conta vinculada (ex.: caixinha);
  - "Registrar aporte".
- **Estados:** vazio com sugestões (Reserva, CNH, Entrada moto); meta atingida (celebração discreta).

**T47 · Fechamento do mês (`/planejamento/fechamento/[aaaa-mm]`)** · v1.1 (Fase 16)
- **Componentes:** checklist do fluxo 3.4, resumo do mês, destino da sobra, botões "Fechar mês" e "Reabrir".
- **Estados:** mês já fechado (somente leitura, com "alterado depois de fechado" se for o caso).

#### Mais

**T50 · Mais (`/mais`)** · MVP
- Menu: Contas e cartões · Importações · Categorias · Regras · Exportar · Membros · Configurações · Sobre (versão) · Sair.

**T51 · Contas e cartões (`/mais/contas`)** · MVP (Fase 3)
- **Lista** agrupada por titular, com o saldo de cada conta e o total.
- **Detalhe (T51a):** saldo, gráfico de saldo de 90 dias, transações, "Conferir saldo" (informar o saldo do banco → diferença → criar ajuste), última importação.
- **Formulário (T51b):** tipo, banco, titular (Igor, Agatha ou Conjunta), nome, saldo inicial com data, cor; cartão: limite, fechamento, vencimento, finais e quem usa cada um, conta que costuma pagar a fatura.
- **Estados:** vazio → atalhos para os 4 bancos; conta arquivada (oculta, com "mostrar arquivadas").

**T52 · Faturas do cartão (`/mais/contas/[id]/faturas`)** · MVP (Fase 6)
- **Lista por mês:** aberta, fechada, paga, parcial, atrasada; total; vencimento; pago.
- **Detalhe (T52a):** itens, total calculado × total do banco, pagamentos que quitam esta fatura (cada pagamento aponta a fatura que quita; dá para trocar) e **próximas faturas com parcelas já comprometidas**. Fatura vencendo sem importação: "Informar valor" (vira previsão até a importação chegar).
- **Estados:** fatura sem itens; divergência de total.

**T53 · Importar (`/importar`)** · MVP (Fases 4, 6 e 7)
- **Assistente:** conta → arquivo → (mapeamento CSV | senha do PDF | confirmação da fatura) → pré-visualização → resultado (fluxo 3.2).
- **Componentes:** área de arrastar e soltar ou escolher arquivo; detector com o que foi reconhecido ("OFX · Inter · Conta 1234 · 01/10–31/10"); tabela de mapeamento; pré-visualização com resumo e abas; botão "Importar 48 transações".
- **Estados:** processando (etapas com check); arquivo inválido; já importado; erro parcial (aba Erros).

**T54 · Importações (`/mais/importacoes`)** · MVP (Fase 4)
- **Lista:** data, conta, arquivo, período, contadores, status, quem importou.
- **Detalhe (T54a):** contadores, linhas, "Desfazer importação".
- **Estados:** vazio → "Nenhuma importação ainda".

**T55 · Categorias (`/mais/categorias`)** · MVP (Fase 3)
- **Componentes:** árvore de dois níveis com arrastar para reordenar; adicionar e editar (nome, ícone de uma galeria, cor da paleta, tipo gasto ou receita, padrão casa ou pessoal, essencial sim/não); arquivar (com reatribuição das transações) e mesclar.
- **Estados:** categoria em uso não pode ser excluída, só arquivada.

**T56 · Regras (`/mais/regras`)** · MVP (Fase 5)
- **Lista** por prioridade (arrastar): resumo da condição → ação, "aplicada 42×", ativa sim/não.
- **Editor (T56a):**
  - condições: descrição contém, começa com ou é igual; regex (avançado); valor entre; conta; titular; tipo;
  - combinação "todas" ou "qualquer";
  - ações: categoria, titular, casa/pessoal, renomear, marcar como transferência para a conta X, ignorar, ligar a dívida ou meta;
  - "parar nas próximas regras";
  - **"Testar"**: mostra quantas transações dos últimos 90 dias casam, com exemplos;
  - "Aplicar às existentes", que não sobrescreve classificações manuais.
- **Estados:** vazio → explica com um exemplo.

**T57 · Exportar (`/mais/exportar`)** · MVP (Fase 11)
- **Componentes:** período, formato, conteúdo, titular (fluxo 3.5), botão Gerar, últimas exportações.
- **Estados:** gerando; erro ao gerar.

**T58 · Membros (`/mais/membros`)** · MVP para editar (Fase 3); v1.1 para convidar (Fase 18)
- **Componentes:** cards do Igor e da Agatha com nome, cor, "como aparece no extrato", login (sim/não) e papel; "Convidar Agatha" (v1.1).
- **Estados:** convite pendente, expirado.

**T59 · Configurações (`/mais/configuracoes`)** · cada bloco entra numa fase
- **Aparência** (Fase 3): tema.
- **Segurança** (Fase 1): trocar senha, sessões e dispositivos ativos, "sair de todos".
- **Finanças:**
  - mês de referência do cartão, mês da fatura ou da compra (Fase 6);
  - feriados locais (municipais e estaduais) para o cálculo de dias úteis (Fase 8).
- **Dados** (Fase 11): exportar tudo (JSON), apagar workspace (dupla confirmação).
- **Notificações** (T59a, Fase 14): ativar push (com instruções para iPhone se o app não estiver instalado), tipos, horários, antecedência.
- **IA** (Fase 17): ligar, modelo, teto mensal, uso no mês.
- **Sobre** (Fase 2).

**T60 · Offline (`/~offline`) e páginas de erro** · MVP (Fase 2)
- Offline: "Você está sem conexão", com "Tentar de novo" e, na v1.1, "Lançar mesmo assim" (fila offline).
- 404 e 500 em português, com um caminho de volta ao Início.

---

## 5. Modelo de dados

### 5.1 Convenções

- **Banco:** PostgreSQL 18. **Extensões:** `citext` (e-mails sem diferença de maiúsculas), `pg_trgm` (busca e similaridade de descrições), `unaccent` (busca sem acento).
- **Chaves primárias:** `uuid` com padrão `uuidv7()`, nativo no PG 18. É ordenável no tempo e também pode ser gerado no cliente, o que torna o lançamento offline idempotente.
- **Dinheiro:**
  - `bigint` em centavos, com sufixo `_cents`;
  - em `transactions.amount_cents` o valor tem **sinal**, na perspectiva da conta: negativo = saiu da conta (ou aumentou a dívida do cartão), positivo = entrou;
  - nas demais tabelas os valores são positivos, com `CHECK`;
  - o driver converte `int8` para `number` (seguro até 9 × 10¹⁵ centavos) e as somas no SQL são convertidas com `::bigint`.
- **Datas:**
  - `date` para datas civis (compra, vencimento);
  - `timestamptz` para instantes;
  - **meses** são `date` no dia 1 (ex.: `2026-11-01`), com `CHECK (extract(day from x) = 1)`.
- **Isolamento:**
  - toda tabela de domínio tem `workspace_id NOT NULL`, inclusive as filhas (`cards`, `card_numbers`, `installments`, `import_rows`, `debt_events`, `goal_contributions`…);
  - as FKs para tabelas do mesmo workspace são **compostas** (`(account_id, workspace_id) → accounts(id, workspace_id)`), então nada consegue apontar para dados de outro workspace, nem por bug;
  - o `workspace_id` vem **sempre da sessão**, nunca do cliente.
- **Auditoria básica:** `created_at` e `updated_at` em todas as tabelas; `created_by_user_id` onde importa.
- **Exclusão:** soft delete (`deleted_at`) só em lançamentos manuais. Importadas usam `ignored` para continuar bloqueando a reimportação.
- **Enums:** tipos enum do Postgres. Adicionar um valor é uma migração simples.

### 5.2 Enums

| Enum | Valores (rótulo na interface) |
|---|---|
| `member_role` | `owner` (dono), `member` (membro) |
| `account_type` | `checking` (conta corrente), `digital` (conta digital), `wallet` (carteira — PicPay etc.), `cash` (dinheiro), `savings` (reserva — caixinha/cofrinho/poupança), `credit_card` (cartão de crédito) |
| `transaction_kind` | `expense` (gasto), `income` (receita), `transfer` (transferência), `adjustment` (ajuste de saldo) |
| `transaction_status` | `confirmed` (confirmada), `pending` (pendente: lançada à mão, aguardando o extrato) |
| `spend_scope` | `household` (da casa), `personal` (pessoal) |
| `category_source` | `rule`, `history`, `ai`, `manual`, `system` |
| `transaction_source` | `import`, `manual`, `recurrence`, `system` |
| `invoice_status` | `open`, `closed`, `paid`, `partial` (o "atrasada" é derivado: vencida e não paga) |
| `import_status` | `uploaded`, `parsing`, `ready`, `committing`, `committed`, `failed`, `cancelled`, `undone` |
| `import_row_status` | `new`, `duplicate`, `possible_duplicate`, `error`, `excluded` |
| `file_type` | `ofx`, `csv`, `pdf` (`xlsx` reservado) |
| `recurrence_amount_type` | `fixed`, `variable`, `estimated` |
| `recurrence_frequency` | `weekly`, `monthly`, `every_n_months`, `yearly` |
| `day_rule` | `day_of_month`, `nth_business_day`, `last_business_day`, `weekday` |
| `shift_rule` | `none`, `next_business_day`, `previous_business_day` |
| `occurrence_status` | `expected` (previsto), `reconciled` (conciliado), `paid_manually` (marcado como pago), `skipped` (pulado) |
| `debt_status` | `on_track` (Em dia), `late` (Atrasada), `to_negotiate` (A negociar), `personal` (Pessoal), `paid_off` (Quitada) — os mesmos rótulos da planilha |
| `debt_origin` | `external` (acordos, pessoas, a negociar), `card_financing` (parcelamento de fatura de um cartão de vocês; 6.8.1) |
| `review_item_type` / `review_status` | `transfer_candidate`, `possible_duplicate`, `reconciliation_candidate`, `installment_missing`, `card_financing_candidate`, `balance_mismatch` / `open`, `accepted`, `dismissed` |
| `debt_event_type` | `payment`, `adjustment`, `renegotiation`, `interest` |
| `payoff_method` | `snowball`, `avalanche`, `custom` |
| `goal_kind` / `goal_status` | `emergency_fund`, `purchase`, `other` / `active`, `paused`, `achieved`, `archived` |
| `notification_type` | `bill_due`, `invoice_due`, `budget_80`, `budget_100`, `inbox_pending`, `import_done`, `debt_late`, `goal_reached`, `month_close_reminder`, `balance_mismatch` |
| `delivery_channel` / `delivery_status` | `in_app`, `push`, `email`, `whatsapp` / `pending`, `sent`, `failed`, `skipped` |

### 5.3 Tabelas

#### A. Identidade e acesso

**`users`** — pessoa com login. Tabela `user` do Better Auth, renomeada e com campos adicionais.

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| name | text | |
| email | citext UNIQUE | |
| email_verified | boolean | padrão false |
| image | text NULL | |
| must_change_password | boolean | padrão false; o seed grava **true**. Campo do servidor, nunca aceito do cliente |
| initial_password_expires_at | timestamptz NULL | prazo da senha inicial (72 h após o seed) |
| password_changed_at | timestamptz NULL | |
| failed_login_count | int | padrão 0 |
| locked_until | timestamptz NULL | bloqueio temporário |
| lockout_count | int | padrão 0; escalona o tempo de bloqueio |
| last_login_at | timestamptz NULL | |
| created_at, updated_at | timestamptz | |

**`auth_accounts`** — credenciais (tabela `account` do Better Auth). Campos: id, user_id → users, provider_id (`credential`), account_id, **password** (hash argon2id), campos de OAuth não usados, created_at, updated_at. Índices: (user_id); UNIQUE (provider_id, account_id).

**`auth_sessions`** — sessões. Campos: id, user_id → users, token UNIQUE, expires_at, ip_address, user_agent, created_at, updated_at. Índices: (user_id), (expires_at).

**`auth_verifications`** — tokens de uso único (reset de senha; v1.1). Campos: id, identifier, value, expires_at, created_at.

**`auth_rate_limits`** — contadores do limitador do Better Auth, guardados no banco para sobreviver a reinícios. Campos: key, count, last_request.

**`workspaces`**

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| name | text | "Igor & Agatha" |
| currency | char(3) | padrão 'BRL', CHECK = 'BRL' na v1 |
| timezone | text | padrão 'America/Sao_Paulo' |
| card_month_mode | text CHECK in ('invoice_due','purchase') | padrão `invoice_due` (regra na 5.5) |
| custom_holidays | date[] | padrão '{}': feriados municipais e estaduais (os nacionais são calculados) |
| ai_enabled | boolean | padrão false |
| ai_model | text NULL | padrão do app: `claude-opus-5-5` |
| ai_monthly_cap_usd_cents | int | padrão 200 (US$ 2,00) |
| surplus_split | jsonb NULL | ex.: `{"debts": 70, "goals": 30}` (sugestão da sobra) |
| created_at, updated_at | timestamptz | |

**`members`** — pessoas do casal (titulares). Pode ter ou não um login.

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| workspace_id | uuid FK | |
| user_id | uuid FK NULL → users | NULL = sem login (Agatha no início). UNIQUE (workspace_id, user_id) quando não nulo |
| display_name | text | "Agatha"; UNIQUE (workspace_id, display_name) |
| full_name | text NULL | como aparece nos bancos (detecção de PIX entre vocês) |
| name_aliases | text[] | padrão '{}': variações vistas em extratos ("AGATHA S", "A S OLIVEIRA") |
| role | member_role | padrão `member`; o seed grava `owner` para o Igor |
| color | text | token da paleta |
| is_active | boolean | padrão true |
| created_at, updated_at | timestamptz | |

**`invitations`** (v1.1) — convite para um membro existente ganhar login.
Campos: id, workspace_id, member_id → members, email citext, **token_hash** UNIQUE (o token em claro só existe no link), role, invited_by_user_id, expires_at (7 dias), accepted_at, revoked_at, created_at.

**`audit_logs`** — quem fez o quê.
Campos: id, workspace_id NULL (eventos de login podem não ter workspace), user_id NULL, action (ex.: `auth.login_failed`, `auth.locked`, `transaction.update`, `import.undo`, `rule.apply_existing`), entity_type, entity_id NULL, changes jsonb (antes e depois, sem segredos), ip inet NULL, user_agent NULL, created_at.
Índices: (workspace_id, created_at desc), (entity_type, entity_id).

#### B. Instituições, contas, cartões e faturas

**`institutions`** — bancos (dados de referência). Linhas globais com `workspace_id` NULL; vocês podem criar bancos extras.
Campos: id, workspace_id NULL, code UNIQUE (`nubank`, `inter`, `c6`, `picpay`…), name, compe_code ('260', '077', '336', '380'), ofx_identifiers text[] (valores de ORG/FID/BANKID vistos nos OFX, para autodetecção), color, logo_slug, created_at.

**`accounts`** — contas de dinheiro de qualquer tipo, inclusive a "conta" de cada cartão.

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | UNIQUE (id, workspace_id) para as FKs compostas |
| workspace_id | uuid FK | |
| institution_id | uuid FK NULL | NULL para Dinheiro |
| holder_member_id | uuid FK NULL → members | **titular** no banco. **NULL = conta conjunta** (no nome dos dois). Só registra em nome de quem a conta está; o dinheiro é sempre do casal |
| name | text | "Inter Igor", "Nubank Agatha – Cartão"; UNIQUE (workspace_id, name) |
| type | account_type | |
| initial_balance_cents | bigint | padrão 0; saldo **no início** do dia abaixo |
| initial_balance_date | date | |
| account_number_hash | text NULL | SHA-256 com salt do número da conta (ACCTID do OFX), só para reconhecer a conta; o número em si não é guardado |
| preferred_format | text NULL | ex.: `ofx`, `csv:nubank-conta`, `pdf:nubank-fatura` |
| external_provider / external_id | text NULL | reservado para Open Finance |
| include_in_totals | boolean | padrão true |
| color, icon, sort_order | | |
| archived_at | timestamptz NULL | |
| created_at, updated_at | timestamptz | |

**`cards`** — configuração 1:1 de uma conta `credit_card`.

| Campo | Tipo | Regras / notas |
|---|---|---|
| account_id | uuid PK, FK → accounts | a conta precisa ser do tipo credit_card (validado no app e por trigger) |
| workspace_id | uuid FK | FK composta com a conta |
| credit_limit_cents | bigint NULL | |
| closing_day | smallint CHECK 1–31 | padrão para calcular faturas; a data real fica em `invoices` |
| due_day | smallint CHECK 1–31 | |
| network | text NULL | mastercard, visa, elo |
| default_payment_account_id | uuid FK NULL → accounts | conta que costuma pagar a fatura (ajuda na detecção) |
| created_at, updated_at | timestamptz | |

**`card_numbers`** — finais dos cartões (físico, virtual, adicional) e **quem usa** cada um.
Campos: id, workspace_id, card_account_id → cards, last4 char(4), member_id → members, label ('físico', 'virtual', 'adicional Igor'), created_at. UNIQUE (card_account_id, last4).

**`invoices`** — faturas.

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| workspace_id | uuid FK | |
| card_account_id | uuid FK → cards | |
| reference_month | date (dia 1) | **mês do vencimento**; UNIQUE (card_account_id, reference_month) |
| closing_date, due_date | date | |
| status | invoice_status | |
| total_cents | bigint | soma dos itens, mantida pelo app (compras − créditos) |
| statement_total_cents | bigint NULL | total informado pelo banco (arquivo ou digitado) |
| paid_cents | bigint | padrão 0; soma das transações com `paid_invoice_id` = esta fatura |
| minimum_payment_cents | bigint NULL | |
| source_import_id | uuid FK NULL → imports | |
| notes | text NULL | |
| created_at, updated_at | timestamptz | |

Índice: (workspace_id, due_date).

**`balance_snapshots`** — saldos informados pelo banco (OFX) ou digitados, para conferência.
Campos: id, workspace_id, account_id, as_of_date, balance_cents (do banco, ao fim do dia), computed_balance_cents (do app no momento), **difference_cents** (coluna gerada = balance − computed), source (`ofx`, `csv`, `manual`), import_id NULL, adjustment_transaction_id NULL (ajuste criado), created_by_user_id, created_at.
Índice: (account_id, as_of_date desc).

#### C. Transações, estabelecimentos e parcelas

**`merchants`** — estabelecimentos normalizados. São a base do aprendizado.

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| workspace_id | uuid FK | |
| key | text | normalizado: "UBER", "IFOOD", "PIX:FULANO DE TAL"; UNIQUE (workspace_id, key) |
| display_name | text | "Uber" |
| learned_category_id | uuid FK NULL → categories | categoria dominante nas classificações manuais |
| learned_confidence | numeric(4,3) | 0–1 (consistência) |
| manual_count | int | nº de classificações manuais ou confirmadas |
| bank_category_hint | text NULL | categoria que o banco atribui (C6 e Nubank trazem) |
| last_classified_at | timestamptz NULL | |
| created_at, updated_at | timestamptz | |

Índice GIN `key gin_trgm_ops` (similaridade).

**`transactions`** — o coração do sistema.

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | uuidv7; pode vir do cliente (offline) |
| workspace_id | uuid FK | |
| account_id | uuid FK (composta) | |
| invoice_id | uuid FK NULL | itens de cartão (a fatura a que o lançamento pertence) |
| paid_invoice_id | uuid FK NULL → invoices | **só em pagamentos de fatura:** qual fatura este pagamento quita (regra na 6.7) |
| kind | transaction_kind | |
| status | transaction_status | padrão `confirmed`; manual em conta que recebe importação nasce `pending` |
| date | date | data da compra ou movimento, como o banco informa |
| posted_date | date NULL | data de lançamento, se diferente |
| report_month | date (dia 1) | **mês de referência** (regra na 5.5); recalculado se a fatura ou o modo mudar |
| amount_cents | bigint CHECK ≠ 0 | com sinal (5.1) |
| description | text | exibida e editável |
| description_raw | text | como veio do banco (ou como foi digitada) |
| merchant_id | uuid FK NULL | |
| category_id | uuid FK NULL | **NULL = "A classificar"** (só para gasto e receita) |
| category_source | category_source NULL | |
| rule_id | uuid FK NULL | regra que classificou |
| suggestions | jsonb NULL | até 3 `{category_id, source, confidence, reason}` pendentes |
| member_id | uuid FK NULL → members | **quem gastou — opcional.** **NULL = "Casal"** (padrão). Só é preenchido por escolha explícita, por regra, ou, na importação, pelo dono do final do cartão quando `card_numbers` estiver configurado. Na interface o campo fica escondido, a menos que a configuração "Registrar quem gastou" esteja ligada (decisão do usuário, 11.10) |
| scope | spend_scope | padrão: o `default_scope` da categoria, senão `household` |
| notes | text NULL | observação |
| transfer_peer_id | uuid FK NULL UNIQUE → transactions | a outra perna da transferência |
| transfer_account_id | uuid FK NULL → accounts | conta do outro lado, quando a outra perna ainda não chegou |
| installment_id | uuid FK NULL UNIQUE → installments | se é uma parcela |
| recurrence_occurrence_id | uuid FK NULL UNIQUE | se concilia uma conta prevista |
| debt_id | uuid FK NULL | pagamento de dívida: gasto em Dívidas que também abate o saldo da dívida (inclui parcelamento de fatura, 6.8.1) |
| goal_id | uuid FK NULL | aporte ou resgate de meta |
| refund_of_id | uuid FK NULL → transactions | estorno de qual compra |
| source | transaction_source | |
| import_id, import_row_id | uuid FK NULL | rastreabilidade |
| dedupe_key | text NULL | `fitid:…`, `ext:…` ou `hash:…` (seção 6.6) |
| external_id | text NULL | ID do Open Finance (futuro) |
| ignored | boolean | padrão false; fora de saldos e relatórios, mas mantém a chave de deduplicação |
| reviewed_at / reviewed_by_user_id | NULL | |
| client_created_at | timestamptz NULL | quando foi lançada offline |
| created_by_user_id, updated_by_user_id | uuid | |
| created_at, updated_at, deleted_at | timestamptz | |

Restrições e índices:
- `UNIQUE (account_id, dedupe_key) WHERE dedupe_key IS NOT NULL` — garantia final contra duplicata.
- `CHECK (kind <> 'transfer' OR category_id IS NULL)`.
- `CHECK (kind <> 'transfer' OR transfer_peer_id IS NOT NULL OR transfer_account_id IS NOT NULL)`: toda transferência sabe de qual conta veio ou para qual foi, mesmo antes de a outra perna chegar.
- `(workspace_id, date DESC, id DESC)` — listas paginadas por cursor.
- `(workspace_id, report_month, category_id) WHERE NOT ignored AND deleted_at IS NULL` — relatórios.
- Índice parcial da **caixa A classificar**: `(workspace_id, date DESC) WHERE category_id IS NULL AND kind IN ('expense','income') AND NOT ignored AND deleted_at IS NULL`.
- `(account_id, date)`, `(invoice_id)`, `(merchant_id)`, `(member_id, report_month)`.
- GIN `description gin_trgm_ops` — busca e suspeita de duplicata.

**`installment_purchases`** — compras parceladas.

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| workspace_id, account_id | uuid FK | conta do cartão de crédito. Carnê ou crediário fora do cartão é uma **recorrência** com nº de ocorrências (6.8) |
| description | text | sem o sufixo "Parcela n/N" |
| merchant_id, category_id, member_id | uuid FK NULL | herdados pelas parcelas |
| scope | spend_scope | |
| purchase_date | date NULL | se o banco informa |
| installment_count | smallint CHECK 2–120 | |
| installment_amount_cents | bigint > 0 | valor típico da parcela |
| total_cents | bigint > 0 | |
| first_installment_month | date (dia 1) | mês de referência da parcela 1 |
| status | text: active, finished, cancelled | |
| origin | text: import, manual | |
| match_key | text | chave de ligação (6.8) |
| created_at, updated_at | timestamptz | |

Índices: (workspace_id, status), (account_id, match_key).

**`installments`** — cada parcela, prevista ou realizada.
Campos: id, workspace_id, purchase_id → installment_purchases, number (1..n), expected_month (dia 1), amount_cents, status, created_at, updated_at.
- **Status:** `before_tracking` (anterior ao uso do app), `expected` (prevista, sem transação), `posted` (tem transação, pendente ou confirmada), `missing` (a fatura do mês veio sem ela), `cancelled`.
- A parcela realizada é a transação com `installment_id` igual ao id da parcela.
UNIQUE (purchase_id, number); índice (expected_month) WHERE status = 'expected' — serve à projeção do "comprometido futuro".

#### D. Classificação

**`categories`**

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| workspace_id | uuid FK | |
| parent_id | uuid FK NULL → categories | máximo de 2 níveis (validado) |
| name | text | UNIQUE (workspace_id, parent_id, name) NULLS NOT DISTINCT |
| kind | text: expense, income | |
| icon | text | nome do ícone (lucide) |
| color | text | token da paleta categórica |
| default_scope | spend_scope NULL | ex.: Vestuário → pessoal |
| is_essential | boolean | entra no "custo de vida essencial" (alvo da reserva) |
| system_key | text NULL | ex.: `debts`, `installments`, `reserve`, `salary`, `fees` (lógica do sistema sem depender do nome) |
| sort_order | int | |
| archived_at | timestamptz NULL | |
| created_at, updated_at | timestamptz | |

**`rules`** — regras do usuário.

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| workspace_id | uuid FK | |
| name | text | |
| priority | int | menor roda antes |
| is_active | boolean | |
| conditions | jsonb | `{"match":"all"\|"any","items":[{"field":"description\|merchant\|amount\|account\|member\|kind\|bank_category","op":"contains\|equals\|starts_with\|ends_with\|regex\|gt\|lt\|between\|in","value":…}]}`, validado por schema Zod |
| actions | jsonb | `{"category_id"?, "member_id"?, "scope"?, "rename_to"?, "mark_as"?: "transfer"\|"ignore", "transfer_account_id"?, "debt_id"?, "goal_id"?}` |
| stop_processing | boolean | padrão true |
| times_applied / last_applied_at | int / timestamptz | |
| created_from_transaction_id | uuid NULL | |
| created_by_user_id, created_at, updated_at | | |

Índice: (workspace_id, is_active, priority).

**`ai_requests`** (v1.1) — custo e auditoria da IA.
Campos: id, workspace_id, purpose (`classify`, `pdf_extract`), model, items_count, input_tokens, output_tokens, cache_read_tokens, cost_usd_micros, status (`ok`, `error`, `refused`), error NULL, created_at.
Índice: (workspace_id, created_at). O teto mensal é checado somando `cost_usd_micros` do mês.

**`review_items`** — pendências da aba **Revisar**: o que o sistema não decidiu sozinho.

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| workspace_id | uuid FK | |
| type | review_item_type | |
| subject_transaction_id | uuid FK NULL → transactions | a transação em questão |
| candidate_transaction_id | uuid FK NULL → transactions | o par sugerido (transferência, duplicata, lançamento manual) |
| related_id | uuid NULL | ocorrência, parcela ou saldo conferido envolvido (conforme o tipo) |
| score | numeric(4,3) NULL | confiança da sugestão |
| payload | jsonb | detalhes para a tela (motivos da pontuação, valores) |
| status | review_status | padrão `open` |
| resolved_at / resolved_by_user_id | NULL | |
| created_at | timestamptz | |

Índices: (workspace_id, status, created_at desc); UNIQUE (type, subject_transaction_id, candidate_transaction_id) NULLS NOT DISTINCT, para não repetir a mesma sugestão.

#### E. Importação

**`csv_layouts`** — presets do sistema (`workspace_id` NULL) e mapeamentos salvos por vocês.
Campos:
- id, workspace_id NULL, institution_id NULL, name ("Nubank — extrato da conta (CSV)");
- statement_kind (`account`, `card_invoice`);
- **header_signature** (cabeçalho normalizado, para autodetecção);
- **mapping** jsonb, com as chaves `delimiter`, `encoding`, `skip_rows`, `date_column`, `date_format`, `description_columns[]`, `amount_column` ou `debit_column` + `credit_column`, `sign_convention` (`negative_is_outflow`, `positive_is_outflow`, `debit_credit_columns`, `type_column`), `type_column` + `type_values`, `decimal_separator`, `installment_column`, `card_last4_column`, `external_id_column`, `bank_category_column`, `balance_column`;
- fitid_stable boolean (o banco mantém o ID entre exportações?);
- version, created_at, updated_at.

**`imports`**

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| workspace_id, account_id | uuid FK | |
| invoice_id | uuid FK NULL | fatura (criada ou encontrada) |
| created_by_user_id | uuid | |
| source | text: file, open_finance | |
| file_name, file_type, file_size | | |
| file_sha256 | text | detecta reenvio; índice (account_id, file_sha256) |
| layout_id | uuid FK NULL → csv_layouts | |
| parser / parser_version | text | ex.: `ofx@1`, `csv:c6-fatura@2`, `pdf:nubank-fatura@1` |
| status | import_status | |
| period_start, period_end | date NULL | |
| statement_balance_cents / statement_balance_date | NULL | saldo final informado (OFX) |
| statement_total_cents | bigint NULL | total da fatura informado |
| counts | jsonb | `{total, new, duplicate, possible_duplicate, error, transfers, installments, reconciled, by_rule, by_history, unclassified}` |
| error_message | text NULL | |
| temp_file_path | text NULL | só enquanto não confirmada (criptografado) |
| file_deleted_at | timestamptz NULL | |
| committed_at, undone_at, undone_by_user_id | NULL | |
| created_at, updated_at | timestamptz | |

Índice: (workspace_id, created_at desc).

**`import_rows`** — a pré-visualização e a rastreabilidade linha a linha.
Campos:
- id, workspace_id, import_id, row_index;
- **raw** jsonb (a linha original; no OFX, o bloco `STMTTRN`);
- campos extraídos: date, amount_cents, description_raw, fitid NULL, external_id NULL, installment_number NULL, installment_total NULL, card_last4 NULL, bank_category NULL, balance_after_cents NULL;
- dedupe_key, status (import_row_status), duplicate_of_transaction_id NULL, error NULL;
- **proposals** jsonb (categoria sugerida e origem; candidata a transferência; conta prevista; compra parcelada; lançamento manual a conciliar);
- user_decision (`import`, `skip`) NULL;
- transaction_id NULL (depois de confirmar).

UNIQUE (import_id, row_index). As linhas ficam guardadas: são poucos KB e permitem reprocessar sem o arquivo original.

#### F. Planejamento

**`recurrences`** — contas e receitas recorrentes.

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| workspace_id | uuid FK | |
| name | text | "Aluguel", "Salário", "Carnê móveis" |
| kind | text: expense, income, saving | `saving` = aporte planejado (ex.: "Reserva R$ 200/mês"); concilia com transferência para conta Reserva |
| amount_type | recurrence_amount_type | variável sem valor no mês = **"Preencher"** |
| amount_cents | bigint NULL | fixo ou estimativa |
| category_id, account_id, member_id | uuid FK NULL | conta esperada ajuda na conciliação |
| scope | spend_scope | |
| frequency / interval | recurrence_frequency / smallint | padrão 1 |
| day_rule / day_value | day_rule / smallint | ex.: `nth_business_day` + 5 = 5º dia útil |
| saturday_is_business_day | boolean | padrão false. O modelo "Salário" marca true, porque no prazo de pagamento de salário (CLT) o sábado conta como dia útil |
| shift_rule | shift_rule | se cair em fim de semana ou feriado (nacionais calculados + `workspaces.custom_holidays`) |
| start_date / end_date | date / date NULL | |
| occurrences_total | smallint NULL | carnê ou acordo: nº de parcelas |
| occurrences_offset | smallint | padrão 0; quantas já tinham sido pagas antes do app |
| match_pattern | text NULL | como aparece no extrato (ex.: "ALUGUEL\|PIX ENVIADO JOAO") |
| amount_tolerance_pct / date_tolerance_days | numeric / smallint | padrões 10% e 5 dias |
| auto_reconcile | boolean | padrão true |
| debt_id / goal_id | uuid FK NULL | acordo de dívida, aporte de meta |
| notify_days_before | smallint | padrão 3 |
| is_active | boolean | |
| created_at, updated_at | timestamptz | |

**`recurrence_occurrences`** — cada vencimento previsto.
Campos: id, workspace_id, recurrence_id, due_date, report_month, sequence_number NULL (parcela k de n), expected_amount_cents NULL (NULL + variável = "Preencher"), actual_amount_cents NULL, status (occurrence_status), resolved_at, notes.
- A transação que concilia é a que tem `recurrence_occurrence_id` igual ao id da ocorrência.
- "Atrasada" não é um status gravado: é derivado (`status = expected` e `due_date` < hoje).
- UNIQUE (recurrence_id, due_date); índice (workspace_id, due_date, status).

**`budgets`** (v1.1)
Campos: id, workspace_id, category_id, month (dia 1), amount_cents > 0, member_id NULL (orçamento pessoal no futuro), created_at, updated_at.
UNIQUE (workspace_id, category_id, month, member_id) NULLS NOT DISTINCT. A deduplicação dos alertas fica em `notifications.dedupe_key`.

**`debts`**

| Campo | Tipo | Regras / notas |
|---|---|---|
| id | uuid PK | |
| workspace_id | uuid FK | |
| creditor | text | **Credor** |
| description | text NULL | |
| holder_member_id | uuid FK → members | em nome de quem |
| status | debt_status | **Situação**; "Pessoal" = dívida com pessoa |
| origin | debt_origin | padrão `external`; `card_financing` = parcelamento de fatura (6.8.1) |
| card_account_id | uuid FK NULL → accounts | cartão de origem, quando `card_financing` |
| original_amount_cents | bigint NULL | valor total da dívida ou do acordo |
| remaining_cents | bigint ≥ 0 | **Quanto falta**; atualizado por eventos |
| installment_amount_cents | bigint NULL | **Parcela/mês** |
| installments_total / installments_paid | smallint NULL / smallint | nº de parcelas pagas e total |
| due_day / next_due_date | smallint NULL / date NULL | |
| interest_rate_monthly | numeric(7,4) NULL | % ao mês; necessário para a avalanche |
| minimum_payment_cents | bigint NULL | para dívida sem parcela fixa |
| settlement_offer_cents | bigint NULL | proposta de quitação à vista (negociação) |
| priority | smallint NULL | ordem manual |
| recurrence_id | uuid FK NULL | recorrência que gera as parcelas |
| started_at / paid_off_at | date NULL | |
| notes | text NULL | |
| archived_at, created_at, updated_at | timestamptz | |

Índice: (workspace_id, status).

**`debt_events`** — pagamentos, ajustes e renegociações.
Campos: id, workspace_id, debt_id, date, type (debt_event_type), amount_cents (pagamento positivo reduz o saldo), remaining_after_cents, transaction_id NULL UNIQUE, note, created_by_user_id, created_at.
Índice: (debt_id, date). O `remaining_after_cents` permite saber quanto faltava no fim de qualquer mês (exportação de meses passados).

**`debt_plans`** — um por workspace.
Campos: workspace_id PK, method (payoff_method), extra_monthly_cents (padrão 0), custom_order uuid[], include_personal boolean (padrão true; inclui as dívidas com situação "Pessoal"), updated_at, updated_by_user_id.

**`goals`** (v1.1)
Campos: id, workspace_id, name, kind, target_cents, target_date NULL, monthly_contribution_cents NULL, **linked_account_id** NULL (o saldo da conta reserva é o progresso), months_of_expenses NULL (reserva: N meses), priority, icon, color, status, achieved_at, created_at, updated_at.

**`goal_contributions`** (v1.1)
Campos: id, workspace_id, goal_id, date, amount_cents (positivo = aporte, negativo = resgate), transaction_id NULL UNIQUE, note, created_by_user_id, created_at.

**`month_closings`** (v1.1)
Campos: id, workspace_id, month (dia 1), status (`open`, `closed`, `reopened`), closed_at, closed_by_user_id, **summary** jsonb (fotografia dos totais), changed_after_close boolean, notes.
UNIQUE (workspace_id, month).

#### G. Notificações e sincronização

**`notifications`**
Campos: id, workspace_id, recipient_user_id NULL (NULL = todos os membros com login), type (notification_type), title, body, url (link interno), **dedupe_key** UNIQUE (ex.: `budget_80:{categoria}:2026-11`, `bill_due:{ocorrência}:D-3`), payload jsonb, scheduled_for, read_at, created_at.
Índices: (recipient_user_id, read_at), (scheduled_for).

**`notification_deliveries`** — uma linha por canal. Adicionar WhatsApp é adicionar um canal, sem mudar o resto.
Campos: id, notification_id, user_id, channel (delivery_channel), status (delivery_status), attempts, last_error, provider_message_id, sent_at, created_at.
Índice: (status, channel).

**`push_subscriptions`** (v1.1)
Campos: id, user_id, endpoint UNIQUE, p256dh, auth, user_agent, device_label, created_at, last_success_at, failure_count. Inscrições que respondem 404 ou 410 são removidas.

**`notification_preferences`** (v1.1)
Campos: (user_id, type) PK, push boolean, email boolean, whatsapp boolean, lead_days NULL, quiet_hours jsonb NULL.

**`sync_mutations`** (v1.1) — idempotência do offline.
Campos: id (gerado no cliente) PK, user_id, type (ex.: `transaction.create`), entity_id, payload_hash, status (`applied`, `rejected`), error NULL, received_at, applied_at.

**Jobs:** o pg-boss cria e gerencia o próprio schema (`pgboss`).

### 5.4 Como as entidades pedidas mapeiam

| Pedido | Tabela(s) |
|---|---|
| users | `users` (+ `auth_accounts`, `auth_sessions`, `auth_verifications`, `auth_rate_limits`) |
| workspaces / members | `workspaces`, `members`, `invitations` |
| accounts / cards | `accounts`, `cards`, `card_numbers`, `institutions` |
| statements / invoices | `invoices` (faturas) e `balance_snapshots` (saldos dos extratos); o extrato importado em si é um `imports` |
| transactions / installments | `transactions`, `installment_purchases`, `installments`, `merchants` |
| categories / rules | `categories`, `rules` (+ `ai_requests`) |
| recurring | `recurrences`, `recurrence_occurrences` |
| budgets | `budgets` |
| debts | `debts`, `debt_events`, `debt_plans` |
| goals | `goals`, `goal_contributions` |
| imports | `imports`, `import_rows`, `csv_layouts` |
| notifications | `notifications`, `notification_deliveries`, `push_subscriptions`, `notification_preferences` |
| (extras) | `audit_logs`, `review_items`, `month_closings`, `sync_mutations` |

### 5.5 Regras de cálculo (fonte única da verdade)

Todas as telas, relatórios e a exportação usam estas definições. Elas viram funções testadas.

1. **Transação válida para cálculos:** `NOT ignored AND deleted_at IS NULL`.
2. **Saldo da conta em D** = `initial_balance_cents` + Σ `amount_cents` das transações válidas da conta com `initial_balance_date ≤ date ≤ D`.
   - **Cartão:** saldo negativo = valor devido. **Limite disponível** = limite + saldo.
   - Transações pendentes entram no saldo **previsto**, mas não no **confirmado**.
3. **Mês de referência (`report_month`):**
   - conta corrente, digital, carteira, dinheiro ou reserva → mês de `date`;
   - cartão com `card_month_mode = invoice_due` (padrão) → `invoices.reference_month` (mês do vencimento da fatura);
   - cartão com `purchase` → mês de `date`;
   - lançamento manual no cartão → fatura calculada pela data e pelo dia de fechamento (compra no dia de fechamento ou depois vai para a fatura seguinte);
   - parcela no modo `purchase` → a parcela *n* conta no mês da compra + (n − 1). Assim cada parcela fica no seu mês, mesmo quando o banco repete a data da compra em todas.
4. **Receitas do mês M** = Σ `amount_cents` com `kind = income` e `report_month = M`.
5. **Gastos do mês M** = −Σ `amount_cents` com `kind = expense` e `report_month = M`. Estornos são gastos positivos e reduzem o total.
6. **Transferência ou gasto:**
   - transferências e ajustes nunca entram em receitas nem em gastos; só nos saldos;
   - **pagamento de fatura** é transferência;
   - **aplicação e resgate em reserva** são transferências;
   - **parcela de qualquer dívida** (acordo, pessoa, parcelamento de fatura) é gasto (categoria Dívidas) e também abate a dívida.
   - **parcelamento de fatura:** a parte financiada entra como **gasto positivo** (crédito) em Dívidas no mês do parcelamento. Assim as compras originais não contam duas vezes: no total, conta o que foi pago naquele mês mais as parcelas de cada mês seguinte (6.8.1).
7. **Sobras do mês M** (três números, sempre com estes nomes):
   - **Sobra realizada** = Receitas − Gastos (regras 4 e 5), só com o que já aconteceu.
   - **Previstos pendentes de M.** Cada valor entra por **um único caminho**, para nada contar duas vezes:
     1. receitas previstas ainda não conciliadas (ex.: salário que ainda não caiu);
     2. recorrências de gasto **fora de cartão** não conciliadas, pelo valor fixo ou estimado. "Preencher" sem estimativa conta zero e aparece como alerta. As cobradas em cartão entram pelo caminho 3;
     3. **cartões, no modo mês da fatura**, o que vence em M:
        - fatura já importada → seus itens já estão no realizado;
        - senão, total **informado** → entra o total informado, **no lugar** das parcelas e recorrências previstas daquele cartão em M;
        - senão → entram as parcelas e recorrências previstas daquele cartão.
        
        **No modo mês da compra:** as parcelas e recorrências de cartão previstas para M;
     4. aportes planejados (recorrências `saving`) ainda não conciliados.
   - **Sobra prevista** = Sobra realizada + (1) − (2) − (3).
   - **Sobra prevista após aportes** = Sobra prevista − aportes do mês (transferências já feitas para contas Reserva + (4)).
   - Gastos variáveis futuros (ex.: o mercado da semana que vem) não são estimados. Os números consideram só o que é conhecido.
8. **"A classificar"** = `kind IN (expense, income) AND category_id IS NULL` (transações válidas).
9. **Em conta de cartão**, crédito que não é pagamento (ex.: "Estorno") é **gasto com valor positivo**, não receita.
10. **Custo de vida do mês M** (tela T41 e aba exportada):
    1. **Linhas de recorrência:** as ocorrências de M das recorrências de gasto.
       - Valor = real conciliado → senão valor fixo ou estimado → senão vazio.
       - Status = **Confirmado** quando há valor; **Preencher** quando é variável sem valor.
       - **Exceção:** uma recorrência cobrada em cartão cuja fatura de M foi **informada** e ainda não importada fica dentro da linha da fatura (passo 3), para não contar duas vezes.
    2. **Linhas de categoria:** para cada categoria de gasto com movimento em M, o total realizado das transações que **não** estão ligadas a uma linha do passo 1. Categorias pequenas podem ser agrupadas em "Outros" (limite configurável).
    3. **Linhas de cartão:** para cada cartão cuja fatura de M ainda não foi importada:
       - "Fatura <cartão> (informada)", com o total informado;
       - sem total informado, "Parcelas previstas — <cartão>", só com as parcelas (as recorrências desse cartão já estão no passo 1).
    4. **Linhas de aporte:** cada recorrência `saving` de M (valor real ou previsto) e "Outros aportes" (transferências avulsas para contas Reserva).
    5. **Renda mensal** = receitas realizadas + receitas previstas pendentes de M.
    6. **Total em dívidas** = Σ `remaining_cents` das dívidas não quitadas. Para meses passados, o valor do fim daquele mês.
    7. **Invariante testada:** Renda mensal − soma das linhas = **sobra prevista após aportes** (regra 7). A tela, a planilha exportada e o Início mostram o mesmo número.
11. **Filtros:**
    - **Período:** um mês (padrão) ou um intervalo. As somas usam `report_month` dentro do intervalo; as listas usam `date`.
    - **Titular** filtra por `transactions.member_id` (quem gastou). "Casal" = tudo.
    - **Conta** filtra por `account_id`; a lista de contas pode ser filtrada pelo titular da conta.
    - **Casa/Pessoal** filtra por `scope`.
12. **Comparação com o mês anterior:** mesma regra aplicada a M−1, com Δ em reais e Δ em % (quando M−1 for 0, mostra "novo").

### 5.6 Seed inicial de categorias

Ícones da biblioteca lucide. Cores vêm da paleta categórica do design system. **E** = essencial (entra no custo de vida essencial, que define o alvo da reserva).

| Categoria (ícone) | Subcategorias | Observações |
|---|---|---|
| Moradia (`house`) **E** | Aluguel (`key-round`), Luz (`zap`), Água (`droplet`), Internet (`wifi`), Gás (`flame`) | |
| Alimentação (`utensils`) | Mercado (`shopping-cart`) **E**, Delivery (`bike`), Restaurante (`utensils-crossed`) | |
| Transporte (`bus`) **E** | Ônibus (`bus-front`), Uber (`car-taxi-front`), Combustível (`fuel`) | |
| Contas (`receipt`) **E** | Celular (`smartphone`), Assinaturas (`repeat`), *Tarifas e juros (`percent`)* | *subcategoria sugerida a mais: IOF, juros, anuidade, multa* |
| Parcelas (`layers`) **E** | — | mantida como na planilha; ver Apêndice B.7 |
| Dívidas (`hand-coins`) **E** | — | `system_key = debts` |
| Saúde (`heart-pulse`) **E** | — | |
| Educação (`graduation-cap`) | — | |
| Lazer (`party-popper`) | — | |
| Vestuário (`shirt`) | — | padrão: pessoal |
| Casa (`sofa`) | — | |
| Reserva (`piggy-bank`) | — | `system_key = reserve`; para aportes que **saem** do controle de vocês (ex.: conta não cadastrada) |
| Outros (`circle-ellipsis`) | *Repasses (`send`)* | *sugerida a mais: PIX para conta da casa ainda não cadastrada (6.7)* |
| **Receitas (adição):** Salário (`briefcase`), Bonificação (`gift`), Reembolsos (`undo-2`), Rendimentos (`trending-up`), Outras receitas (`circle-plus`) | | o seed pedido só tinha gastos |

### 5.7 Diagramas ER

**Núcleo financeiro**

```mermaid
erDiagram
  USERS ||--o{ AUTH_SESSIONS : "sessões"
  USERS ||--o{ AUTH_ACCOUNTS : "credenciais"
  USERS |o--o{ MEMBERS : "login de"
  WORKSPACES ||--|{ MEMBERS : "pessoas"
  MEMBERS ||--o{ INVITATIONS : "convite para"
  WORKSPACES ||--o{ ACCOUNTS : "contas"
  INSTITUTIONS ||--o{ ACCOUNTS : "banco"
  MEMBERS ||--o{ ACCOUNTS : "titular"
  ACCOUNTS ||--o| CARDS : "config. de cartão"
  CARDS ||--o{ CARD_NUMBERS : "finais"
  MEMBERS ||--o{ CARD_NUMBERS : "usa"
  CARDS ||--o{ INVOICES : "faturas"
  ACCOUNTS ||--o{ TRANSACTIONS : "lançamentos"
  INVOICES ||--o{ TRANSACTIONS : "itens"
  INVOICES ||--o{ TRANSACTIONS : "quitada por (pagamentos)"
  CATEGORIES ||--o{ CATEGORIES : "subcategorias"
  CATEGORIES ||--o{ TRANSACTIONS : "classifica"
  MERCHANTS ||--o{ TRANSACTIONS : "estabelecimento"
  MEMBERS ||--o{ TRANSACTIONS : "quem gastou"
  TRANSACTIONS |o--o| TRANSACTIONS : "par de transferência"
  INSTALLMENT_PURCHASES ||--|{ INSTALLMENTS : "parcelas"
  INSTALLMENTS |o--o| TRANSACTIONS : "realizada em"
  ACCOUNTS ||--o{ BALANCE_SNAPSHOTS : "saldos conferidos"

  ACCOUNTS {
    uuid id PK
    uuid workspace_id FK
    uuid holder_member_id FK
    text type
    bigint initial_balance_cents
    date initial_balance_date
  }
  INVOICES {
    uuid id PK
    uuid card_account_id FK
    date reference_month
    date due_date
    bigint total_cents
    bigint paid_cents
  }
  TRANSACTIONS {
    uuid id PK
    uuid account_id FK
    uuid invoice_id FK
    date date
    date report_month
    bigint amount_cents
    text kind
    text status
    uuid category_id FK
    uuid member_id FK
    text scope
    text dedupe_key
  }
```

**Importação, planejamento e sistema**

```mermaid
erDiagram
  WORKSPACES ||--o{ IMPORTS : "importações"
  ACCOUNTS ||--o{ IMPORTS : "destino"
  INSTITUTIONS ||--o{ CSV_LAYOUTS : "presets"
  CSV_LAYOUTS ||--o{ IMPORTS : "layout usado"
  IMPORTS ||--|{ IMPORT_ROWS : "linhas"
  IMPORTS ||--o{ TRANSACTIONS : "criou"
  IMPORT_ROWS |o--o| TRANSACTIONS : "virou"
  RULES ||--o{ TRANSACTIONS : "classificou"
  TRANSACTIONS ||--o{ REVIEW_ITEMS : "pendências (aba Revisar)"
  WORKSPACES ||--o{ RECURRENCES : "recorrências"
  RECURRENCES ||--|{ RECURRENCE_OCCURRENCES : "gera"
  RECURRENCE_OCCURRENCES |o--o| TRANSACTIONS : "conciliada com"
  CATEGORIES ||--o{ BUDGETS : "orçamento"
  WORKSPACES ||--o{ DEBTS : "dívidas"
  DEBTS ||--o{ DEBT_EVENTS : "pagamentos e ajustes"
  DEBT_EVENTS |o--o| TRANSACTIONS : "origem"
  DEBTS |o--o| RECURRENCES : "parcelas do acordo"
  DEBTS }o--o| ACCOUNTS : "cartão de origem (parcelamento)"
  WORKSPACES ||--o| DEBT_PLANS : "plano"
  WORKSPACES ||--o{ GOALS : "metas"
  GOALS ||--o{ GOAL_CONTRIBUTIONS : "aportes"
  GOAL_CONTRIBUTIONS |o--o| TRANSACTIONS : "origem"
  GOALS }o--o| ACCOUNTS : "conta reserva"
  WORKSPACES ||--o{ MONTH_CLOSINGS : "fechamentos"
  WORKSPACES ||--o{ NOTIFICATIONS : "avisos"
  NOTIFICATIONS ||--|{ NOTIFICATION_DELIVERIES : "entregas"
  USERS ||--o{ PUSH_SUBSCRIPTIONS : "dispositivos"
  USERS ||--o{ NOTIFICATION_PREFERENCES : "preferências"
  WORKSPACES ||--o{ AI_REQUESTS : "uso de IA"
  WORKSPACES ||--o{ AUDIT_LOGS : "auditoria"
```

---

## 6. Motor de importação e classificação

### 6.1 Visão geral

O motor não depende da origem dos dados. OFX, CSV, PDF e, no futuro, Open Finance produzem o mesmo formato intermediário e passam pelo mesmo pipeline. Cada etapa é uma função pura testável. A gravação acontece numa única transação de banco, no fim.

```mermaid
flowchart LR
  A["Fonte: OFX · CSV · PDF · (Open Finance)"] --> B["Detecção: formato, codificação, banco, conta, tipo"]
  B --> C["Parser → ParsedRow[]"]
  C --> D["Normalização"]
  D --> E["Deduplicação"]
  E --> F["Vínculos: transferências, fatura, parcelas, previstos, manuais"]
  F --> G["Classificação: regras → histórico"]
  G --> H["Pré-visualização (import_rows)"]
  H -->|confirmar| I["Gravação atômica"]
  I --> J["Pós: IA (opcional), orçamento, avisos, apagar arquivo"]
```

### 6.2 Contrato interno: `ParsedRow`

Todo parser devolve uma lista com, no mínimo:

| Campo | Descrição |
|---|---|
| `date` | data civil da transação (`AAAA-MM-DD`) |
| `amountCents` | inteiro com sinal, **na perspectiva da conta** (compra no cartão = negativo) |
| `descriptionRaw` | texto original |
| `fitid?` / `externalId?` | identificadores do banco (OFX FITID; "Identificador" do CSV Nubank; ID do Open Finance) |
| `installment?` | `{ number, total }` |
| `cardLast4?` | final do cartão |
| `bankCategory?` | categoria atribuída pelo banco |
| `purchaseDate?` | data original da compra (parcelas) |
| `balanceAfterCents?` | saldo após o lançamento, se o arquivo traz |
| `raw` | a linha original, para rastreabilidade e reprocessamento |

Além das linhas, o parser devolve metadados: período, saldo final e data (OFX), total da fatura, vencimento, fechamento e identificação da conta.

### 6.3 Detecção

- **Formato pelo conteúdo:**
  - OFX: começa com `OFXHEADER:` ou contém `<OFX>`;
  - PDF: começa com `%PDF-`;
  - CSV: texto com delimitador consistente, testando `;`, `,` e tab.
- **Codificação:** BOM indica UTF-8. Sem BOM, tenta UTF-8 estrito; se falhar, usa Windows-1252, comum em OFX de bancos brasileiros (`CHARSET:1252`). A decodificação usa `TextDecoder`, que no Node já suporta windows-1252.
- **Banco e layout:**
  - OFX: campos `<ORG>`, `<FID>` e `<BANKID>` (códigos COMPE: 260 Nubank, 077 Inter, 336 C6, 380 PicPay);
  - CSV: assinatura do cabeçalho normalizado (minúsculas, sem acento, sem espaços extras) comparada aos `csv_layouts`;
  - PDF: palavras-chave e CNPJ do emissor no texto.
- **Conta:** o hash do ACCTID do OFX é comparado com `accounts.account_number_hash`; o final do cartão com `card_numbers`; se nada bater, vale a conta escolhida. Divergência bloqueia com aviso.
- **Tipo:** no OFX, `BANKMSGSRSV1` é extrato e `CREDITCARDMSGSRSV1` é cartão. No CSV, vale o `statement_kind` do layout. PDF de fatura é reconhecido por "vencimento", "total da fatura" e "fechamento".

### 6.4 Parsers

**OFX** — parser próprio, pequeno e tolerante, com testes sobre arquivos reais. Os OFX de bancos brasileiros têm variações que as bibliotecas genéricas tratam mal:
- aceita **SGML 1.x** (tags sem fechamento) e **XML 2.x**;
- `DTPOSTED` no formato `AAAAMMDDHHMMSS[-3:BRT]` vira **data civil**; a hora e o fuso são ignorados para a transação não "pular" de dia;
- `TRNAMT` aceita ponto ou vírgula decimal (há bancos que geram vírgula);
- usa `TRNTYPE`, `FITID`, `NAME` e `MEMO`. A descrição é o mais informativo dos dois últimos; ambos ficam em `raw`;
- `LEDGERBAL`/`BALAMT` + `DTASOF` viram um `balance_snapshot` (conferência automática);
- `DTSTART`/`DTEND` viram o período da importação;
- FITID repetido dentro do mesmo arquivo faz aquele banco cair para a chave por hash.

**CSV** — os bytes são decodificados e o PapaParse cuida de aspas e delimitador. Depois aplica-se o `csv_layout`: colunas, formato de data, separador decimal ("1.234,56" ou "1234.56"), convenção de sinal, e as linhas a pular no início e no fim (alguns extratos trazem dados da conta antes da tabela).

**PDF (faturas e, se necessário, extratos)** — os PDFs dos bancos são digitais (texto, não imagem), então dá para extrair o texto com posição usando `unpdf` (pdf.js no servidor). Em cima disso roda um **parser por banco e por tipo de documento**, com regras de linha e coluna.
- **Fatura:** itens (data, descrição, valor, parcela), total, saldo anterior, pagamentos, vencimento e fechamento.
- **Extrato:** lançamentos, saldo inicial e saldo final. Só para os bancos sem OFX/CSV, como talvez o PicPay e o C6 (pergunta 11.1).
- PDF com senha: a senha é pedida na hora e usada só em memória.
- **Conferência obrigatória:**
  - fatura: saldo anterior − pagamentos/créditos + compras e encargos = total (com os campos que o PDF fornecer);
  - extrato: saldo inicial + lançamentos = saldo final.
  
  Se não fechar, a importação fica marcada "não confere" e exige confirmação explícita.
- **Plano B (v1.1, opt-in):** extração do PDF pela API do Claude, com saída estruturada no mesmo `ParsedRow`, para layouts novos ou mudados. Passa pela mesma conferência.

**Presets planejados** (levantamento de novembro de 2026 — **a confirmar com arquivos reais**, perguntas 11.1 e 11.2):

| Banco | Extrato da conta | Fatura do cartão | Observações |
|---|---|---|---|
| Nubank | **OFX** (preferido) e CSV (esperado: `Data, Valor, Identificador, Descrição`, com um ID estável por transação) | **PDF** (pedido pelo app, enviado por e-mail); não foi encontrada exportação oficial em CSV ou OFX | parcela na descrição: "… - Parcela 3/10" |
| Inter | **OFX** e CSV (com linhas de cabeçalho da conta; `;` e vírgula decimal) | **PDF** (CSV/OFX não confirmados) | |
| C6 | exportação por e-mail, até 180 dias — formato a confirmar | **CSV** (também XLS e PDF) | as colunas de final do cartão e de parcela permitem saber quem gastou |
| PicPay | extrato por e-mail — formato a confirmar (provavelmente PDF) | **PDF** (provável) | o saldo da carteira PicPay também é uma conta |

Para qualquer outro banco: mapeamento manual de CSV, salvo como layout do workspace.

### 6.5 Normalização

- **Descrição exibida:**
  - remove espaços repetidos e aplica maiúsculas e minúsculas de forma inteligente ("UBER *TRIP" → "Uber Trip");
  - remove prefixos de adquirentes e intermediários (`PAG*`, `MP*`, `PG *`, `IFD*`, `EC *`, `MERCPAGO*`, `PAYPAL *`, `SUMUP *`…);
  - remove sufixos de cidade, UF e país, e o trecho "Parcela n/N".
- **`merchant_key`:** maiúsculas, sem acento, sem pontuação, sem sequências numéricas longas (IDs, NSU). Para PIX: `PIX:` + nome da contraparte, com fragmentos de CPF (`•••.456.789-••`) removidos.
- **Parcela:**
  - primeiro a coluna do layout (C6);
  - depois os padrões do preset ("Parcela 3/10", "PARC 03/10", "3 de 10");
  - no genérico, só com a palavra "parc"/"parcela" e 1 ≤ n ≤ total ≤ 48, para não confundir com datas como "15/11".
- **Dicas de tipo** (palavras-chave por banco): pagamento de fatura, "pagamento recebido", estorno, IOF, juros, encargos, multa, anuidade, tarifa, rendimento, aplicação e resgate (RDB, CDB, caixinha, cofrinho, porquinho), PIX enviado ou recebido, TED, transferência, salário.
- **Sinal:** sempre na perspectiva da conta. Na fatura, compra fica negativa e estorno ou pagamento fica positivo.
- **Tipo inicial (`kind`):**
  - valor negativo → gasto; positivo → receita;
  - **exceções:** transferências detectadas (6.7); crédito em cartão que não é pagamento → gasto positivo (estorno); rendimento → receita (Rendimentos).

### 6.6 Deduplicação

São três camadas, e cada uma pega um caso que a anterior deixa passar.

1. **Chave determinística por conta** (`dedupe_key`), com índice único no banco:
   - `fitid:<FITID>` quando o banco mantém o FITID estável entre exportações. Isso é marcado no layout e validado nos testes reimportando o mesmo período;
   - `ext:<id>` quando há um ID nativo (Nubank CSV "Identificador"; Open Finance);
   - senão `hash:` = SHA-256 de (conta + data + valor + descrição normalizada + **parcela n/N**, se houver, + **ordinal**).
     - **A parcela é obrigatória na chave.** Vários bancos repetem a data da compra em todas as parcelas, e a descrição normalizada não tem o "Parcela n/N"; sem ela, a 4/10 teria a mesma chave da 3/10 e seria descartada como duplicata.
     - O ordinal é a posição entre linhas idênticas do mesmo dia. Sem ele, duas corridas de Uber de R$ 12,90 no mesmo dia virariam uma só.
2. **Dentro do mesmo arquivo:** linhas idênticas recebem ordinais 1, 2, 3… Arquivos com períodos sobrepostos reproduzem os mesmos ordinais para os dias completos.
3. **Suspeita (não bloqueia, pergunta):** mesma conta, mesmo valor, data a até 2 dias e descrição parecida (similaridade de trigramas ≥ 0,6) com uma transação de **outra origem**, ou seja, um formato diferente do mesmo banco ou um lançamento manual. Vira "possível duplicata" na pré-visualização, com padrão "não importar".
   - **Lançamento manual pendente** é tratado como **conciliação**, não como duplicata: a importada assume data, descrição, FITID e status confirmado, e herda a categoria, a observação e o titular do lançamento manual.

**Contadores** na pré-visualização e no histórico: novas · duplicadas (ignoradas) · possíveis duplicatas · erros.
**Recomendação de uso:** um formato fixo por conta (`accounts.preferred_format`), para não misturar OFX e CSV do mesmo banco.

### 6.7 Transferências e pagamento de fatura

- **Candidatos a par:** uma saída na conta A e uma entrada na conta B do mesmo workspace (B ≠ A), mesmo valor absoluto, datas a até 3 dias (PIX no mesmo dia; TED em D+1), nenhuma das duas já vinculada.
- **Pontuação:**
  - \+ valor exato; + mesma data;
  - \+ palavras-chave (PIX, TED, TRANSF, PAGAMENTO FATURA, PAGAMENTO RECEBIDO);
  - \+ nome do titular de B na descrição de A (via `members.full_name` e `name_aliases`);
  - \+ B é cartão e A cita "fatura" ou o banco do cartão;
  - \+ A é a `default_payment_account` do cartão B;
  - − se uma das pernas já tem categoria de gasto dada à mão.
- **Decisão:** um candidato único com pontuação alta é vinculado automaticamente (as duas pernas viram `transfer`, com `transfer_peer_id`). Vários candidatos, ou pontuação média, viram sugestão: na pré-visualização, ou na aba Revisar (`review_items` do tipo `transfer_candidate`) quando a outra perna chega numa importação posterior.
- **Perna única:** "Pagamento de fatura Nubank" na conta do Igor antes de a fatura ser importada vira transferência com `transfer_account_id` = cartão Nubank e fica aguardando. Quando a fatura chega com "Pagamento recebido" de mesmo valor, o app liga as duas.
- **Qual fatura o pagamento quita** (`transactions.paid_invoice_id`, gravado nas duas pernas):
  - a fatura **fechada mais antiga** daquele cartão que ainda tem saldo em aberto;
  - se todas estiverem quitadas, a fatura aberta (pagamento antecipado);
  - dá para trocar no detalhe da fatura.
  
  Isso resolve o caso comum em que o "Pagamento recebido" aparece listado na fatura **seguinte**.
- **Efeitos:** `invoices.paid_cents` = soma dos pagamentos ligados; status `paid` (≥ total) ou `partial`.
- **Reserva:** aplicação e resgate (caixinha, RDB, cofrinho, porquinho) viram transferência para a conta do tipo Reserva. Se essa conta estiver ligada a uma meta, também viram aporte ou resgate da meta (v1.1).
- **PIX entre vocês para conta não cadastrada:** o app sugere cadastrar a conta. Enquanto ela não existir, o PIX conta como gasto em "Outros › Repasses", para a sobra não ficar errada (pergunta 11.17).
- **Garantia testada:** importar o extrato da conta e a fatura do mesmo mês produz gasto total = soma das compras do cartão + gastos da conta, **sem** o pagamento da fatura.

### 6.8 Parcelas

- **Identificação:** coluna do layout, padrão na descrição ou PDF (6.5).
- **Chave da compra (`match_key`):** conta + `merchant_key` (sem o sufixo de parcela) + total de parcelas + valor da parcela (tolerância de ±R$ 0,05, porque a 1ª parcela às vezes absorve centavos) + data da compra, quando o banco informa.
- **Ligação:**
  1. Procura uma compra ativa com a mesma chave cuja parcela *n* esteja prevista para o mês desta fatura (±1 mês). Se achar, liga.
  2. Se não achar, cria a compra:
     - parcelas 1..n−1 com status `before_tracking` (anteriores ao app, sem transação);
     - parcela *n* `posted`;
     - parcelas n+1..total `expected`, com `expected_month` = mês desta fatura + k.
- **Comprometido futuro:** Σ das parcelas `expected` por mês. Aparece no Início, nas próximas faturas e na sobra prevista.
- **Parcela que não veio:** se uma parcela `expected` não aparece na fatura importada do mês dela (antecipação, estorno, erro do banco), vira `missing`, com aviso na fatura e na aba Revisar.
- **Lançamento manual parcelado no cartão:** cria a compra, a transação da **1ª parcela como pendente** (aparece em Transações na hora, na fatura certa) e as parcelas 2..n como `expected`, sem transação. Quando a fatura é importada, a linha "Parcela 1/n" concilia com a pendente (6.9) e as seguintes se ligam às previstas. Em cartão sem importação, o job de virada de fatura confirma a pendente e materializa as próximas parcelas a cada fechamento.
- **Carnê pago fora do cartão** (ex.: loja de móveis): é uma **recorrência** com nº de ocorrências, que pode ser ligada a uma dívida.
- **Estorno de compra parcelada:** oferece cancelar as parcelas futuras, com confirmação.

#### 6.8.1 Parcelamento de fatura, rotativo e encargos

Esses lançamentos parecem "parcelas", mas não são compras: são financiamento de compras que **já foram contadas** como gasto. Tratá-los como compra parcelada duplicaria gastos, dívidas e o comprometido futuro.

- **Detecção:** palavras-chave por banco ("parcelamento de fatura", "parc fatura", "crédito de parcelamento", "juros rotativo", "encargos", "IOF", "multa", "pagamento mínimo"). Nada disso entra em `installment_purchases`.
- **Rotativo, juros, IOF, multa e anuidade** são gastos em "Contas › Tarifas e juros". O valor que ficou para a fatura seguinte já está no saldo da conta do cartão, então não precisa de dívida separada.
- **Parcelamento de fatura** (o banco parcela o que não foi pago):
  1. A aba Revisar mostra "Isto parece um parcelamento de fatura. Registrar como dívida?" (`review_items` do tipo `card_financing_candidate`).
  2. Ao confirmar, nasce uma dívida `card_financing` com: credor = banco do cartão; valor financiado; nº de parcelas e valor da parcela; total a pagar (os juros são a diferença); e uma recorrência ligada, que projeta as próximas parcelas no cartão.
  3. **A parte financiada vira um gasto positivo (crédito) em Dívidas** no mês do parcelamento. Se o banco já mostra esse crédito na fatura, a própria linha é classificada assim; se não mostra, o app cria o lançamento. Com isso, as compras daquele mês contam só pelo que foi pago à vista.
  4. Cada "Parcelamento de fatura n/N" das faturas seguintes é **gasto em Dívidas**, concilia com a recorrência e abate a dívida (um `debt_event`), exatamente como a parcela de um acordo.
  5. **Resultado:** ao longo do tempo, conta-se o valor das compras mais os juros, uma vez só, e cada mês reflete o dinheiro que de fato saiu (coerente com o regime de caixa).

### 6.9 Conciliação com previstos e com lançamentos manuais

- **Contas previstas:** para cada transação nova, o motor busca ocorrências `expected` com:
  - vencimento a até `date_tolerance_days`;
  - mesma direção (gasto ou receita). Exceção: uma recorrência de aporte (`kind = saving`) concilia com a **transferência de saída** para uma conta do tipo Reserva;
  - valor dentro da tolerância (ou recorrência variável);
  - descrição casando com `match_pattern`, quando houver;
  - a conta esperada, quando definida.

  Uma ocorrência única e forte é conciliada automaticamente (status `reconciled`, `actual_amount_cents` preenchido). Do contrário, vira sugestão. Exemplo: "CRED SALARIO EMPRESA X" ↔ "Salário (5º dia útil)". Quando a conta de luz (variável) é conciliada, o valor real **preenche o "Preencher"** do custo de vida.
- **Lançamentos manuais pendentes:** a mesma lógica da suspeita de duplicata (6.6). Mesma conta, valor igual e até 3 dias de diferença → conciliar (automático se único; sugestão se houver mais de um).
- **Dívidas:** transação conciliada com uma recorrência ligada a uma dívida gera um `debt_event` de pagamento. O app atualiza "quanto falta", soma uma parcela paga e, se for o caso, marca a dívida como quitada (com confirmação).

### 6.10 Classificação: ordem e decisões

1. **Regras do usuário**
   - Rodam por prioridade crescente. A primeira que casa define a categoria.
   - As demais ações (titular, casa/pessoal, renomear, marcar como transferência, ligar a dívida ou meta) se acumulam, até uma regra com "parar nas próximas".
   - Origem registrada: `rule`.
2. **Aprendizado por estabelecimento**
   - Considera só as classificações **manuais ou confirmadas** do `merchant_key`:
     - consistência ≥ 90% com ≥ 2 ocorrências → **aplica automaticamente** (origem `history`, selo "automático", e dá para revisar);
     - abaixo disso → **sugestão pré-selecionada** na caixa "A classificar".
   - Sem chave exata: similaridade de trigramas ≥ 0,6 com estabelecimentos conhecidos gera **só sugestão**.
   - Sinal fraco: a categoria que o banco atribui (C6, Nubank) é mapeada para as categorias de vocês. O mapeamento é aprendido à medida que vocês confirmam.
   - Titular: segue a ordem de `transactions.member_id` (5.3): na importação, o final do cartão define o membro; senão, o titular da conta.
3. **IA** (opcional, v1.1)
   - Só para o que sobrou sem categoria, num lote assíncrono depois da importação.
   - **Nunca aplica:** só grava `suggestions` com confiança e um motivo curto.
4. **Sem nada** → vai para "A classificar".

**Detalhes:**
- **Reclassificar à mão** atualiza o aprendizado. Se a mudança contradiz uma regra, o app pergunta: "Ajustar a regra 'UBER → Uber'?".
- **"Aplicar regra às existentes"** mostra antes quantas transações mudariam. Por padrão, não sobrescreve classificações manuais.
- **Métrica:** cada importação registra quantas foram classificadas por regra, por histórico e quantas ficaram sem categoria (`imports.counts`). É o indicador do objetivo "80% automático".

### 6.11 IA com Claude (v1.1, opt-in)

- **Ativação:**
  - desligada por padrão;
  - liga em Configurações › IA;
  - chave `ANTHROPIC_API_KEY` só no servidor;
  - teto mensal (padrão US$ 2,00), controlado por `ai_requests`: ao atingir o teto, a IA para até o mês seguinte e o app avisa.
- **Chamada:**
  - SDK oficial `@anthropic-ai/sdk`, Messages API;
  - **Structured Outputs** (`output_config.format` com JSON Schema): lista de `{transaction_id, category_id, confidence, reason}`. O `category_id` é restrito, por enum no schema, aos IDs enviados;
  - instruções fixas e lista de categorias no início do prompt, para aproveitar o cache de prompt entre lotes da mesma importação;
  - `stop_reason: "refusal"` é tratado (o item fica sem sugestão);
  - para os modelos que suportam, o fallback do lado do servidor fica habilitado.
- **Modelo:**
  - padrão `claude-opus-5-5` com esforço `low`;
  - alternativa mais barata: `claude-haiku-5-5`. A escolha é de vocês (pergunta 11.14).
  - Estimativa para ~150 itens por mês: Opus 5.5 ≈ US$ 0,30–0,60/mês; Haiku 5.5 ≈ US$ 0,01/mês.
- **O que é enviado:**
  - **vai:** descrição normalizada, valor, dia da semana, tipo de conta (cartão ou conta), categoria do banco, e alguns exemplos do histórico de vocês (estabelecimento → categoria);
  - **nunca vai:** nomes de contas, números, CPF;
  - nomes de pessoas em PIX são trocados por "[PESSOA]".
- **Cache por estabelecimento:** o app não pergunta de novo sobre um estabelecimento que ainda tem sugestão pendente.
- **Falhas:** a IA nunca bloqueia nada; o item só fica sem sugestão.

### 6.12 Qualidade do motor

- **Fixtures reais anonimizadas** por banco e formato em `tests/fixtures/<banco>/<formato>/`, com "golden files" (arquivo → `ParsedRow[]` esperado).
  - Um script local de anonimização troca nomes, CPF e números e mantém a estrutura.
  - Arquivos reais **nunca** entram no repositório.
- **Testes de propriedade:**
  - importar 2× = 0 novas na segunda;
  - a ordem das linhas não muda o resultado;
  - a soma dos valores é preservada;
  - a deduplicação é idempotente.
- **Testes de negócio:** "não contar duas vezes" (conta + fatura do mesmo mês), "parcelas consecutivas ligam à mesma compra", "conferência da fatura PDF fecha".
- **Versão do parser:** gravada em cada importação (`parser_version`). Se um parser for corrigido, as linhas guardadas (`import_rows.raw`) permitem reprocessar e comparar.

---

## 7. Arquitetura

### 7.1 Visão geral

```mermaid
flowchart LR
  subgraph DEV["Celular / desktop"]
    P["PWA<br/>React + service worker + IndexedDB"]
  end
  subgraph VPS["VPS · Docker Compose"]
    C["Caddy<br/>HTTPS automático"] --> N["Next.js 16<br/>RSC · Server Actions · Route Handlers"]
    N --> DB[("PostgreSQL 18")]
    W["Worker<br/>pg-boss (jobs)"] --> DB
    BK["Backup<br/>pg_dump + age + rclone"] --> DB
  end
  P <--> C
  W --> WP["Web Push<br/>(serviços dos navegadores)"]
  W --> AI["API do Claude<br/>(opcional, v1.1)"]
  W --> EM["E-mail (v1.1)"]
  BK --> S3["Armazenamento externo<br/>(S3 compatível)"]
```

É um único código-fonte com dois processos: o **app** (Next.js) atende o navegador, e o **worker** roda os jobs. Os dois usam o mesmo banco e os mesmos módulos de domínio.

### 7.2 Stack, versões e justificativas

| Camada | Escolha (nov/2026) | Por quê |
|---|---|---|
| Framework | **Next.js 16.4** (App Router, Turbopack, React 19.2) | Decidido. Server Components simplificam as telas de leitura; Server Actions, os formulários |
| Linguagem | TypeScript estrito | |
| Banco | **PostgreSQL 18** | `uuidv7()` nativo, `NULLS NOT DISTINCT`, índices parciais, `pg_trgm` |
| ORM | **Drizzle ORM 0.45.x** + drizzle-kit | Ver abaixo |
| Autenticação | **Better Auth 1.7** + `@node-rs/argon2` | E-mail/senha, sessões no banco, limite de tentativas, ganchos para o bloqueio e o primeiro acesso, adapter oficial para Drizzle; plugins de passkey no futuro |
| UI | **Tailwind CSS v4 + shadcn/ui** (Radix), lucide, Sonner (toasts), Vaul (gavetas), Motion (gestos de deslizar) | Decidido; componentes acessíveis que vivem no repositório |
| Gráficos | **Recharts 3** via componentes *Chart* do shadcn/ui | Ver abaixo |
| Formulários | React Hook Form + **Zod 4** (o mesmo schema valida no servidor) | |
| PWA | **Serwist 9.5** (`@serwist/turbopack`) + `app/manifest.ts` | Sucessor mantido do next-pwa, com suporte oficial a Turbopack (o service worker é compilado e servido por um route handler) |
| Offline (v1.1) | IndexedDB via **Dexie** | Fila de lançamentos e cache das listas |
| Jobs | **pg-boss 12** | Fila, retentativas e agendamento (cron com fuso) dentro do próprio Postgres: um serviço a menos que Redis |
| Datas | date-fns 4 + `@date-fns/tz`; módulo próprio de dias úteis e feriados nacionais | |
| Planilha | **ExcelJS 4.4** | Fórmulas, formatos numéricos, validação e formatação condicional. Sem lançamento desde 2023: fica isolado atrás de uma interface, com SheetJS como plano B |
| CSV / PDF | PapaParse / `unpdf` (pdf.js) | |
| Push (v1.1) | `web-push` (VAPID) | |
| IA (v1.1) | `@anthropic-ai/sdk` | |
| Testes | Vitest, Playwright, fast-check, Testcontainers (Postgres real), axe | |
| Logs | pino, com redação de campos sensíveis | |
| Pacotes | pnpm; Node 24 LTS | |

**ORM: Drizzle em vez de Prisma.**
1. Os relatórios são SQL de agregação (GROUP BY por mês e categoria, CTEs, janelas). O Drizzle é "SQL em TypeScript": consultas complexas ficam tipadas sem cair em SQL cru.
2. O modelo usa recursos do Postgres que o Drizzle declara direto no schema: índices parciais, `CHECK`, `NULLS NOT DISTINCT`, colunas geradas, FKs compostas, `pg_trgm`. No Prisma, vários exigem SQL manual na migração.
3. Não há engine nem etapa de geração de client: a imagem Docker fica menor e o build, mais simples.
4. As migrações saem em SQL legível, revisado em cada mudança.
5. O Better Auth tem adapter oficial para Drizzle.

**Ressalva:** o Drizzle 1.0 ainda está em *release candidate* (a versão estável hoje é a 0.45.x). Proposta: usar a 0.45.x e **só o query builder no estilo SQL**, evitando a API relacional v1 (que sai no 1.0). Assim a migração futura fica trivial.

O **Prisma 7** também seria uma escolha válida, se vocês preferirem padronizar com outros projetos (pergunta 11.21). O modelo de dados traduz 1:1.

**Gráficos: Recharts via shadcn.**
- Os componentes de gráfico do shadcn/ui **são** Recharts. Com isso, gráficos e o resto da interface compartilham o mesmo tema (variáveis CSS do claro e do escuro).
- A camada de acessibilidade do Recharts dá navegação por teclado e descrição para leitor de tela.
- Cobre barras, linhas, áreas e rosca, em SVG nítido em qualquer tela. O pacote só carrega nas telas com gráfico.
- **Alternativas descartadas:** Tremor (também Recharts por baixo, mais opinativo), Nivo e ECharts (mais pesados), visx (baixo nível, mais código).

**Princípios de visualização:**
- barras horizontais ordenadas para categorias, em vez de pizza com muitas fatias (rosca só com até 5 fatias + "Outros");
- valores sempre visíveis em texto;
- cor da categoria consistente em todo o app.

### 7.3 Estrutura de pastas

```
couple-finance/
├─ src/
│  ├─ app/
│  │  ├─ (auth)/entrar · trocar-senha · esqueci-senha · redefinir-senha/[token] · convite/[token]
│  │  ├─ (app)/layout.tsx              # exige sessão + senha trocada; navegação
│  │  ├─ (app)/page.tsx                # Início
│  │  ├─ (app)/transacoes · a-classificar · lancar · importar · parcelas/[id] · relatorios
│  │  ├─ (app)/planejamento/custo-de-vida · orcamento · recorrencias · dividas · metas · fechamento
│  │  ├─ (app)/mais/contas · importacoes · categorias · regras · exportar · membros · configuracoes
│  │  ├─ boas-vindas/
│  │  ├─ api/auth/[...all]/route.ts    # Better Auth
│  │  ├─ api/importacoes/route.ts      # upload multipart (fora do limite das Server Actions)
│  │  ├─ api/exportar/route.ts         # gera .xlsx/.zip
│  │  ├─ api/sync/route.ts             # fila offline (v1.1)
│  │  ├─ api/push/route.ts             # inscrição de push (v1.1)
│  │  ├─ api/health/route.ts
│  │  ├─ serwist/[path]/route.ts       # service worker (Serwist + Turbopack)
│  │  ├─ sw.ts · manifest.ts · ~offline/page.tsx
│  │  └─ globals.css                   # tokens de tema (claro/escuro)
│  ├─ features/                        # domínio por módulo
│  │  ├─ auth · members · accounts · cards · transactions
│  │  ├─ imports/  (detect · parsers/ofx|csv|pdf · presets · normalize · dedupe · matching · commit)
│  │  ├─ classification/ (rules-engine · learning · ai)
│  │  ├─ recurrences · budgets · debts/(simulator) · goals · reports · closing
│  │  ├─ export/ (xlsx · csv)
│  │  └─ notifications/ (channels: in-app · push · email · whatsapp)
│  ├─ server/
│  │  ├─ db/ (client.ts · schema/*.ts · queries/)
│  │  ├─ dal.ts            # requireSession/requireMember: a fonte da verdade de autorização
│  │  ├─ action.ts         # authedAction(schema, handler)
│  │  ├─ jobs/ (worker.ts · schedules.ts · handlers/)
│  │  └─ env.ts            # variáveis validadas com Zod (falha rápido)
│  ├─ lib/                 # puro e testável: money · dates (fuso, dias úteis, feriados) · text
│  ├─ components/ (ui/ = shadcn · app/ = MoneyText, MonthPicker, CategoryPicker, EmptyState…)
│  └─ proxy.ts             # checagem otimista de sessão + cabeçalhos de segurança (CSP com nonce)
├─ drizzle/                # migrações SQL geradas e revisadas
├─ scripts/                # seed-base · seed-owner · user-reset-password · user-create · anonymize
├─ tests/ (unit · integration · e2e · fixtures/<banco>/<formato>/)
├─ docker/ (Dockerfile · compose.yml · compose.dev.yml · Caddyfile · backup/)
└─ docs/ (especificacao-v1.md · adr/ · runbook.md)
```

As **URLs ficam em português** (o que o usuário vê); o código fica em inglês.

### 7.4 Rotas, leitura e escrita

- **Leitura:** Server Components chamam funções de consulta que recebem o contexto da sessão (`{ userId, memberId, workspaceId }`). Nenhuma consulta aceita `workspaceId` vindo do cliente.
  - As páginas são dinâmicas: os dados são por usuário e não há cache compartilhado.
  - Cada segmento tem `loading.tsx` (esqueletos) e `error.tsx`.
- **Escrita:** Server Actions passam pelo wrapper **`authedAction(schema, handler)`**, que exige sessão válida, senha já trocada, membro ativo do workspace e entrada validada por Zod, e devolve um resultado tipado. Na caixa A classificar a atualização é otimista, com desfazer.
- **Route Handlers** só onde faz sentido: arquivos (upload e exportação), Better Auth, sincronização offline (chamada por `fetch` da fila), push e health check.
- **`proxy.ts`** (o antigo middleware no Next 16) faz só a checagem otimista do cookie e os cabeçalhos de segurança. A verificação real fica no DAL, como a documentação do Next recomenda.

**Principais Server Actions por módulo:**

| Módulo | Ações |
|---|---|
| accounts / cards | create · update · archive · checkBalance (cria ajuste) · setCardNumbers |
| transactions | create · update · bulkUpdate · ignore · deleteManual · markTransfer · unlink · linkInstallment |
| imports | applyMapping · decideRow · commit · cancel · undo (o upload é route handler) |
| classification | classify · classifyGroup · acceptSuggestion · createRuleFromTransaction · applyRuleToExisting |
| review (aba Revisar) | accept · dismiss · registerCardFinancing |
| rules / categories | CRUD · reorder · test (regras) · archive · merge (categorias) |
| recurrences | CRUD · markPaid · skip · setAmount · unlink |
| budgets (v1.1) | set · copyPrevious · suggestFromAverage |
| debts | CRUD · registerPayment · adjust · updatePlan |
| goals (v1.1) | CRUD · contribute |
| closing (v1.1) | close · reopen |
| settings / members | update · invite (v1.1) · changePassword · revokeSessions |
| notifications | markRead · subscribePush (v1.1) |

### 7.5 Autenticação (detalhe técnico)

- **Better Auth** com o adapter Drizzle e as tabelas renomeadas (`users`, `auth_sessions`, `auth_accounts`, `auth_verifications`, `auth_rate_limits`). Não usamos o plugin de organizações: `workspaces` e `members` são do nosso domínio.
- **Cadastro público desligado.** Usuários nascem só pelo seed, por um comando do servidor ou por convite (v1.1).
- **Hash da senha:** argon2id via `@node-rs/argon2`, plugado nas opções de hash e verificação do Better Auth. Parâmetros mínimos da OWASP: 19 MiB de memória, 2 iterações, paralelismo 1.
- **Limite de tentativas:** o limitador do Better Auth, com armazenamento no banco para sobreviver a reinícios (ex.: `/sign-in/email` com 5 por minuto por IP).
- **Bloqueio por conta:** ganchos de antes e depois do login:
  - antes: recusa se `locked_until > agora`, e se a senha inicial expirou;
  - depois: falha incrementa o contador; 5 falhas = bloqueio de 15 min, com escalonamento; sucesso zera.
  - Os campos de bloqueio têm entrada desabilitada (o cliente nunca os altera).
- **Sessão:** cookie `__Secure-` `httpOnly`, `Secure`, `SameSite=Lax`, 30 dias, com renovação deslizante diária. Trocar a senha revoga as outras sessões. Configurações › Segurança lista os dispositivos e oferece "sair de todos".
- **`must_change_password`:** campo adicional do usuário, checado em três camadas:
  1. `proxy.ts` (otimista, para redirecionar rápido);
  2. `(app)/layout.tsx`;
  3. **`requireSession()` do DAL**, usado por toda Server Action e todo Route Handler. Só `/trocar-senha` e `/sair` passam.
- **Senha nova:** mínimo de 12 caracteres, sem regras de composição obrigatórias, checada contra vazamentos (HIBP por k-anonimidade), diferente da inicial.
- **Recuperação:**
  - MVP: `pnpm user:reset-password <email>` no servidor gera uma senha temporária com `must_change_password` e prazo;
  - v1.1: "Esqueci minha senha" do Better Auth (token de 1 h, uso único) com envio por e-mail transacional.
- **Convite (v1.1):** token de 7 dias (só o hash fica no banco) → `/convite/[token]` → a Agatha define a senha → o usuário é criado e ligado ao membro "Agatha" que já existe.
- **Futuro:** passkeys (biometria no celular).

### 7.6 PWA e offline

**Manifest** (`app/manifest.ts`):
- `name` e `short_name` (nome visível: pergunta 11.19), `lang: "pt-BR"`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`, `orientation: "portrait"`, `id`;
- `background_color` e `theme_color` (a barra do sistema troca com o tema via `<meta name="theme-color" media="(prefers-color-scheme: dark)">`);
- ícones 192 e 512 nas versões normal, `maskable` e `monochrome`;
- **atalhos:** Novo lançamento, A classificar, Importar;
- **v1.1:** `share_target` (recebe .ofx, .csv e .pdf compartilhados → /importar; Android) e `file_handlers` (abrir .ofx no desktop).

**iOS:**
- `apple-touch-icon` de 180 px e meta tags de web app;
- **telas de splash** (`apple-touch-startup-image`) geradas no build para os tamanhos de iPhone atuais, nos temas claro e escuro;
- no iOS 26, sites adicionados à Tela de Início abrem como web app por padrão;
- **notificações push no iPhone só funcionam com o app instalado na Tela de Início** (iOS 16.4+). O onboarding e a tela de notificações explicam o passo a passo.

**Service worker** (Serwist):
- precache do app shell e dos assets estáticos, versionado pelo build;
- **navegação:** rede primeiro, com timeout de 3 s e fallback para `/~offline`;
- **estáticos:** cache primeiro;
- **dados financeiros não são cacheados no service worker** (privacidade). Exceção, v1.1: o último resumo do Início fica no IndexedDB para mostrar "dados de 14:32" offline;
- **atualização:** faixa "Nova versão disponível". A troca só acontece quando o usuário aceita, nunca no meio de um formulário.

**Offline (v1.1, Fase 15):**
- **Lançamento offline:**
  - grava na fila local (IndexedDB) com `id` uuidv7 gerado no cliente;
  - contas, categorias e membros ficam em cache local para o formulário funcionar sem rede;
  - o item aparece âmbar, com "pendente de sincronização".
- **Sincronização:** ao voltar a conexão (evento `online`), ao reabrir o app e, onde existe, por Background Sync (Android e Chrome; o iOS não tem, então sincroniza ao abrir).
  - `POST /api/sync` é **idempotente** pelo id da mutação (`sync_mutations`).
- **Conflitos:**
  - categoria ou conta removida enquanto estava offline → o item entra sem categoria ("A classificar") ou volta como erro visível;
  - sessão expirada → a fila espera o novo login.
- **Ao sair:** limpa Cache Storage e IndexedDB do usuário.

### 7.7 Jobs (pg-boss, no container `worker`)

Horários no fuso `America/Sao_Paulo`.

| Job | Quando | O que faz |
|---|---|---|
| `recurrences.generate` | diário 03:00 | gera ocorrências dos próximos 3 meses (dias úteis e feriados); identifica as atrasadas (status derivado) para os avisos |
| `invoices.rollover` | diário 03:10 | abre a fatura do próximo ciclo; fecha faturas no dia de fechamento; materializa parcelas manuais de cartão sem importação |
| `notify.due` | diário 09:00 | contas e faturas que vencem em N dias, hoje ou já venceram |
| `notify.inbox` | após cada importação + diário 20:00 | "X itens para classificar" (no máximo 1 por dia) |
| `budgets.check` (v1.1) | após importação/lançamento (agrupado em 1 min) + diário | alertas de 80% e 100% (uma vez por categoria, mês e limite) |
| `ai.suggest` (v1.1) | após importação, se a IA estiver ligada | sugestões em lote, respeitando o teto |
| `imports.cleanup` | de hora em hora | apaga arquivos não confirmados com mais de 24 h; cancela pré-visualizações abandonadas |
| `month.open` | dia 1, 00:05 | lembrete de fechamento; (v1.1) copia o orçamento |
| `sessions.cleanup` | diário | remove sessões e tokens expirados |
| `deliveries.send` | contínuo (fila) | envia push e e-mail com retentativa exponencial; remove inscrições 404/410 |

O **backup não depende do worker:** roda num container próprio, para continuar mesmo se o app cair.

### 7.8 Observabilidade e testes

- **Logs** estruturados (pino) **sem** valores, descrições ou dados pessoais; ids e contadores bastam. Há rotação de logs.
- **Saúde:** `/api/health` checa o banco e o worker. Um monitor externo (Uptime Kuma no próprio VPS, ou um serviço gratuito) avisa se o app cair. O backup "pinga" um healthcheck a cada execução.
- **Testes:**
  - unitários: `lib/`, parsers, simulador de dívidas, motor de regras;
  - integração: DAL e consultas com Postgres real (Testcontainers), **incluindo testes de autorização entre workspaces**;
  - e2e com Playwright em viewport de celular para os fluxos 3.1 a 3.5;
  - acessibilidade com axe.
- **CI** no GitHub Actions: lint, typecheck, testes, build da imagem, varredura de segredos (gitleaks) e de vulnerabilidades na imagem (Trivy).

---

## 8. Segurança e privacidade

### 8.1 O que protegemos e de quem

| Ameaça | Mitigações |
|---|---|
| Força bruta e senhas vazadas de outros sites | argon2id; limite por IP; bloqueio por conta com escalonamento; mensagem genérica; senha nova forte e checada contra vazamentos |
| Senha inicial fraca exposta antes do 1º login | Fazer o 1º login logo após o deploy; senha inicial **expira em 72 h**; `SEED_OWNER_PASSWORD` removida do `.env` depois do seed; troca obrigatória |
| Roubo de sessão | Cookie `httpOnly`, `Secure` e `SameSite`; HTTPS com HSTS; CSP estrita com nonce; revogação ao trocar a senha; lista de dispositivos e "sair de todos" |
| Acesso a dados de outro workspace (IDOR) | `workspace_id` sempre da sessão; FKs compostas; testes automatizados de autorização |
| Server Actions chamadas direto | Todas passam pelo `authedAction` (sessão, senha trocada, membro, Zod); checagem de origem nativa do Next |
| Arquivo malicioso no upload | Limite de 10 MB; tipo checado pelo conteúdo; parsing em memória, sem executar nada; pdf.js sem scripts; tempo máximo de processamento |
| Fórmula injetada na planilha exportada | Células de texto que começam com `=`, `+`, `-` ou `@` são gravadas como texto literal |
| XSS | React escapa por padrão; nada de HTML cru; CSP com nonce |
| Celular perdido | Sessões com expiração; "sair de todos os dispositivos"; no futuro, bloqueio por passkey |
| VPS comprometido ou backup vazado | Backup criptografado (age) com a chave privada fora do VPS; segredos fora do git; Postgres sem porta pública; servidor endurecido (8.5) |
| Terceiros (IA, Open Finance, e-mail) | Opt-in; minimização de dados; registro de cada uso |

### 8.2 Dados bancários

- **Não guardamos:** senhas de banco, números completos de conta ou cartão, CPF.
- **Guardamos:**
  - os 4 últimos dígitos do cartão;
  - um **hash com salt** do número da conta do OFX, só para reconhecê-la;
  - as descrições das transações, que podem citar terceiros (PIX). A normalização remove fragmentos de CPF.
- **Em trânsito:** TLS 1.2+ (preferencialmente 1.3) via Caddy.
- **Em repouso:** o volume do Postgres fica no disco do VPS. Ativar a criptografia de disco do provedor (ou LUKS) se estiver disponível. Os backups são sempre criptografados.
- **Criptografia por coluna:** não na v1. Com dois usuários e a chave guardada no mesmo servidor, o ganho é pequeno frente à complexidade. A prioridade é o backup criptografado e o servidor endurecido. Reavaliar se o app for aberto a mais pessoas.

### 8.3 Arquivos importados: apagar depois de processar? Sim.

1. O upload vai para um diretório privado do container, **criptografado (AES-256-GCM)** com uma chave do `.env`, só enquanto a pré-visualização estiver aberta.
2. **Ao confirmar ou cancelar**, o arquivo é apagado na hora. Ficam só o SHA-256 (para detectar reenvio) e as linhas extraídas (`import_rows.raw`), que permitem reprocessar se um parser for corrigido.
3. Pré-visualização abandonada: o arquivo é apagado em até 24 h (job `imports.cleanup`).
4. A senha de PDF só existe em memória durante a leitura.
5. Opcional, desligado por padrão: manter o original criptografado por 30 dias, para auditoria.

### 8.4 Backups do Postgres no VPS

- **Diário às 03:30:** `pg_dump -Fc` → compressão → **criptografia com age** (chave pública no servidor; a chave privada fica só com vocês, no gerenciador de senhas, nunca no VPS) → envio para **armazenamento externo** S3-compatível (Backblaze B2, Cloudflare R2 ou outro; pergunta 11.8) via rclone. Também fica uma cópia local.
- **Retenção:** 7 diários, 4 semanais e 12 mensais. O banco terá poucos MB, então o custo é praticamente zero.
- **Antes de cada migração:** backup extra automático.
- **Teste de restauração mensal, automatizado:** restaura o último backup num container temporário, roda consultas de sanidade (contagem de transações, soma de saldos) e avisa se algo falhar.
- **Monitoramento:** o job "pinga" um healthcheck. Sem ping em 26 h, chega um alerta.
- **Metas:** RPO de 24 h (dá para ir a 12 h) e RTO de menos de 1 h, seguindo o runbook.
- **Cópia pessoal adicional:** Configurações › Dados › Exportar tudo (JSON).

### 8.5 Servidor (VPS)

- SSH só com chave, sem login de root, com fail2ban.
- Firewall (ufw) liberando só 22, 80 e 443. O Postgres fica **só na rede interna** do Docker.
- Atualizações automáticas de segurança do sistema (unattended-upgrades).
- Containers sem root, com sistema de arquivos somente leitura onde der e limites de memória.
- Imagens com versões fixadas e atualização mensal assistida (Renovate ou Dependabot).
- Segredos em `.env` com permissão 600, fora do repositório; gitleaks no CI.

### 8.6 Privacidade e LGPD

- O uso é **estritamente pessoal e doméstico** do casal. A LGPD não se aplica ao tratamento feito por pessoa natural para fins exclusivamente particulares e não econômicos (art. 4º, I).
- Mesmo assim seguimos as boas práticas:
  - minimização;
  - transparência entre vocês dois (a Agatha sabe e concorda que os dados dos cartões dela estão no sistema);
  - logs sem dados financeiros;
  - auditoria de quem mudou o quê;
  - "apagar tudo" disponível.
- **IA:** opt-in, dados mínimos (6.11) e registro de cada chamada. Pelos termos comerciais da Anthropic, dados enviados pela API não são usados para treinar modelos por padrão. Confirmar a política de retenção vigente ao ativar.

---

## 9. Deploy

### 9.1 Docker Compose (produção)

| Serviço | Imagem | Papel | Rede |
|---|---|---|---|
| `caddy` | `caddy:2` | portas 80/443, HTTPS automático (Let's Encrypt), HTTP/3, compressão, cabeçalhos | `edge` |
| `app` | imagem do projeto (Next.js *standalone*, Node 24 LTS, usuário não-root) | aplicação; healthcheck em `/api/health` | `edge` + `internal` |
| `worker` | mesma imagem, comando do worker | jobs (pg-boss) | `internal` (+ saída para push, IA e e-mail) |
| `migrate` | mesma imagem, execução única | aplica migrações antes de `app` e `worker` subirem (`depends_on` com `service_completed_successfully`) | `internal` |
| `db` | `postgres:18` | banco; **sem portas publicadas**; healthcheck com `pg_isready` | `internal` |
| `backup` | imagem pequena com `pg_dump` 18 + age + rclone + cron | backups e teste de restauração | `internal` (+ saída) |

- **Volumes:** `pgdata`, `backups`, `caddy_data`, `caddy_config`, `import_tmp`.
- **Atenção à imagem do Postgres 18:** ela mudou o caminho de dados (o `PGDATA` passou a ficar sob `/var/lib/postgresql/18/…`). O volume deve ser montado em `/var/lib/postgresql`. Conferir a documentação da imagem na Fase 2.
- **VPS sugerido:** 2 vCPU, 2–4 GB de RAM, 40 GB de SSD, Ubuntu 24.04 LTS. O build roda no CI, não no VPS (o build do Next consome muita memória).

### 9.2 Variáveis de ambiente

São validadas com Zod na inicialização: o app não sobe com variável faltando ou inválida. O `.env.example` vai versionado, **sem valores**; o `.env` real fica só no servidor (chmod 600).

| Variável | Serviço | Observação |
|---|---|---|
| `APP_URL` | app, worker | ex.: `https://financas.seudominio.com.br` |
| `DOMAIN` | caddy | |
| `DATABASE_URL` | app, worker, migrate | |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | db, backup | senha forte e aleatória |
| `BETTER_AUTH_SECRET` | app | ≥ 32 bytes aleatórios; trocar desloga todo mundo |
| `BETTER_AUTH_URL` | app | = `APP_URL` |
| `SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` / `SEED_OWNER_NAME` | só no comando de seed | **remover a senha do arquivo depois do primeiro uso** |
| `SEED_PARTNER_NAME` | seed | "Agatha" |
| `ACCOUNT_HASH_SALT` | app | salt do hash do número da conta |
| `IMPORT_FILE_KEY` | app | 32 bytes (base64) para os arquivos temporários |
| `TZ` | todos | `America/Sao_Paulo` |
| `LOG_LEVEL` | app, worker | |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | app, worker | v1.1 (push); a chave pública também vai no build |
| `ANTHROPIC_API_KEY` / `AI_MODEL` / `AI_MONTHLY_CAP_USD` | app, worker | v1.1, opcional |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` / `MAIL_FROM` | worker | v1.1 (ou a chave do provedor) |
| `BACKUP_AGE_RECIPIENT` / `RCLONE_REMOTE` / `BACKUP_HEALTHCHECK_URL` | backup | |

### 9.3 HTTPS

1. Um (sub)domínio aponta para o VPS (registros A/AAAA). Pergunta 11.7.
2. O Caddy emite e renova o certificado automaticamente e redireciona 80 → 443.
3. HSTS de 1 ano (preload opcional).
4. Service worker, push e instalação do PWA **exigem HTTPS**, por isso o deploy entra cedo no roadmap (Fase 2).

### 9.4 Migrações

1. **Em desenvolvimento**, `drizzle-kit generate` gera SQL versionado em `/drizzle`, revisado como qualquer código.
2. **No deploy:** backup automático → o serviço `migrate` aplica as migrações pendentes (migrator do Drizzle) → `app` e `worker` sobem.
3. **Nunca** `drizzle-kit push` em produção.
4. As migrações são "expandir e depois contrair" (adicionar antes de remover), para permitir voltar a imagem anterior sem quebrar o banco.

### 9.5 Seed

- **`seed:base`** — idempotente, roda em todo deploy: só dados de referência globais, ou seja, instituições e presets de layouts.
- **`seed:owner`** — roda uma vez: `docker compose run --rm app pnpm seed:owner`.
  - Lê `SEED_OWNER_*`.
  - Cria o usuário (hash argon2id, `must_change_password = true`, senha inicial válida por 72 h), o workspace "Igor & Agatha", o membro Igor (owner, ligado ao login) e o membro Agatha (sem login).
  - Cria as **categorias padrão** (5.6) e o `debt_plan` do workspace. Esses dados nascem com o workspace; qualquer workspace novo recebe o mesmo kit inicial.
  - Se o e-mail já existe, **não faz nada** (não reseta senha nem duplica dados).
- **Comandos de manutenção:**
  - `user:reset-password <email>` — senha temporária com troca obrigatória;
  - `user:create --member Agatha` — cria o login de um membro que já existe;
  - `import:reprocess <id>` — reprocessa as linhas guardadas de uma importação.

### 9.6 Entrega contínua e ambientes

- **Repositório privado no GitHub → GitHub Actions:** lint, typecheck, testes (unitários + integração com Postgres), build da imagem multi-stage, Trivy, gitleaks → push para o GHCR (registro de imagens do GitHub).
- **Deploy por SSH:** `docker compose pull && docker compose up -d`. O `migrate` roda antes, e depois vem um teste rápido em `/api/health`.
- **Rollback:** voltar a tag da imagem anterior.
- **Ambientes:**
  - **local:** `compose.dev.yml` só com Postgres, mais `pnpm dev` (funciona no Windows com Docker Desktop e Node via fnm);
  - **produção** no VPS;
  - **staging** opcional: outro compose, outro subdomínio, no mesmo VPS.
- **Runbook** (`docs/runbook.md`): restaurar backup, resetar senha, girar segredos, renovar chaves VAPID, atualizar o Postgres de versão maior (dump e restore).

---

## 10. Roadmap de implementação

### 10.1 Definição de pronto (vale para toda fase)

- CI verde: lint, typecheck e testes.
- Migrações revisadas.
- Textos 100% em português.
- Funciona em 375 px e em 1280 px, nos temas claro e escuro.
- Estados vazio, carregando e erro implementados.
- Sem erros no console.
- Teste e2e do fluxo principal da fase.
- A partir da Fase 2, a fase termina **publicada em produção**.

**Tamanho relativo:** P (pequeno), M (médio), G (grande).

### 10.2 MVP

**Fase 0 — Fundação** · M
- **Entregas:**
  - repositório; Next 16 + TypeScript estrito; Tailwind v4 + shadcn;
  - tokens de tema claro e escuro e paleta categórica com contraste AA;
  - layout com navegação inferior e lateral (ainda vazias);
  - Drizzle + Postgres 18 local; variáveis de ambiente validadas;
  - lint e formatação; Vitest e Playwright; CI;
  - `lib/money` e `lib/dates`;
  - **script de anonimização** de extratos e faturas, entregue logo aqui para vocês já mandarem os exemplos (11.2) bem antes da Fase 4.
- **Pronto quando:**
  - `pnpm dev` sobe e o CI está verde;
  - testes de dinheiro passam: formatar e ler "R$ 1.234,56", e dividir em parcelas sem perder centavo;
  - testes de datas passam: fuso, 5º dia útil com os feriados nacionais de 2026–2027, último dia útil.

**Fase 1 — Autenticação e workspace** · M · F01–F04
- **Entregas:**
  - Better Auth e as tabelas `users`, `auth_*`, `workspaces`, `members`, `audit_logs`;
  - `seed:base` e `seed:owner`;
  - telas T01 e T02; limite de tentativas e bloqueio; sair; sessões ativas;
  - `authedAction` e `requireSession`;
  - comandos `user:reset-password` e `user:create`.
- **Pronto quando:**
  - e2e: o 1º login força a troca, e nenhuma outra tela ou action responde (403 testado chamando a action diretamente);
  - 5 erros → bloqueio de 15 min, com mensagem;
  - a senha inicial expira em 72 h;
  - rodar o seed 2× não muda nada;
  - gitleaks sem achados e nenhuma credencial no repositório.

**Fase 2 — Produção cedo** · M · F28 (base), F30
- **Entregas:**
  - Dockerfile; compose de produção; Caddy com HTTPS; serviço `migrate`;
  - **container `worker` com pg-boss** e o primeiro job (`sessions.cleanup`). Os outros jobs entram nas fases das funcionalidades deles;
  - backup criptografado com envio externo e teste de restauração automatizado; healthchecks;
  - manifest, ícones e splash; service worker (Serwist) com página offline; páginas 404 e 500; "Sobre" (versão).
- **Pronto quando:**
  - o app roda no domínio com HTTPS e o login funciona em produção;
  - instala no Android (aviso de instalação) e no iPhone (Tela de Início, abre em tela cheia com splash);
  - o backup do dia é restaurado com sucesso num container temporário;
  - o alerta dispara quando o backup não roda (testado).

**Fase 3 — Contas, categorias, lançamento manual e transações** · G · F05–F10
- **Entregas:**
  - onboarding (T05), passos 1 e 2 (vocês; contas e cartões);
  - membros (T58): nomes, cores e "como aparece no extrato";
  - contas e cartões (T51), com finais, quem usa e conferência de saldo;
  - **faturas básicas:** ciclos calculados pelo fechamento e vencimento, para o lançamento no cartão cair na fatura certa (a importação de faturas vem na Fase 6);
  - categorias com seed (T55);
  - novo lançamento (T22): gasto, receita, transferência. O parcelado chega na Fase 7;
  - lista, filtros, busca, detalhe e edição em lote (T20/T21);
  - cálculo de saldos; tema manual em Configurações (T59).
- **Pronto quando:**
  - as contas reais dos 4 bancos estão cadastradas;
  - um gasto é lançado em ≤ 5 toques no celular (≤ 10 s, cronometrado);
  - saldo = saldo inicial + lançamentos (teste);
  - a edição em lote funciona com 20 itens;
  - a conferência de saldo cria o ajuste e zera a diferença.

**Fase 4 — Importação OFX** · G · F11, F14, F15
- **Entregas:**
  - upload (route handler); detecção; parser OFX; normalização;
  - deduplicação em 3 camadas;
  - pré-visualização (T53); gravação atômica; histórico e desfazer (T54);
  - saldo do OFX → `balance_snapshots`;
  - arquivo apagado ao confirmar, e o job `imports.cleanup` para as pré-visualizações abandonadas.
- **Pronto quando:**
  - testes "golden" passam com OFX reais anonimizados de cada banco que oferece OFX;
  - reimportar o mesmo arquivo dá 0 novas;
  - períodos sobrepostos trazem só as novas;
  - duas transações idênticas no mesmo dia são preservadas;
  - desfazer remove tudo;
  - o arquivo não existe mais no disco depois de confirmar.
- → **A partir daqui vocês já importam os extratos das contas.**

**Fase 5 — Classificação e "A classificar"** · G · F19, F20
- **Entregas:**
  - estabelecimentos (normalização e aprendizado);
  - motor de regras e editor (T56);
  - caixa A classificar (T30): cartão, lista agrupada, lote, deslizar, atalhos, desfazer;
  - "criar regra a partir disto" e "aplicar às existentes";
  - aba Revisar (estrutura).
- **Pronto quando:**
  - depois de classificar "UBER" 2×, a próxima importação aplica sozinha;
  - a regra criada pela caixa vale na importação seguinte;
  - 30 itens são classificados no celular em < 3 min;
  - todo gesto tem botão equivalente (axe e teclado);
  - desfazer funciona.

**Fase 6 — CSV, faturas e transferências** · G · F06 (faturas), F12, F16, F18
- **Entregas:**
  - CSV genérico com mapeamento salvo, e presets a partir dos arquivos reais (ex.: fatura do C6);
  - importação de faturas (T52): aberta, fechada, paga; total do app × total do banco; "informar valor"; job `invoices.rollover`;
  - detecção de transferências e de pagamento de fatura, inclusive com perna única, e a ligação de cada pagamento à fatura que quita (`paid_invoice_id`);
  - conciliação de lançamento manual com importado;
  - aba Revisar funcionando (`review_items`: aceitar e descartar);
  - mês de referência do cartão em Configurações (T59).
- **Pronto quando:**
  - teste automatizado: extrato da conta + fatura do mesmo mês → gasto total = compras + gastos da conta, sem o pagamento;
  - PIX entre contas de vocês vira transferência;
  - o "Pagamento recebido" listado na fatura seguinte quita a fatura certa;
  - lançamento manual pendente + importação = 1 transação conciliada;
  - CSV de banco desconhecido é importado com mapeamento manual e o mapeamento é reaproveitado na 2ª vez.

**Fase 7 — Parcelas e faturas em PDF** · G · F13, F17
- **Entregas:**
  - parsers de PDF para as faturas e os extratos que só existem em PDF (conforme 11.1);
  - senha de PDF; conferência do total;
  - compras parceladas e parcelas (T23), e o parcelado no novo lançamento (T22);
  - projeção do comprometido futuro; parcela faltante;
  - parcelamento de fatura, rotativo e encargos (6.8.1).
- **Pronto quando:**
  - em cada PDF real, a soma dos itens = total impresso (testes "golden");
  - as parcelas 3/10 e 4/10 de faturas consecutivas ficam ligadas à mesma compra, **inclusive quando o banco repete a data da compra** (nenhuma descartada como duplicata);
  - um parcelamento de fatura não conta as compras duas vezes (teste: soma dos gastos ao longo dos meses = compras + juros);
  - o comprometido futuro bate com a soma manual;
  - PDF protegido funciona sem a senha ser gravada.
- → **A partir daqui os cartões entram.**

**Fase 8 — Recorrências, custo de vida e avisos no app** · G · F21, F22, F29
- **Entregas:**
  - recorrências (T42): dia fixo, N-ésimo dia útil, último dia útil, nº de ocorrências, tolerâncias;
  - job de ocorrências e conciliação na importação;
  - marcar como paga, pular, ajustar;
  - Custo de vida (T41) com Confirmado/Preencher; Planejamento (T40);
  - passo 3 do onboarding (renda e contas fixas);
  - feriados locais em Configurações (T59);
  - sininho (T11) com os jobs `recurrences.generate`, `notify.due` e `notify.inbox`; próximas contas.
- **Pronto quando:**
  - o salário "5º dia útil" gera as datas certas em 2026–2027 (teste com feriados);
  - o PIX do aluguel importado concilia o previsto;
  - a conta de luz variável fica "Preencher" até o valor chegar;
  - **invariante:** Renda − soma das linhas do Custo de vida = sobra prevista após aportes do Início (teste de propriedade com meses gerados);
  - o custo de vida de um mês real confere com a planilha de vocês do mesmo mês, e as diferenças são explicadas.

**Fase 9 — Dívidas e plano de quitação** · M · F23, F24
- **Entregas:**
  - dívidas (T44): cadastro, eventos, ligação com recorrência e transações; passo 4 do onboarding (dívidas atuais);
  - plano (T45): bola de neve, avalanche e personalizado; valor extra; comparativo; cronograma; gráfico.
- **Pronto quando:**
  - o simulador passa em casos de referência calculados à parte e em testes de propriedade: saldo nunca negativo; total pago ≥ principal; sem juros, a ordem não muda o total pago; aumentar o extra nunca atrasa a quitação;
  - uma parcela de acordo importada reduz o "quanto falta" e soma uma parcela paga.

**Fase 10 — Início e relatórios** · M · F25, F26
- **Entregas:** Início (T10) com todos os widgets e filtros, inclusive período personalizado; Relatórios básicos (T12); comparativo com o mês anterior.
- **Pronto quando:**
  - os totais do Início batem com consultas SQL de referência (testes);
  - com 12 meses de dados sintéticos (~5 mil transações), o Início carrega em < 1 s no servidor e com LCP < 2,5 s num celular médio em 4G;
  - leitura clara nos dois temas, sem depender só de cor.

**Fase 11 — Exportação** · M · F27
- **Entregas:**
  - .xlsx (Custo de vida, Dívidas, Transações) conforme 3.6, com a aba Dívidas sempre junto do Custo de vida e o total histórico de dívidas nos meses passados;
  - CSV em .zip; compartilhar pelo celular (T57);
  - Configurações › Dados (T59): exportar tudo (JSON) e apagar workspace.
- **Pronto quando:**
  - o arquivo abre sem erro no Excel, no LibreOffice e no Google Sheets;
  - editar um valor atualiza "Gastos lançados" e "Sobra";
  - trocar um Status para "Preencher" atualiza a contagem;
  - um teste automatizado relê o arquivo e confere fórmulas, formatos e valores;
  - descrição que começa com "=" sai como texto.
- → **MVP concluído: vocês podem aposentar a planilha.**

### 10.3 v1.1

| Fase | Escopo | Pronto quando |
|---|---|---|
| **12 — Orçamento** · M | F31: T43, sugestão pela média de 3 meses, barras, alertas no app de 80% e 100% | Cada alerta dispara uma única vez por limite e mês; o valor "na fatura aberta" está correto no modo mês da fatura |
| **13 — Metas** · M | F32: T46, reserva com alvo sugerido, aportes (manuais e via transferência para a conta reserva), previsão | A previsão de conclusão está correta nos testes; transferência para a caixinha atualiza a meta |
| **14 — Push** · M | F33: VAPID, inscrição, preferências (T59a), entrega com retentativa, instruções para iPhone | O push chega no Android e no iPhone (instalado) para vencimento, fatura, orçamento e A classificar; sem duplicatas; respeita o horário silencioso |
| **15 — Offline** · M | F34: fila no IndexedDB, sincronização idempotente, cache das listas | Em modo avião: lançar 3 gastos → voltar a conexão → 3 transações no servidor, nenhuma duplicada mesmo com reenvio forçado |
| **16 — Fechamento do mês** · M | F36: T47 | Fechar outubro grava a fotografia; editar uma transação de outubro depois marca "alterado depois de fechado" |
| **17 — IA** · M | F35: sugestões de categoria; extração de PDF como plano B; teto mensal | As sugestões mostram motivo e confiança e nunca são aplicadas sozinhas; o teto bloqueia novas chamadas; um teste inspeciona o que é enviado e confirma que não há nomes nem números de conta |
| **18 — Convite, e-mail e atalhos** · M | F37–F40: convite da Agatha (T04), esqueci minha senha por e-mail (T03), share target no Android, importar a planilha atual, relatórios avançados | A Agatha entra com login próprio, ligado ao membro que já existe, e vê os mesmos dados; o reset por e-mail funciona de ponta a ponta; compartilhar um OFX do app do banco abre a importação |

### 10.4 Futuro

- **Teste de 1 dia com Open Finance (Meu Pluggy):**
  - conectar uma conta e um cartão;
  - medir a qualidade dos dados (parcelas, faturas, atraso);
  - ler os termos do acesso de desenvolvedor.
  
  Se aprovado, vira uma fonte do mesmo motor de importação (6.1).
- WhatsApp (API oficial), divisão de transação, anexos, passkeys, projeção de fluxo de caixa.

**Paralelismo possível** depois da Fase 5: a Fase 9 (dívidas) e a Fase 11 (exportação, só a parte da aba Dívidas e da estrutura) podem andar em paralelo às Fases 6 a 8, porque mexem em arquivos diferentes.

---

## 11. Dúvidas e decisões em aberto

Cada item traz **por que importa** e a **proposta padrão**, que eu sigo se vocês não disserem nada. As do primeiro bloco eu preciso antes de começar as fases indicadas.

### 11.A Antes de começar (bloqueiam fases)

**11.1 Que formatos cada app oferece de verdade?** *(bloqueia as Fases 4, 6 e 7)*
Abram "exportar extrato" e a tela da fatura de cada app e me digam, ou mandem um print, quais formatos aparecem: Nubank, Inter, C6 e PicPay.
- **O que eu encontrei:**

  | Banco | Extrato da conta | Fatura |
  |---|---|---|
  | Nubank | OFX e CSV | só PDF |
  | Inter | OFX e CSV | só PDF |
  | C6 | formato a confirmar | CSV, XLS ou PDF |
  | PicPay | provavelmente só PDF | provavelmente só PDF |

- **Proposta:** OFX para os extratos onde houver; CSV para a fatura do C6; **PDF para as faturas de Nubank, Inter e PicPay já no MVP** (Fase 7).

**11.2 Arquivos de exemplo.** *(bloqueia as Fases 4, 6 e 7)*
Preciso de 1 extrato e 1 fatura de cada banco, cobrindo 2 a 3 meses, com pelo menos uma compra parcelada e um pagamento de fatura.
- **Proposta:** na Fase 0 eu escrevo um script de anonimização que vocês rodam na máquina de vocês. Ele troca nomes, CPF e números e mantém a estrutura. Os arquivos viram fixtures de teste, e nada real vai para o repositório.

**11.3 Quais contas e cartões existem de fato?** *(Fases 3 e 7)*
- Para cada um: banco, tipo e titular.
- O Igor usa cartão adicional ou virtual dos cartões da Agatha?
- **Algum cartão está hoje no rotativo, no pagamento mínimo ou com parcelamento de fatura?** Isso muda como as faturas são lidas (6.8.1).
- **Proposta:** cadastro no onboarding; os finais de cada cartão definem quem gastou; parcelamentos de fatura viram dívida, conforme a 6.8.1.

**11.4 Em que mês conta o gasto do cartão?** *(Fase 3 em diante; muda sobra e orçamento)*
- **Proposta:** no mês do **vencimento da fatura** (regime de caixa), porque o salário de um mês paga a fatura que vence nele.
- **Alternativa:** mês da compra (mais intuitivo para o orçamento, mas a sobra deixa de bater com o banco).
- Fica configurável de qualquer forma.

**11.5 A planilha atual.** *(Fase 11)*
Mandem o arquivo, ou um print das duas abas, para eu reproduzir posições, estilos, nomes das abas e os itens exatos.
- **Proposta:** layout da 3.6.

**11.6 Valores do "Custo de vida".** *(Fase 8)*
- Hoje, na planilha, a coluna Valor/mês traz o valor **previsto** ou o gasto **real**?
- Mercado, Uber e Delivery devem entrar como uma linha por categoria, com o total realizado no mês?
- **Proposta:** o app mostra o real quando já aconteceu e o previsto quando ainda não, sinalizado na Observação ("previsto", "pago em 05/11"). Variáveis entram como uma linha por categoria; no mês em aberto, o valor é parcial. As categorias pequenas são agrupadas em "Outros".

**11.7 Domínio e VPS.** *(Fase 2)*
Qual (sub)domínio? Qual o provedor e a configuração do VPS (CPU, RAM, sistema)? O Docker já está instalado?
- **Proposta:** um subdomínio dedicado (ex.: `financas.<seu-domínio>`); Ubuntu 24.04 LTS; Docker com Compose.

**11.8 Onde guardar o backup fora do VPS?** *(Fase 2)*
- **Proposta:** Backblaze B2 ou Cloudflare R2. O custo é praticamente zero para poucos MB, mas **exige criar uma conta**, e eu não contrato nada sem vocês.

### 11.B Podem esperar (têm padrão razoável)

**11.9 A Agatha usa o app desde o início? E quem vai exportar os arquivos dela?**
- Os extratos e as faturas dela chegam no app e no e-mail da Agatha.
- Se ela mesma for importar todo mês, o login dela e o "compartilhar direto do app do banco" (F38) passam a ser MVP.
- **Proposta:** o comando `user:create --member Agatha` já está na Fase 1 (ela recebe uma senha temporária com troca obrigatória); se ela for importar, o F38 sobe para a Fase 7. O convite por link fica na v1.1.

**11.10 Titular × casa/pessoal.** ✅ **Decidido (11/11/2026):** as contas e o dinheiro são do casal.
- Conta pode ser **Conjunta** (titular vazio); o titular só registra em nome de quem a conta está no banco.
- "Quem gastou" é **opcional e escondido por padrão** (tudo é "Casal"). Liga em Configurações › "Registrar quem gastou".
- "Casa/pessoal" continua disponível como marcação opcional. A visão padrão é sempre "Casal", com tudo junto.

**11.11 Renda.**
- O salário cai em dia fixo ou no N-ésimo dia útil? Em qual conta?
- Se for no 5º dia útil: a empresa conta o sábado (como permite a regra da CLT)? Em que cidade vocês moram (feriados municipais)?
- As bonificações entram em "Renda mensal" no mês em que caem?
- **Proposta:** o sábado conta, que é o padrão do modelo "Salário"; feriados nacionais mais os municipais que vocês informarem. A renda é tudo que entrou no mês, com a bonificação destacada no resumo.

**11.12 Aprendizado automático.**
Aplicar sozinho quando o estabelecimento já foi classificado ≥ 2× sempre na mesma categoria, ou pedir confirmação sempre?
- **Proposta:** aplicar sozinho, com selo "automático" e desfazer.

**11.13 Histórico inicial.**
Quantos meses importar no começo?
- **Proposta:** 3 meses, para treinar o aprendizado e, depois, sugerir o orçamento.

**11.14 IA (v1.1).**
Querem a sugestão por IA? Com qual modelo, e qual teto?
- **Opções:** `claude-opus-5-5` (padrão; ≈ US$ 0,30–0,60/mês no volume de vocês) ou `claude-haiku-5-5` (≈ US$ 0,01/mês, menos preciso em casos ambíguos).
- **Proposta:** desligada até vocês ligarem; teto de US$ 2/mês.

**11.15 Juros das dívidas.**
Vocês sabem a taxa de cada uma? Antecipar parcelas dos acordos dá desconto?
- **Proposta:** a taxa é um campo opcional, e há o campo "proposta de quitação". Dívidas sem taxa ficam no fim da avalanche, com aviso.

**11.16 Valor extra e divisão da sobra.**
Quanto por mês vai para as dívidas, além das parcelas? Como dividir a sobra entre dívidas e reserva (ex.: 70/30)?
- **Proposta:** vocês definem no plano; o app só calcula e mostra o efeito.

**11.17 PIX para conta de vocês que não está cadastrada.**
- **Proposta:** cadastrar todas as contas da casa. Enquanto alguma não estiver cadastrada, o PIX para ela conta como gasto em "Outros › Repasses".

**11.18 Open Finance.**
Topam um teste de 1 dia com o Meu Pluggy depois do MVP?
- O app do consumidor é gratuito. O acesso de desenvolvedor tem 15 dias de teste, e as condições depois disso ainda precisam ser confirmadas.
- Pode acabar com a exportação manual e trazer os gastos do cartão todo dia, mas envolve um terceiro.
- **Proposta:** sim, depois do MVP.

**11.19 Nome e cara do app.**
Nome no ícone: "couple-finance" ou algo em português? Alguma cor preferida?
- **Proposta:** manter "couple-finance" e uma paleta neutra com acento, definida na Fase 0.

**11.20 E-mail transacional (v1.1).**
Vocês têm algum provedor (Resend, Brevo, Amazon SES) ou SMTP?
- **Proposta:** um provedor com plano gratuito. Exige criar conta.

**11.21 ORM.**
Drizzle está ok, ou preferem Prisma para padronizar com outros projetos?
- **Proposta:** Drizzle (7.2).

**11.22 Horários dos avisos.**
- **Proposta:** vencimentos às 9h; "A classificar" às 20h; antecedência de 3 dias para contas e 5 para faturas; horário silencioso das 22h às 8h. Tudo configurável.

**11.23 Privacidade entre vocês.**
Tudo visível para os dois, ou algum gasto "privado" (ex.: presentes)?
- **Proposta:** tudo visível na v1.

---

## Apêndice A — Matriz de cobertura

Cada requisito das seções 3 e 4 do pedido, com onde ele vive no modelo de dados, em que telas aparece e em que fase é entregue.

| Requisito do pedido | Dados | Telas | Fase |
|---|---|---|---|
| **3** Conta única criada por seed, e-mail e senha via env | `users`, `auth_accounts`, `workspaces`, `members` | (comando) | 1 |
| **3** Troca obrigatória no 1º login, nada mais acessível | `users.must_change_password` | T01, T02 | 1 |
| **3** Hash forte; cookie httpOnly/secure | `auth_accounts.password` (argon2id), `auth_sessions` | T01 | 1 |
| **3** Limite de tentativas e bloqueio temporário | `auth_rate_limits`, `users.failed_login_count`/`locked_until`, `audit_logs` | T01 | 1 |
| **3** Esqueci minha senha (previsto) | `auth_verifications` | T03 | MVP: comando (1); e-mail: 18 |
| **3** Workspace com vários membros; Agatha depois | `workspaces`, `members`, `invitations` | T05, T58, T04 | 1 (modelo), 18 (convite) |
| **4.1** Tipos de conta | `accounts.type` | T51 | 3 |
| **4.1** Banco, titular, saldo inicial | `accounts.institution_id` / `holder_member_id` / `initial_balance_*` | T51 | 3 |
| **4.1** Cartão: limite, fechamento, vencimento, faturas por mês | `cards`, `invoices`, `card_numbers` | T51, T52 | 3, 6 |
| **4.2** OFX (prioridade) | `imports`, `import_rows` | T53 | 4 |
| **4.2** CSV com mapeamento salvo por banco | `csv_layouts` | T53 | 6 |
| **4.2** PDF de fatura (e de extrato, se for o único formato) | `imports.file_type = pdf` | T53 | 7 (antecipado) |
| **4.2** Presets Nubank/Inter/C6/PicPay + mapeamento manual | `csv_layouts` (presets), parsers PDF | T53 | 6, 7 |
| **4.2** Fluxo conta → arquivo → prévia → confirmar | `imports.status`, `import_rows` | T53 | 4 |
| **4.2** Deduplicação (FITID ou hash) e contagem de ignoradas | `transactions.dedupe_key` (único), `import_rows.status`, `imports.counts` | T53, T54 | 4 |
| **4.2** Parcelas ligadas à mesma compra | `installment_purchases`, `installments`, `transactions.installment_id` | T53, T21, T23, T52 | 7 |
| **4.2** Transferências e pagamento de fatura não contam como gasto | `transactions.kind`/`transfer_peer_id`, `invoices.paid_cents` | T53, T30 (Revisar), T21 | 6 |
| **4.3** Regras do usuário | `rules` | T56, T30 | 5 |
| **4.3** Aprendizado por estabelecimento | `merchants`, `transactions.category_source` | T30 | 5 |
| **4.3** IA só como sugestão | `transactions.suggestions`, `ai_requests`, `workspaces.ai_*` | T30, T59 | 17 |
| **4.3** Caixa "A classificar": uma a uma, em lote, deslizar, atalhos, seleção múltipla | índice parcial em `transactions` | T30 | 5 |
| **4.3** "Criar regra a partir disto" | `rules.created_from_transaction_id` | T30, T21 | 5 |
| **4.3** Editar categoria, descrição, titular, casa/pessoal | `transactions.category_id` / `description` / `member_id` / `scope` | T21, T20 (lote), T30 | 3, 5 |
| **4.4** Categorias e subcategorias editáveis, com ícone e cor; seed | `categories` | T55 | 3 |
| **4.5** Lançamento manual (todos os campos, parcelado) | `transactions`, `installment_purchases` | T22 | 3 (parcelado: 7) |
| **4.5** Offline com sincronização | `sync_mutations` + IndexedDB | T22, faixa offline | 15 |
| **4.6** Recorrências que geram previsões | `recurrences`, `recurrence_occurrences` | T42, T10 | 8 |
| **4.6** Conciliação com o extrato | `transactions.recurrence_occurrence_id` | T53, T42, T30 (Revisar) | 8 |
| **4.7** Orçamento com barra e alertas de 80% e 100% | `budgets`, `notifications` | T43, T10 | 12 |
| **4.7** Custo de vida, com "Preencher" | `recurrences` (variáveis), `recurrence_occurrences`, `transactions` | T41 | 8 |
| **4.8** Dívidas: credor, total, quanto falta, parcela, pagas/total, situação | `debts`, `debt_events` | T44 | 9 |
| **4.8** Plano bola de neve × avalanche com valor extra e datas | `debt_plans` + simulador | T45 | 9 |
| **4.9** Metas com alvo, aporte mensal e previsão | `goals`, `goal_contributions` | T46 | 13 |
| **4.10** Dashboard: saldos, sobra, por categoria, evolução, próximas contas, dívidas, metas | consultas sobre `transactions`, `accounts`, `recurrence_occurrences`, `invoices`, `debts`, `goals` | T10 | 10 (metas: 13) |
| **4.10** Filtros: titular, conta, período, categoria | `transactions.member_id` / `account_id` / `report_month` / `category_id` | T10, T12, T20 | 10 |
| **4.10** Comparativo com o mês anterior | idem | T10, T12 | 10 |
| **4.11** .xlsx no formato da planilha, com fórmulas reais | gerado (regra 5.5) | T57, T41 | 11 |
| **4.11** CSV; por mês ou período; lista de transações | gerado | T57 | 11 |
| **4.12** Push: vencimentos, faturas, orçamento, A classificar | `notifications`, `notification_deliveries`, `push_subscriptions`, `notification_preferences` | T11, T59a | 14 (no app: 8) |
| **4.12** WhatsApp previsto | `notification_deliveries.channel = whatsapp` | — | futuro |
| **2** PWA (manifest, SW, ícones, splash, Android e iOS) | — | T60 | 2 |
| **2** Centavos, BRL, fuso de São Paulo, 100% pt-BR | colunas `*_cents`, `date`, `workspaces.timezone` | todas | 0 |
| **5** Tema claro e escuro; mobile-first; navegação inferior | preferência no dispositivo | todas | 0 |
| **5** Cores com significado, sem depender só de cor; estados vazios; acessível | — | todas (`MoneyText`, `EmptyState`) | 0 em diante (axe no CI) |

**Resultado da revisão:** todo requisito tem lugar no modelo, nas telas e no roadmap. Os que mudaram de prioridade ou de forma estão no Apêndice B.

---

## Apêndice B — Onde proponho fazer diferente do pedido

1. **PDF no MVP, não numa fase posterior.** Vale para faturas e, onde for o único formato, para extratos. Pelo levantamento, 3 dos 4 cartões só oferecem fatura em PDF. Sem isso, os gastos desses cartões teriam que ser digitados.
2. **Titular (pessoa) separado de login (usuário).** A Agatha existe como membro desde o primeiro dia, e o login dela é ligado ao mesmo membro depois.
3. **Mês de referência configurável para o cartão** (padrão: mês da fatura). Sem essa definição, "quanto sobra por mês" fica ambíguo.
4. **Deduplicação em 3 camadas.** O hash simples de data + valor + descrição descartaria duas compras iguais no mesmo dia (duas corridas de Uber) e não pegaria a mesma transação vinda de formatos diferentes. Daí o ordinal no hash e a "possível duplicata".
5. **Lançamento manual + importação = conciliação**, não duplicata.
6. **Aprendizado aplica sozinho quando é consistente** (≥ 2 vezes, ≥ 90%). O pedido dizia "sugerir". Isso reduz a caixa; é configurável (11.12).
7. **"Parcelas" como atributo, não só como categoria.** Proposta: classificar a compra parcelada pelo que foi comprado (Casa, Vestuário…) e ver tudo o que é parcelado no painel de parcelas e no comprometido futuro. A categoria "Parcelas" do seed fica para carnês e crediários, se vocês quiserem manter como na planilha.
8. **A avalanche precisa da taxa de juros.** Acordos com parcela fixa e dívidas "a negociar" pedem um terceiro critério: a ordem **personalizada**, e o campo "proposta de quitação" para comparar descontos de negociação.
9. **Orçamento e metas na v1.1.** Os dois precisam de dados reais medidos (média de gastos, custo de vida essencial) para terem valores realistas.
10. **"Esqueci minha senha" no MVP via comando no servidor;** por e-mail na v1.1.
11. **Não pedidos, mas recomendados:** conferência de saldo com o banco; desfazer importação; tipo de conta "Reserva" (para aplicação em caixinha não virar gasto); categorias de receita no seed; subcategoria "Tarifas e juros".
12. **A senha inicial expira em 72 h** se não for trocada, e o seed não guarda nada além do hash.
13. **Open Finance (Meu Pluggy)** como caminho futuro para acabar com a exportação manual de arquivos.
14. **Na planilha, as fórmulas são gravadas em inglês dentro do arquivo** (`SUM`, `COUNTIF`). O Excel em português mostra `SOMA` e `CONT.SE` sozinho. O formato de moeda é `[$R$-416]`, que aparece como `R$ 1.234,56`.
15. **Offline e push ficam na v1.1**, embora o pedido os liste junto com o resto.
    - O lançamento offline exige uma fila com sincronização idempotente.
    - O push depende de recorrências e faturas já cadastradas e, no iPhone, do app instalado.
    - No MVP, os avisos aparecem dentro do app e o lançamento manual funciona online.
16. **Parcelamento de fatura e rotativo são tratados como dívida e encargos**, não como compra parcelada (6.8.1), para o mesmo gasto não contar duas vezes.
17. **Três "sobras", cada uma com nome e definição únicos** (realizada, prevista e após aportes; 5.5.7). O Custo de vida e a planilha exportada usam a mesma conta do Início.
18. **Cada pagamento aponta a fatura que quita**, porque o "Pagamento recebido" costuma aparecer listado na fatura seguinte.
19. **A planilha exportada sempre leva a aba Dívidas junto com o Custo de vida**, para a fórmula do "Total em dívidas" nunca quebrar. Nos meses passados, o total é o valor histórico daquele mês.

---

## Apêndice C — Glossário

| Termo | Significado no app |
|---|---|
| **Workspace** | o "espaço" financeiro do casal; todos os dados pertencem a ele |
| **Membro / titular** | pessoa do casal (Igor, Agatha); pode ou não ter login. "Titular" de uma conta só diz em nome de quem ela está no banco (ou "Conjunta"); o dinheiro é do casal |
| **Usuário** | quem tem login (e-mail e senha) |
| **Conta** | qualquer lugar onde há dinheiro ou dívida: conta corrente, digital, carteira, dinheiro, reserva ou cartão |
| **Fatura** | o ciclo mensal de um cartão; identificada pelo mês de vencimento |
| **Mês de referência** | o mês em que uma transação conta para sobra, custo de vida e orçamento |
| **Transferência** | dinheiro que muda de uma conta de vocês para outra (inclui pagamento de fatura e aplicação em reserva); nunca é gasto |
| **Pendente** | lançado à mão, aguardando aparecer no extrato ou na fatura |
| **Previsto** | ocorrência de uma recorrência que ainda não aconteceu |
| **Conciliar** | ligar um previsto ou um lançamento manual à transação real importada |
| **Preencher** | conta variável do mês ainda sem valor |
| **Estabelecimento** | o "quem recebeu" normalizado de uma transação (ex.: Uber), base do aprendizado |
| **Possível duplicata** | transação parecida com outra já existente, que precisa de decisão |
| **Comprometido futuro** | soma das parcelas que ainda vão cair nas próximas faturas |
| **Sobra** | três números (5.5.7): **realizada** (receitas − gastos que já aconteceram), **prevista** (somando o que ainda vai entrar e sair no mês) e **após aportes** (a prevista menos o que vai para a reserva, que é a "Sobra no mês" do Custo de vida) |

---

## Apêndice D — Fontes do levantamento técnico (novembro de 2026)

- **Exportação dos bancos:**
  - Nubank, extrato em PDF, OFX e CSV: [Tecnoblog](https://tecnoblog.net/responde/como-tirar-o-extrato-da-conta-nubank-no-aplicativo/); fatura em PDF por e-mail: [Tecnoblog](https://tecnoblog.net/responde/como-obter-uma-versao-impressa-da-fatura-do-cartao-nubank/)
  - Inter, extrato em PDF, OFX e CSV: [blog do Inter](https://blog.inter.co/super-extrato-inter)
  - C6, fatura em PDF, XLS ou CSV: [blog do C6](https://www.c6bank.com.br/blog/como-receber-a-fatura-do-meu-cartao-do-c6-bank-em-pdf); extrato por e-mail, até 180 dias: [blog do C6](https://www.c6bank.com.br/blog/como-receber-o-extrato-da-sua-conta-do-c6-bank-por-e-mail)
  - PicPay, extrato e fatura por e-mail (formato não confirmado): [Canaltech](https://canaltech.com.br/apps/posso-apagar-o-extrato-do-picpay/), [Tecnoblog](https://tecnoblog.net/responde/como-ver-a-fatura-do-picpay-pelo-aplicativo/)
- **Open Finance:** [Meu Pluggy (GitHub)](https://github.com/pluggyai/meu-pluggy), [conectores Open Finance da Pluggy](https://docs.pluggy.ai/docs/open-finance-regulated)
- **Serwist com Turbopack:** [documentação](https://serwist.pages.dev/docs/next/turbo)
- **Next.js 16:** [anúncio](https://nextjs.org/blog/next-16). Versões no npm em 11/11/2026: next 16.4.6 · better-auth 1.7.21 · drizzle-orm 0.45.4 (1.0.0-rc.5 em pré-lançamento) · @serwist/turbopack 9.5.13 · pg-boss 12.38.2 · recharts 3.10.1
- **Drizzle, mudanças do 0.x para o 1.0:** [documentação](https://orm.drizzle.team/docs/v0-v1-changes)
- **ExcelJS, último lançamento (4.4.0):** [GitHub](https://github.com/exceljs/exceljs/releases)
- **iOS 26 e web apps; push no iPhone só com o app instalado:** [heise](https://heise.de/-10749652), [Pushpad](https://pushpad.xyz/blog/ios-special-requirements-for-web-push-notifications)
