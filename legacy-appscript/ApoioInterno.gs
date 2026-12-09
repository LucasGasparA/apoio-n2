/**
 * APOIO INTERNO
 * Tela para pessoas da Next (fora do Freshchat) pedirem apoio ao N2.
 *
 *  - Login: conta Google @nextfit.com.br (o Web App já identifica o usuário).
 *  - Distribuição: round robin. O solicitante NÃO escolhe o N2; vai para quem
 *    está há mais tempo sem receber um apoio interno.
 *  - Cada solicitação:
 *      1. grava em Solicitacoes_Internas
 *      2. entra como apoio no painel (Apoios_Freshchat, grupo "Apoio interno"),
 *         aparecendo em "Aguardando resposta" e na agenda do N2
 *      3. avisa no Discord (webhook do próprio N2)
 *  - O N2 responde pela tela de apoio interno (aba "Atribuídos a mim") ou
 *    marca como respondido no painel. Os dois lados ficam sincronizados.
 *
 * Todas as funções e constantes deste arquivo usam o prefixo AI_/ai para não
 * colidir com o restante do projeto.
 */

const AI_ABAS = {
  SOLICITACOES: 'Solicitacoes_Internas',
  FILA: 'Fila_Apoio_Interno'
};

const AI_CABECALHOS = {
  SOLICITACOES: [
    'ID', 'Aberto em', 'Email Solicitante', 'Nome Solicitante', 'Área', 'Categoria',
    'Urgência', 'Assunto', 'Descrição', 'Link', 'Email N2', 'Nome N2', 'Status',
    'Resposta', 'Respondido em', 'Tempo Resposta (min)', 'Tempo Dedicado (min)',
    'Discord', 'ID Tarefa'
  ],
  FILA: ['Email N2', 'Nome N2', 'Webhook Discord', 'Participa', 'Último apoio recebido', 'Total recebido']
};

// Posição (base 0) das colunas em Solicitacoes_Internas
const AI_S = {
  ID: 0, ABERTO: 1, SOL_EMAIL: 2, SOL_NOME: 3, AREA: 4, CATEGORIA: 5, URGENCIA: 6,
  ASSUNTO: 7, DESCRICAO: 8, LINK: 9, N2_EMAIL: 10, N2_NOME: 11, STATUS: 12,
  RESPOSTA: 13, RESP_EM: 14, T_RESP: 15, T_DEDICADO: 16, DISCORD: 17, ID_TAREFA: 18
};

// Posição (base 0) das colunas em Fila_Apoio_Interno
const AI_F = { EMAIL: 0, NOME: 1, WEBHOOK: 2, PARTICIPA: 3, ULTIMO: 4, TOTAL: 5 };

const AI_STATUS = {
  AGUARDANDO: 'Aguardando',
  RESPONDIDO: 'Respondido',
  CANCELADO: 'Cancelado'
};

const AI_PARAMS = {
  WEBHOOK: { nome: 'APOIO_INTERNO_DISCORD_WEBHOOK', padrao: '', ajuda: 'Opcional: webhook geral do Discord, usado só quando o N2 não tem webhook próprio na aba Fila_Apoio_Interno' },
  AVISO_EMAIL: { nome: 'APOIO_INTERNO_AVISAR_POR_EMAIL', padrao: 'Sim', ajuda: 'Sim/Não: envia e-mail ao solicitante quando o N2 responde' },
};

// Valor da coluna Grupo em Apoios_Freshchat para os apoios vindos desta tela
const AI_GRUPO_APOIO = 'Apoio interno';

const AI_OPCOES = {
  AREAS: ['Comercial', 'Customer Success', 'Implantação', 'Financeiro', 'Produto', 'Marketing', 'RH', 'Outro'],
  CATEGORIAS: ['Dúvida técnica', 'Análise de erro / bug', 'Configuração de conta', 'Integração', 'Dados / relatório', 'Outro'],
  URGENCIAS: ['Normal', 'Alta']
};

