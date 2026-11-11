# Progresso do couple-finance

Painel vivo do roadmap (especificação, seção 10). Cada fase termina com CI verde e com este arquivo atualizado.

## Fases

| Fase | Escopo | Status |
|---|---|---|
| 0 | Fundação | ✅ concluída (11/11/2026) |
| 1 | Autenticação e workspace | ⏳ |
| 2 | Produção cedo (artefatos; deploy aguarda VPS/domínio) | ⏳ |
| 3 | Contas, categorias, lançamento manual, transações | ⏳ |
| 4 | Importação OFX | ⏳ |
| 5 | Classificação e "A classificar" | ⏳ |
| 6 | CSV, faturas e transferências | ⏳ |
| 7 | Parcelas e faturas em PDF | ⏳ |
| 8 | Recorrências, custo de vida, avisos no app | ⏳ |
| 9 | Dívidas e plano de quitação | ⏳ |
| 10 | Início e relatórios | ⏳ |
| 11 | Exportação .xlsx/CSV | ⏳ |
| 12 | Orçamento | ⏳ |
| 13 | Metas | ⏳ |
| 14 | Notificações push | ⏳ |
| 15 | Offline | ⏳ |
| 16 | Fechamento do mês | ⏳ |
| 17 | IA (sugestões; desligada por padrão) | ⏳ |
| 18 | Convite, e-mail e atalhos | ⏳ |

## Decisões tomadas durante a implementação

Cada item traz o motivo e o custo se a decisão estiver errada.

- **Fase 0:** `cacheComponents` mantido, com `connection()` nas rotas de dados; fonte Geist; pacote `cn` oficial do shadcn; e2e contra o build de produção; gitleaks pela imagem oficial fixada por digest. O repositório publicado é `couple-finance-v2`, porque `couple-finance` já era outro projeto.
- **11.10 (usuário):** contas podem ser conjuntas, e "quem gastou" é opcional e escondido por padrão.

## Pendências que dependem de vocês

- **11.1 e 11.2:** formatos que cada app de banco exporta, e amostras anonimizadas (`pnpm anonymize`). Os parsers por banco (Fases 4, 6 e 7) usam layouts esperados até chegarem os arquivos reais.
- **11.7 e 11.8:** domínio, VPS e armazenamento externo do backup. Sem eles, a Fase 2 fica pronta, mas sem deploy.
- **11.5:** a planilha atual, para conferir o layout exato da exportação.
- As demais perguntas da seção 11 seguem as propostas padrão.
