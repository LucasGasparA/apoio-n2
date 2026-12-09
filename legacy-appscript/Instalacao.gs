/**
 * Rode configurarProjeto() uma vez, pelo editor, depois de colar os arquivos novos.
 * Pode rodar de novo sem medo: cada etapa verifica o que já foi feito.
 *
 * O que ela faz:
 *   1. cria a aba Parametros com os valores padrão
 *   2. corrige Cadastros_N2 (o "Ativo" que estava na coluna Data de Cadastro)
 *   3. acrescenta as colunas novas em Apoios_Freshchat e preenche N2, insatisfação e status dos apoios antigos
 *   4. converte Agenda_Automatica e Lancamentos_Manuais para o formato novo, sem perder dados
 *   5. remove os acionadores antigos (inclusive o quebrado, extrairAgendaN2) e cria o novo, de hora em hora
 *   6. sincroniza a agenda de hoje
 */
function configurarProjeto() {
  criarParametros_();
  migrarCadastros_();
  migrarApoios_();
  garantirAba_(ABAS.RESPOSTAS, CABECALHOS.RESPOSTAS);
  migrarAgenda_();
  migrarManuais_();
  PropertiesService.getScriptProperties().setProperty('VERSAO_ESTRUTURA', VERSAO_ESTRUTURA);
  instalarAcionadores_();

  let agenda = 'sincronizada';
  try {
    const r = sincronizarAgendaHoje();
    const semAcesso = Object.keys((r && r.erros) || {});
    if (semAcesso.length) agenda = 'sincronizada, mas sem acesso a: ' + semAcesso.join(', ');
  } catch (e) {
    agenda = 'não sincronizada (' + e + ')';
  }
  const resumo = 'Projeto configurado. Agenda de hoje ' + agenda + '.';
  console.log(resumo);
  return resumo;
}

function criarParametros_() {
  const sh = garantirAba_(ABAS.PARAMETROS, CABECALHOS.PARAMETROS);
  sh.getRange(2, 2, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@');
  const existentes = lerLinhas_(sh, 1).map(function (r) { return String(r[0]).trim(); });
  const faltantes = PARAMETROS_PADRAO.filter(function (p) { return existentes.indexOf(p[0]) === -1; });
  escreverLinhas_(sh, faltantes.map(function (p) { return [p[0], String(p[1]), p[2]]; }));
  sh.setColumnWidth(1, 230);
  sh.setColumnWidth(2, 320);
  sh.setColumnWidth(3, 520);
  _parametros = null;
}

function migrarCadastros_() {
  const sh = garantirAba_(ABAS.CADASTROS, CABECALHOS.CADASTROS);
  lerLinhas_(sh, CABECALHOS.CADASTROS.length).forEach(function (r, i) {
    const d = String(r[3]).trim();
    if (/^(ativo|inativo)$/i.test(d) && String(r[4]).trim() === '') {
      sh.getRange(i + 2, 4, 1, 2).setValues([['', d.charAt(0).toUpperCase() + d.slice(1).toLowerCase()]]);
    }
  });
  sh.getRange(2, 4, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('dd/MM/yyyy');
}

function migrarApoios_() {
  const sh = garantirAba_(ABAS.APOIOS, CABECALHOS.APOIOS);
  const linhas = lerLinhas_(sh, CABECALHOS.APOIOS.length);
  if (!linhas.length) return;
  const equipe = listarN2_();
  let mudou = false;
  const extras = linhas.map(function (r) {
    const atuais = r.slice(AP.N2_EMAIL);
    if (String(r[AP.STATUS]).trim()) return atuais;
    if (!String(r[AP.CONV]).trim() && !String(r[AP.MSG]).trim()) return atuais;
    mudou = true;
    const msg = limparTexto_(r[AP.MSG]);
    const n2 = identificarN2_(msg, equipe);
    // Sem informação de resposta: fica fora da fila e da meta, mas conta como apoio recebido.
    return [n2.email, n2.nome, lerInsatisfeito_(msg), STATUS_APOIO.HISTORICO, '', '', '', '', ''];
  });
  if (mudou) sh.getRange(2, AP.N2_EMAIL + 1, extras.length, extras[0].length).setValues(extras);
  const linhasFormat = Math.max(sh.getMaxRows() - 1, 1);
  sh.getRange(2, AP.DATA + 1, linhasFormat, 1).setNumberFormat('dd/MM/yyyy HH:mm');
  sh.getRange(2, AP.RESP_EM + 1, linhasFormat, 1).setNumberFormat('dd/MM/yyyy HH:mm');
}

function migrarAgenda_() {
  const sh = garantirAba_ForMigracao_(ABAS.AGENDA);
  const cab = sh.getRange(1, 1, 1, 6).getValues()[0].map(String);
  const formatoAntigo = cab[2] === 'Reunião' || cab[3] === 'Hora inicial';
  if (formatoAntigo) {
    const equipe = listarN2_();
    const novas = [];
    lerLinhas_(sh, 6).forEach(function (r) {
      const dia = paraData_(r[0]);
      const ini = horaEmMin_(r[3], null);
      const fim = horaEmMin_(r[4], null);
      if (!dia || ini === null || fim === null) return;
      const email = String(r[1]).trim().toLowerCase();
      const n2 = equipe.filter(function (n) { return n.email === email; })[0];
      novas.push([
        dia, email, n2 ? n2.nome : email,
        new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, ini),
        new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, fim),
        Number(r[5]) || Math.max(fim - ini, 0),
        ''
      ]);
    });
    sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), Math.max(sh.getLastColumn(), 7)).clearContent();
    garantirAba_(ABAS.AGENDA, CABECALHOS.AGENDA);
    reescreverDados_(sh, novas, CABECALHOS.AGENDA.length);
  } else {
    garantirAba_(ABAS.AGENDA, CABECALHOS.AGENDA);
  }
  formatarAgenda_(sh);
}

