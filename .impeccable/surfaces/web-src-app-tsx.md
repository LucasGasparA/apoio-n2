---
version: 1
slug: "web-src-app-tsx"
primary_target: "web/src/App.tsx"
related_targets: ["web/src/styles.css"]
---

# Painel Carga N2 (todas as vistas)

Modo: Operate. Público: lideranças do suporte N2 (v3: os próprios N2). Aba aberta o dia todo, consultas curtas e repetidas.
Tarefa: ver quem está sobrecarregado, qual apoio estoura a meta e como foi o período; registrar tarefas e manter a equipe.

## Direction contract
THESIS: A carga de cada N2 lida como zona de treino (leve, ideal, limite, acima, excesso). Recusa o dashboard de cards iguais com um roxo solto: a cor só existe quando diz em que zona algo está.
OWN-WORLD: Menu lateral em aubergine profundo (#2A0B3D) com o roxo Next Fit (#8B24A0) como ação/seleção e o âmbar do logo (#FCB039) no botão principal. Chão neutro levemente arroxeado, superfícies brancas (escuro: #120E17 / #1A1520). Escala de 5 zonas: azul-ardósia, verde, âmbar, laranja, vermelho. Inter Tight, números tabulares, no máximo três tamanhos de texto; hierarquia por peso.
STORY: Ao voltar à aba, a liderança lê em segundos a zona da equipe, o apoio mais antigo e quem está acima; abre o apoio, marca respondido ou registra tarefa sem sair da tela.
FIRST VIEWPORT: Menu lateral fixo à esquerda (marca, Registrar tarefa, Dia/Período/Equipe/Parâmetros, estado da agenda, tema, usuário). Título do dia com navegação à direita; filtro por N2 em chips; faixa única de 4 KPIs divididos por linhas; linha do tempo do dia por N2 com a barra de zona sob o nome; fila "Aguardando resposta" à direita com a espera pintada pela zona da meta.
FORM: Zonas de esforço, 3ª da lista ordenada (gráfico de zonas de FC). seed:f8b4db06f1faef77. Sinal: a barra de 5 zonas (carga) e a barra de meta da fila. Raises: hierarquia por peso (horário de voo), números tabulares alinhados (campo de dados), uma cor fixa por estado (mapa de metrô).
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