/* =========================================================================
 * INSTALAÇÃO
 * Rode uma vez pelo editor: aiInstalarApoioInterno
 * ========================================================================= */

function aiInstalarApoioInterno() {
  const ss = aiPlanilha_();
  aiGarantirAba_(ss, AI_ABAS.SOLICITACOES, AI_CABECALHOS.SOLICITACOES);
  aiGarantirAba_(ss, AI_ABAS.FILA, AI_CABECALHOS.FILA);
  Object.keys(AI_PARAMS).forEach(function (k) {
    const p = AI_PARAMS[k];
    aiGarantirParametro_(p.nome, p.padrao, p.ajuda);
  });
  const novos = aiSincronizarFila();
  return 'Apoio interno instalado. N2 adicionados à fila: ' + novos +
    '. Preencha o webhook do Discord de cada N2 na aba ' + AI_ABAS.FILA + '.';
}

/**
 * Adiciona à fila os N2 ativos de Cadastros_N2 que ainda não estão nela.
 * Não remove ninguém: para tirar alguém da distribuição, mude "Participa" para Não.
 */
function aiSincronizarFila() {
  const ss = aiPlanilha_();
  const fila = ss.getSheetByName(AI_ABAS.FILA);
  const existentes = {};
  aiLinhas_(fila).forEach(function (l) { existentes[aiNorm_(l[AI_F.EMAIL])] = true; });

  const novos = aiN2Ativos_().filter(function (n) { return !existentes[n.email]; });
  if (novos.length) {
    fila.getRange(fila.getLastRow() + 1, 1, novos.length, AI_CABECALHOS.FILA.length)
      .setValues(novos.map(function (n) { return [n.email, n.nome, '', 'Sim', '', 0]; }));
  }
  return novos.length;
}

/* =========================================================================
 * FUNÇÕES CHAMADAS PELA TELA (google.script.run)
 * ========================================================================= */

/** Dados iniciais da tela: quem está logado, opções e listas. */
function aiCarregarTela() {
  exigirEstrutura_();
  const u = aiUsuario_();
  return {
    usuario: u,
    opcoes: AI_OPCOES,
    meus: aiListarMeusPedidos_(u.email),
    atribuidos: u.ehN2 ? aiListarAtribuidos_(u.email) : []
  };
}