function migrarManuais_() {
  const sh = garantirAba_ForMigracao_(ABAS.MANUAIS);
  const cab = sh.getRange(1, 1, 1, 5).getValues()[0].map(String);
  const formatoAntigo = cab[0] === 'Data' && cab[3] === 'Tarefa';
  if (formatoAntigo) {
    const equipe = listarN2_();
    const novas = lerLinhas_(sh, 5)
      .filter(function (r) { return String(r[1]).trim() !== ''; })
      .map(function (r) {
        const nome = String(r[1]).trim();
        const n2 = equipe.filter(function (n) { return normalizar_(n.nome) === normalizar_(nome); })[0];
        return [
          Utilities.getUuid().slice(0, 8),
          paraData_(r[0]) || '',
          '',
          nome,
          n2 ? n2.email : '',
          n2 ? n2.time : String(r[2]).trim(),
          String(r[3]).trim() || 'Outro',
          '',
          Number(r[4]) || 0,
          '',
          'Importado da versão anterior'
        ];
      });
    sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), Math.max(sh.getLastColumn(), CABECALHOS.MANUAIS.length)).clearContent();
    garantirAba_(ABAS.MANUAIS, CABECALHOS.MANUAIS);
    reescreverDados_(sh, novas, CABECALHOS.MANUAIS.length);
  } else {
    garantirAba_(ABAS.MANUAIS, CABECALHOS.MANUAIS);
  }
  const linhas = Math.max(sh.getMaxRows() - 1, 1);
  sh.getRange(2, 2, linhas, 1).setNumberFormat('dd/MM/yyyy');
  sh.getRange(2, 3, linhas, 1).setNumberFormat('HH:mm');
  sh.getRange(2, 10, linhas, 1).setNumberFormat('dd/MM/yyyy HH:mm');
}

/** Pega a aba sem mexer no cabeçalho (para detectar o formato antigo antes). */
function garantirAba_ForMigracao_(nome) {
  const ss = planilha_();
  let sh = ss.getSheetByName(nome);
  if (!sh) sh = ss.insertSheet(nome);
  if (sh.getMaxColumns() < 11) sh.insertColumnsAfter(sh.getMaxColumns(), 11 - sh.getMaxColumns());
  return sh;
}

function instalarAcionadores_() {
  const nossos = ['extrairAgendaN2', 'extrairAgendaN2_LivreOcupado', 'calcularTemposRespostaN2', 'sincronizarAgendaHoje'];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (nossos.indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sincronizarAgendaHoje').timeBased().everyHours(1).create();
}
