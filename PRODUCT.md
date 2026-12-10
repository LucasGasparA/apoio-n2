# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Agora (v1/v2):** lideranças do suporte N2 da Next Fit. Mantêm o painel numa aba aberta o dia todo e voltam a ele ao longo do expediente para ver a fila de apoios aguardando resposta, a carga de cada N2 e os indicadores do período.
- **A partir da v3:** os próprios N2 passam a usar o painel (acompanhar a própria fila, registrar tarefas). Decisões de hoje não devem impedir esse uso.

## Product Purpose
Medir e equilibrar o trabalho dos N2 a partir de três fontes: apoios pedidos no Freshchat (pedido e resposta), blocos ocupados no Google Agenda e tarefas registradas manualmente. Sucesso é a liderança enxergar rapidamente quem está sobrecarregado, quais apoios estouram a meta de resposta e como o período se comportou.

## Operating Context
- Aba de navegador aberta o expediente inteiro; consultas curtas e repetidas, atualização automática a cada 2 minutos.
- Apoios chegam por webhook do Freshchat (via Cloudflare Worker); agenda lida de hora em hora.
- Tempo de resposta contado só dentro do expediente (parâmetros: início/fim, dias úteis, meta em minutos).
- Times atuais da equipe N2: Fúria, Eagles, Ghosters.

## Capabilities and Constraints
- Vistas: Dia (KPIs, linha do tempo por N2, fila aguardando resposta), Período (KPIs, resumo por N2, trabalho por dia, distribuição do tempo de resposta, rankings), Equipe (cadastro), Parâmetros.
- Ações: registrar/excluir tarefa, cadastrar/editar/inativar N2, marcar apoio como respondido, ler agenda agora.
- Login com conta Google do domínio nextfit.com.br.
- Stack: React + TypeScript (Vite), Express, Postgres, deploy no Railway.
- Fora de escopo por enquanto: tela de pedido de apoio interno ("Solicitar apoio").

## Brand Commitments
- Deve seguir a identidade visual da Next Fit.
- Precisa ter modo claro e modo escuro.
- Preferência explícita do usuário: visual clean.

## Evidence on Hand
- Dados reais vêm da planilha atual (importação por CSV). Dados de demonstração fictícios em `scripts/dados-demo.ts`; não apresentá-los como reais.

## Product Principles
1. A fila que estoura a meta é a primeira coisa que se vê.
2. Números com contexto: todo indicador diz se está dentro ou fora da meta/capacidade.
3. Leitura em segundos para quem volta à aba várias vezes por dia.
4. Mesmas regras de cálculo do sistema anterior; mudar o visual não muda os números.