/** Cria uma solicitação de apoio e distribui por round robin. */
function aiCriarSolicitacao(form) {
  const u = aiUsuario_();
  const dados = aiValidarForm_(form);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let solicitacao;
  try {
    const n2 = aiProximoN2_(u.email);
    const agora = new Date();
    const id = aiNovoId_(agora);

    solicitacao = {
      id: id, abertoEm: agora, solEmail: u.email, solNome: u.nome,
      area: dados.area, categoria: dados.categoria, urgencia: dados.urgencia,
      assunto: dados.assunto, descricao: dados.descricao, link: dados.link,
      n2Email: n2.email, n2Nome: n2.nome, n2Webhook: n2.webhook, n2Time: n2.time
    };

    aiRegistrarApoio_(solicitacao);

    aiPlanilha_().getSheetByName(AI_ABAS.SOLICITACOES).appendRow([
      id, agora, u.email, u.nome, dados.area, dados.categoria, dados.urgencia,
      dados.assunto, dados.descricao, dados.link, n2.email, n2.nome,
      AI_STATUS.AGUARDANDO, '', '', '', '', 'Pendente', ''
    ]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  // Discord fora do lock: uma lentidão no Discord não segura a fila.
  const enviado = aiAvisarDiscord_(solicitacao);
  aiAtualizarCampo_(solicitacao.id, AI_S.DISCORD, enviado ? 'Enviado' : 'Falhou');

  return { id: solicitacao.id, n2Nome: solicitacao.n2Nome, meus: aiListarMeusPedidos_(u.email) };
}

/** O N2 responde um apoio atribuído a ele. */
function aiResponderSolicitacao(id, resposta, minutosDedicados) {
  const u = aiUsuario_();
  if (!u.ehN2) throw new Error('Apenas N2 podem responder apoios.');
  resposta = String(resposta || '').trim();
  if (resposta.length < 5) throw new Error('Escreva a resposta antes de enviar.');
  const minutos = Math.max(0, Math.round(Number(minutosDedicados) || 0));
  if (minutos > 720) throw new Error('O tempo dedicado deve ser de até 720 minutos.');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  let linha;
  try {
    const sh = aiPlanilha_().getSheetByName(AI_ABAS.SOLICITACOES);
    const achado = aiBuscarPorId_(sh, id);
    if (!achado) throw new Error('Solicitação não encontrada.');
    linha = achado.valores;
    if (aiNorm_(linha[AI_S.N2_EMAIL]) !== u.email) throw new Error('Este apoio não está atribuído a você.');
    if (linha[AI_S.STATUS] !== AI_STATUS.AGUARDANDO) throw new Error('Este apoio já foi respondido.');

    const agora = new Date();
    const tResp = Math.round((agora - new Date(linha[AI_S.ABERTO])) / 60000);
    sh.getRange(achado.linha, AI_S.STATUS + 1, 1, 5)
      .setValues([[AI_STATUS.RESPONDIDO, resposta, agora, tResp, minutos || '']]);
    aiFecharApoio_(id, agora, u.nome + ' (apoio interno)');
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  aiAvisarSolicitantePorEmail_(linha, resposta, u.nome);
  return { atribuidos: aiListarAtribuidos_(u.email) };
}

/** O solicitante cancela um pedido que ainda não foi respondido. */
function aiCancelarSolicitacao(id) {
  const u = aiUsuario_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = aiPlanilha_().getSheetByName(AI_ABAS.SOLICITACOES);
    const achado = aiBuscarPorId_(sh, id);
    if (!achado) throw new Error('Solicitação não encontrada.');
    if (aiNorm_(achado.valores[AI_S.SOL_EMAIL]) !== u.email) throw new Error('Você só pode cancelar os seus pedidos.');
    if (achado.valores[AI_S.STATUS] !== AI_STATUS.AGUARDANDO) throw new Error('Só é possível cancelar pedidos aguardando resposta.');
    sh.getRange(achado.linha, AI_S.STATUS + 1).setValue(AI_STATUS.CANCELADO);
    aiRemoverApoio_(id);
    aiRemoverTarefa_(achado.valores[AI_S.ID_TAREFA]); // pedidos antigos, lançados como tarefa
  } finally {
    lock.releaseLock();
  }
  return { meus: aiListarMeusPedidos_(u.email) };
}

/* =========================================================================
 * ROUND ROBIN
 * Escolhe, entre os N2 que participam da fila e estão ativos em Cadastros_N2,
 * quem está há mais tempo sem receber apoio interno (quem nunca recebeu vem
 * primeiro). Empate: menor total recebido, depois a ordem da planilha.
 * O próprio solicitante (se for N2) é pulado.
 * ========================================================================= */

function aiProximoN2_(emailSolicitante) {
  const ss = aiPlanilha_();
  const fila = ss.getSheetByName(AI_ABAS.FILA);
  const ativos = {};
  aiN2Ativos_().forEach(function (n) { ativos[n.email] = n; });

  const linhas = aiLinhas_(fila);
  const candidatos = [];
  linhas.forEach(function (l, i) {
    const email = aiNorm_(l[AI_F.EMAIL]);
    if (!email || !ativos[email]) return;
    if (!/^s/i.test(String(l[AI_F.PARTICIPA]))) return;
    if (email === emailSolicitante) return;
    const ultimo = l[AI_F.ULTIMO] instanceof Date ? l[AI_F.ULTIMO].getTime() : 0;
    candidatos.push({
      linha: i + 2, ordem: i, email: email,
      nome: ativos[email].nome || l[AI_F.NOME],
      time: ativos[email].time,
      webhook: String(l[AI_F.WEBHOOK] || '').trim(),
      ultimo: ultimo, total: Number(l[AI_F.TOTAL]) || 0
    });
  });

  if (!candidatos.length) {
    throw new Error('Nenhum N2 disponível na fila de apoio interno. Avise a liderança do Suporte.');
  }

  candidatos.sort(function (a, b) {
    return (a.ultimo - b.ultimo) || (a.total - b.total) || (a.ordem - b.ordem);
  });
  const escolhido = candidatos[0];

  fila.getRange(escolhido.linha, AI_F.ULTIMO + 1, 1, 2).setValues([[new Date(), escolhido.total + 1]]);
  return escolhido;
}

/* =========================================================================
 * APOIO NO PAINEL (Apoios_Freshchat)
 * O pedido entra como um apoio comum, no grupo "Apoio interno", com o ID da
 * solicitação na coluna "ID Interação". Assim o painel mostra o pedido em
 * "Aguardando resposta", na agenda do N2 e nas métricas de tempo de resposta,
 * e o botão de marcar como respondido do painel também funciona.
 * Não tem "ID Conversa", então respostas do Freshchat nunca fecham este apoio.
 * ========================================================================= */

function aiRegistrarApoio_(s) {
  const sh = garantirAba_(ABAS.APOIOS, CABECALHOS.APOIOS);
  let url = '';
  try { url = ScriptApp.getService().getUrl() + '?view=apoio'; } catch (e) { /* sem URL publicada */ }
  const msg = '[Apoio interno · ' + s.categoria + (s.urgencia === 'Alta' ? ' · URGENTE' : '') + '] ' +
    s.assunto + '\n\n' + s.descricao + (s.link ? '\n\nLink: ' + s.link : '');
  const linha = [];
  linha[AP.URL] = url;
  linha[AP.CONV] = '';
  linha[AP.INTER] = s.id;
  linha[AP.MSG] = msg;
  linha[AP.EMAIL_AG] = s.solEmail;
  linha[AP.CLIENTE] = s.area;
  linha[AP.GRUPO] = AI_GRUPO_APOIO;
  linha[AP.NOME_AG] = s.solNome;
  linha[AP.DATA] = s.abertoEm;
  linha[AP.N2_EMAIL] = s.n2Email;
  linha[AP.N2_NOME] = s.n2Nome;
  linha[AP.INSAT] = 'Não';
  linha[AP.STATUS] = STATUS_APOIO.AGUARDANDO;
  for (let i = 0; i < CABECALHOS.APOIOS.length; i++) if (linha[i] === undefined) linha[i] = '';
  escreverLinhas_(sh, [linha]);
}

/** Linha do apoio interno em Apoios_Freshchat (ou null). */
function aiLinhaApoio_(sh, id) {
  const linhas = encontrarLinhas_(sh, AP.INTER + 1, String(id));
  return linhas && linhas.length ? linhas[0] : null;
}

function aiFecharApoio_(id, quando, quem) {
  const sh = aiPlanilha_().getSheetByName(ABAS.APOIOS);
  const l = aiLinhaApoio_(sh, id);
  if (!l) return;
  const r = sh.getRange(l, 1, 1, CABECALHOS.APOIOS.length).getValues()[0];
  if (r[AP.STATUS] !== STATUS_APOIO.AGUARDANDO || !(r[AP.DATA] instanceof Date)) return;
  marcarRespondido_(sh, l, r[AP.DATA], quando, quem);
}

function aiRemoverApoio_(id) {
  const sh = aiPlanilha_().getSheetByName(ABAS.APOIOS);
  const l = aiLinhaApoio_(sh, id);
  if (l) sh.deleteRow(l);
}

/** Pedidos antigos que foram lançados como tarefa em Lancamentos_Manuais. */
function aiRemoverTarefa_(idTarefa) {
  if (!idTarefa) return;
  const sh = aiPlanilha_().getSheetByName(ABAS.MANUAIS);
  const achado = aiBuscarPorId_(sh, idTarefa);
  if (achado) sh.deleteRow(achado.linha);
}

/**
 * Traz do painel os apoios internos que o N2 marcou como respondidos por lá,
 * para o solicitante ver o pedido como respondido.
 */
function aiSincronizarComPainel_() {
  const ss = aiPlanilha_();
  const shA = ss.getSheetByName(ABAS.APOIOS);
  const shS = ss.getSheetByName(AI_ABAS.SOLICITACOES);
  if (!shA || !shS) return;
  const fechados = {};
  aiLinhas_(shA).forEach(function (r) {
    if (r[AP.GRUPO] === AI_GRUPO_APOIO && r[AP.STATUS] === STATUS_APOIO.RESPONDIDO) fechados[String(r[AP.INTER])] = r;
  });
  aiLinhas_(shS).forEach(function (l, i) {
    const a = fechados[String(l[AI_S.ID])];
    if (!a || l[AI_S.STATUS] !== AI_STATUS.AGUARDANDO) return;
    const por = String(a[AP.RESP_POR] || '').replace(/\s*\(manual\)$/, '');
    shS.getRange(i + 2, AI_S.STATUS + 1, 1, 4).setValues([[
      AI_STATUS.RESPONDIDO,
      'Marcado como respondido no painel' + (por ? ' por ' + por : '') + '.',
      a[AP.RESP_EM], a[AP.T_RESP]
    ]]);
  });
}

/**
 * Rode uma vez: passa os pedidos ainda aguardando que foram lançados como
 * tarefa (versão anterior) para a aba de apoios.
 */
function aiMigrarTarefasParaApoios() {
  const ss = aiPlanilha_();
  const shS = ss.getSheetByName(AI_ABAS.SOLICITACOES);
  const shA = garantirAba_(ABAS.APOIOS, CABECALHOS.APOIOS);
  let n = 0;
  aiLinhas_(shS).forEach(function (l, i) {
    const idTarefa = String(l[AI_S.ID_TAREFA] || '');
    if (!idTarefa) return;
    if (l[AI_S.STATUS] === AI_STATUS.AGUARDANDO && !aiLinhaApoio_(shA, l[AI_S.ID])) {
      const n2 = aiN2Ativos_().filter(function (x) { return x.email === aiNorm_(l[AI_S.N2_EMAIL]); })[0] || {};
      aiRegistrarApoio_({
        id: String(l[AI_S.ID]), abertoEm: l[AI_S.ABERTO], solEmail: l[AI_S.SOL_EMAIL], solNome: l[AI_S.SOL_NOME],
        area: l[AI_S.AREA], categoria: l[AI_S.CATEGORIA], urgencia: l[AI_S.URGENCIA],
        assunto: l[AI_S.ASSUNTO], descricao: l[AI_S.DESCRICAO], link: l[AI_S.LINK],
        n2Email: aiNorm_(l[AI_S.N2_EMAIL]), n2Nome: n2.nome || l[AI_S.N2_NOME]
      });
      n++;
    }
    aiRemoverTarefa_(idTarefa);
    shS.getRange(i + 2, AI_S.ID_TAREFA + 1).setValue('');
  });
  return 'Pedidos migrados para apoios: ' + n;
}

/* =========================================================================
 * DISCORD
 * ========================================================================= */

function aiAvisarDiscord_(s) {
  // Webhook do próprio N2 (aba Fila_Apoio_Interno); se não houver, usa o geral.
  const url = s.n2Webhook || aiParam_(AI_PARAMS.WEBHOOK);
  if (!url) return false;

  const alta = s.urgencia === 'Alta';
  const campos = [
    { name: 'Solicitante', value: s.solNome + '\n' + s.solEmail, inline: true },
    { name: 'Área', value: s.area, inline: true },
    { name: 'Categoria', value: s.categoria, inline: true },
    { name: 'Urgência', value: alta ? '🔴 Alta' : 'Normal', inline: true },
    { name: 'N2 responsável', value: s.n2Nome, inline: true }
  ];
  if (s.link) campos.push({ name: 'Link', value: s.link.slice(0, 1000) });

  const payload = {
    username: 'Apoio Interno N2',
    content: (alta ? '🔴 ' : '') + '**' + s.n2Nome + '**, você recebeu um novo apoio interno.',
    allowed_mentions: { parse: [] },
    embeds: [{
      title: '[' + s.id + '] ' + s.assunto.slice(0, 200),
      description: s.descricao.slice(0, 3500),
      color: alta ? 0xE5484D : 0x3E63DD,
      fields: campos,
      timestamp: s.abertoEm.toISOString(),
      footer: { text: 'Responda pela tela de Apoio Interno para registrar o tempo de resposta' }
    }]
  };

  try {
    const resp = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json',
      payload: JSON.stringify(payload), muteHttpExceptions: true
    });
    const ok = resp.getResponseCode() >= 200 && resp.getResponseCode() < 300;
    if (!ok) console.error('Discord ' + resp.getResponseCode() + ': ' + resp.getContentText());
    return ok;
  } catch (e) {
    console.error('Discord: ' + e);
    return false;
  }
}

function aiAvisarSolicitantePorEmail_(linha, resposta, nomeN2) {
  if (!/^s/i.test(aiParam_(AI_PARAMS.AVISO_EMAIL))) return;
  try {
    const assunto = 'Seu apoio [' + linha[AI_S.ID] + '] foi respondido';
    const corpo = 'Olá, ' + linha[AI_S.SOL_NOME] + '!\n\n' +
      nomeN2 + ' respondeu o seu pedido "' + linha[AI_S.ASSUNTO] + '":\n\n' +
      resposta + '\n\n' +
      ScriptApp.getService().getUrl() + '?view=apoio';
    MailApp.sendEmail({ to: linha[AI_S.SOL_EMAIL], subject: assunto, body: corpo, name: 'Apoio Interno N2' });
  } catch (e) {
    console.error('E-mail ao solicitante: ' + e);
  }
}

/* =========================================================================
 * LISTAGENS
 * ========================================================================= */

function aiListarMeusPedidos_(email) {
  return aiListar_(function (l) { return aiNorm_(l[AI_S.SOL_EMAIL]) === email; });
}

function aiListarAtribuidos_(email) {
  return aiListar_(function (l) {
    return aiNorm_(l[AI_S.N2_EMAIL]) === email && l[AI_S.STATUS] !== AI_STATUS.CANCELADO;
  });
}

function aiListar_(filtro) {
  aiSincronizarComPainel_();
  const sh = aiPlanilha_().getSheetByName(AI_ABAS.SOLICITACOES);
  return aiLinhas_(sh).filter(filtro).map(function (l) {
    return {
      id: String(l[AI_S.ID]),
      abertoEm: aiIso_(l[AI_S.ABERTO]),
      solNome: l[AI_S.SOL_NOME], solEmail: l[AI_S.SOL_EMAIL],
      area: l[AI_S.AREA], categoria: l[AI_S.CATEGORIA], urgencia: l[AI_S.URGENCIA],
      assunto: l[AI_S.ASSUNTO], descricao: l[AI_S.DESCRICAO], link: l[AI_S.LINK],
      n2Nome: l[AI_S.N2_NOME], status: l[AI_S.STATUS],
      resposta: l[AI_S.RESPOSTA], respondidoEm: aiIso_(l[AI_S.RESP_EM]),
      tempoResposta: l[AI_S.T_RESP] === '' ? null : Number(l[AI_S.T_RESP])
    };
  }).sort(function (a, b) { return (b.abertoEm || '').localeCompare(a.abertoEm || ''); })
    .slice(0, 200);
}

/* =========================================================================
 * USUÁRIO E VALIDAÇÃO
 * ========================================================================= */

function aiUsuario_() {
  const email = aiNorm_(Session.getActiveUser().getEmail());
  const dominio = aiNorm_(parametros_().dominio || 'nextfit.com.br');
  if (!email || email.split('@')[1] !== dominio) {
    throw new Error('Acesso permitido apenas para contas @' + dominio + '.');
  }
  const n2 = aiN2Ativos_().filter(function (n) { return n.email === email; })[0];
  return {
    email: email,
    nome: n2 ? n2.nome : aiNomeDoEmail_(email),
    ehN2: !!n2
  };
}

function aiValidarForm_(f) {
  f = f || {};
  const limpar = function (v, max) { return String(v || '').trim().slice(0, max); };
  const d = {
    area: limpar(f.area, 60),
    categoria: limpar(f.categoria, 60),
    urgencia: limpar(f.urgencia, 20) || 'Normal',
    assunto: limpar(f.assunto, 150),
    descricao: limpar(f.descricao, 5000),
    link: limpar(f.link, 500)
  };
  if (AI_OPCOES.AREAS.indexOf(d.area) < 0) throw new Error('Escolha a sua área.');
  if (AI_OPCOES.CATEGORIAS.indexOf(d.categoria) < 0) throw new Error('Escolha a categoria.');
  if (AI_OPCOES.URGENCIAS.indexOf(d.urgencia) < 0) d.urgencia = 'Normal';
  if (d.assunto.length < 5) throw new Error('Escreva um assunto com pelo menos 5 caracteres.');
  if (d.descricao.length < 20) throw new Error('Descreva o pedido com pelo menos 20 caracteres.');
  if (d.link && !/^https?:\/\//i.test(d.link)) throw new Error('O link precisa começar com http:// ou https://');
  return d;
}

/* =========================================================================
 * UTILITÁRIOS
 * ========================================================================= */

function aiPlanilha_() { return planilha_(); }

/** N2 ativos, usando o mesmo cadastro do painel (Equipe.gs). */
function aiN2Ativos_() {
  return listarN2_()
    .filter(function (n) { return n.ativo && n.email; })
    .map(function (n) { return { email: aiNorm_(n.email), nome: n.nome, time: n.time }; });
}

function aiLinhas_(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
}

function aiBuscarPorId_(sh, id) {
  if (!sh || sh.getLastRow() < 2) return null;
  const achado = sh.getRange(2, 1, sh.getLastRow() - 1, 1)
    .createTextFinder(String(id)).matchEntireCell(true).findNext();
  if (!achado) return null;
  const linha = achado.getRow();
  return { linha: linha, valores: sh.getRange(linha, 1, 1, sh.getLastColumn()).getValues()[0] };
}

function aiAtualizarCampo_(id, coluna, valor) {
  const sh = aiPlanilha_().getSheetByName(AI_ABAS.SOLICITACOES);
  const achado = aiBuscarPorId_(sh, id);
  if (achado) sh.getRange(achado.linha, coluna + 1).setValue(valor);
}

function aiNovoId_(agora) {
  const tz = Session.getScriptTimeZone();
  return 'AP' + Utilities.formatDate(agora, tz, 'yyMMddHHmmss') +
    Math.floor(Math.random() * 90 + 10);
}

function aiGarantirAba_(ss, nome, cabecalho) {
  let sh = ss.getSheetByName(nome);
  if (!sh) sh = ss.insertSheet(nome);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho])
      .setFontWeight('bold').setBackground('#1f2937').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function aiGarantirParametro_(nome, padrao, ajuda) {
  const sh = aiPlanilha_().getSheetByName(ABAS.PARAMETROS);
  const existe = aiLinhas_(sh).some(function (l) { return String(l[0]).trim() === nome; });
  if (!existe) sh.appendRow([nome, padrao, ajuda]);
}

function aiParam_(p) {
  const sh = aiPlanilha_().getSheetByName(ABAS.PARAMETROS);
  const linha = aiLinhas_(sh).filter(function (l) { return String(l[0]).trim() === p.nome; })[0];
  const v = linha ? String(linha[1]).trim() : '';
  return v || p.padrao;
}

function aiNorm_(v) { return String(v || '').trim().toLowerCase(); }

function aiIso_(v) { return v instanceof Date ? v.toISOString() : (v ? String(v) : ''); }

function aiNomeDoEmail_(email) {
  return email.split('@')[0].split(/[._-]/).filter(String)
    .map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); }).join(' ');
}
