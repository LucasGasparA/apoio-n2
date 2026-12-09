/**
 * CARGA N2
 * Mede o trabalho dos N2 a partir de três fontes:
 *   1. Apoios do Freshchat: pedido e resposta, recebidos pelo webhook (Cloudflare Worker)
 *   2. Google Agenda: blocos ocupados de cada N2
 *   3. Tarefas registradas manualmente no painelS
 *
 * Este arquivo concentra nomes de abas, cabeçalhos, parâmetros e utilitários.
 */

const VERSAO_ESTRUTURA = '2';

const ABAS = {
  CADASTROS: 'Cadastros_N2',
  APOIOS: 'Apoios_Freshchat',
  RESPOSTAS: 'Respostas_Freshchat',
  AGENDA: 'Agenda_Automatica',
  MANUAIS: 'Lancamentos_Manuais',
  PARAMETROS: 'Parametros'
};

const CABECALHOS = {
  CADASTROS: ['Nome N2', 'Time', 'Email', 'Data de Cadastro', 'Status', 'Capacidade (min/dia)', 'Apelido no apoio'],
  APOIOS: ['URL Conversa', 'Conversation ID', 'ID Interação', 'Mensagem', 'Email Agente', 'Nome Cliente', 'Grupo', 'Nome Agente', 'Data/Hora',
    'N2 Email', 'N2 Nome', 'Cliente Insatisfeito', 'Status', 'Respondido Em', 'Respondido Por', 'Tempo Resposta (min)', 'Tempo Útil (min)', 'Dentro da Meta'],
  RESPOSTAS: ['URL Conversa', 'Conversation ID', 'ID Interação', 'Mensagem', 'Email Agente', 'Nome Cliente', 'Grupo', 'Nome Agente', 'Data/Hora',
    'Data/Hora Apoio', 'Tempo de Resposta (Minutos)', 'Linha do Apoio'],
  AGENDA: ['Data', 'Email N2', 'Nome N2', 'Início', 'Fim', 'Duração (min)', 'Atualizado em'],
  MANUAIS: ['ID', 'Data', 'Início', 'Nome N2', 'Email N2', 'Time', 'Categoria', 'Descrição', 'Duração (min)', 'Registrado em', 'Registrado por'],
  PARAMETROS: ['Parâmetro', 'Valor', 'Para que serve']
};

// Posição (base 0) de cada coluna na aba de apoios
const AP = {
  URL: 0, CONV: 1, INTER: 2, MSG: 3, EMAIL_AG: 4, CLIENTE: 5, GRUPO: 6, NOME_AG: 7, DATA: 8,
  N2_EMAIL: 9, N2_NOME: 10, INSAT: 11, STATUS: 12, RESP_EM: 13, RESP_POR: 14, T_RESP: 15, T_UTIL: 16, META: 17
};

const STATUS_APOIO = {
  AGUARDANDO: 'Aguardando',
  RESPONDIDO: 'Respondido',
  HISTORICO: 'Sem registro' // apoios anteriores à versão 2, sem informação de resposta
};

const PARAMETROS_PADRAO = [
  ['Início do expediente', '08:00', 'Hora em que o expediente dos N2 começa (HH:mm).'],
  ['Fim do expediente', '18:00', 'Hora em que o expediente termina (HH:mm).'],
  ['Dias úteis', '1,2,3,4,5', 'Dias trabalhados: 0 = domingo, 1 = segunda, ..., 6 = sábado.'],
  ['Meta de resposta (min)', '30', 'Tempo útil máximo para responder um apoio.'],
  ['Minutos estimados por apoio', '10', 'Esforço médio de um apoio, usado no cálculo de ocupação.'],
  ['Capacidade padrão (min/dia)', '480', 'Minutos disponíveis por dia quando o cadastro do N2 não define outro valor.'],
  ['Categorias de tarefa', 'Contatos FBE, Contatos NPS, Outline, Desenvolvimento, Apadrinhamento, Treinamento, Reunião interna, Outro', 'Opções do formulário de tarefas, separadas por vírgula.'],
  ['Domínio de e-mail', 'nextfit.com.br', 'Usado para achar o e-mail do N2 dentro da mensagem de apoio.'],
  ['Restringir edição ao domínio', 'Não', 'Sim = só contas do domínio acima podem registrar tarefas, editar a equipe ou marcar apoios.']
];

// ---------------------------------------------------------------------------
// Parâmetros
// ---------------------------------------------------------------------------

let _parametros = null;

function parametros_() {
  if (_parametros) return _parametros;
  const mapa = {};
  PARAMETROS_PADRAO.forEach(function (p) { mapa[p[0]] = p[1]; });
  const sh = planilha_().getSheetByName(ABAS.PARAMETROS);
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
      const chave = String(r[0]).trim();
      if (chave && r[1] !== '' && r[1] !== null) mapa[chave] = r[1];
    });
  }
  _parametros = {
    expInicio: horaEmMin_(mapa['Início do expediente'], 480),
    expFim: horaEmMin_(mapa['Fim do expediente'], 1080),
    diasUteis: String(mapa['Dias úteis']).split(',')
      .map(function (s) { return parseInt(s, 10); })
      .filter(function (n) { return n >= 0 && n <= 6; }),
    metaMin: Number(mapa['Meta de resposta (min)']) || 30,
    minPorApoio: Number(mapa['Minutos estimados por apoio']) || 0,
    capacidade: Number(mapa['Capacidade padrão (min/dia)']) || 480,
    categorias: String(mapa['Categorias de tarefa']).split(',')
      .map(function (s) { return s.trim(); })
      .filter(String),
    dominio: String(mapa['Domínio de e-mail']).trim().toLowerCase().replace(/^@/, ''),
    restringir: /^s/i.test(String(mapa['Restringir edição ao domínio']).trim())
  };
  if (_parametros.expFim <= _parametros.expInicio) _parametros.expFim = _parametros.expInicio + 600;
  return _parametros;
}

// ---------------------------------------------------------------------------
// Planilha
// ---------------------------------------------------------------------------

function planilha_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

/** Garante que a aba existe e que a linha 1 tem o cabeçalho esperado. */
function garantirAba_(nome, cabecalho) {
  const ss = planilha_();
  let sh = ss.getSheetByName(nome);
  if (!sh) sh = ss.insertSheet(nome);
  if (sh.getMaxColumns() < cabecalho.length) {
    sh.insertColumnsAfter(sh.getMaxColumns(), cabecalho.length - sh.getMaxColumns());
  }
  const atual = sh.getRange(1, 1, 1, cabecalho.length).getValues()[0];
  const igual = cabecalho.every(function (c, i) { return String(atual[i]).trim() === c; });
  if (!igual) {
    sh.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho])
      .setFontWeight('bold').setBackground('#eef1f6');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Linhas de dados (a partir da linha 2) com nCols colunas. */
function lerLinhas_(sh, nCols) {
  if (!sh) return [];
  const ultima = sh.getLastRow();
  if (ultima < 2) return [];
  return sh.getRange(2, 1, ultima - 1, nCols).getValues();
}

/** Primeira linha livre olhando só a coluna A (ignora fórmulas em outras colunas). */
function proximaLinha_(sh) {
  const ultima = sh.getLastRow();
  if (ultima < 2) return 2;
  const colA = sh.getRange(1, 1, ultima, 1).getValues();
  for (let i = colA.length - 1; i >= 1; i--) {
    if (colA[i][0] !== '' && colA[i][0] !== null) return i + 2;
  }
  return 2;
}

function escreverLinhas_(sh, linhas) {
  if (!linhas.length) return;
  const inicio = proximaLinha_(sh);
  const fim = inicio + linhas.length - 1;
  if (fim > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), fim - sh.getMaxRows());
  const n = linhas[0].length;
  if (n > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), n - sh.getMaxColumns());
  sh.getRange(inicio, 1, linhas.length, n).setValues(linhas.map(function (l) { return l.map(protegerTexto_); }));
}

/** Reescreve todas as linhas de dados de uma aba. */
function reescreverDados_(sh, linhas, nCols) {
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(nCols, sh.getLastColumn())).clearContent();
  if (!linhas.length) return;
  const fim = linhas.length + 1;
  if (fim > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), fim - sh.getMaxRows());
  sh.getRange(2, 1, linhas.length, nCols).setValues(linhas);
}

/** Números das linhas (base 1) cuja coluna `coluna` é exatamente `valor`. */
function encontrarLinhas_(sh, coluna, valor) {
  const ultima = sh.getLastRow();
  if (ultima < 2 || valor === '' || valor === null || valor === undefined) return [];
  return sh.getRange(2, coluna, ultima - 1, 1)
    .createTextFinder(String(valor)).matchEntireCell(true).findAll()
    .map(function (r) { return r.getRow(); });
}

/** Evita que um texto vindo do Freshchat seja interpretado como fórmula. */
function protegerTexto_(v) {
  return (typeof v === 'string' && /^[=+]/.test(v)) ? "'" + v : v;
}

// ---------------------------------------------------------------------------
// Datas e horas
// ---------------------------------------------------------------------------

function fuso_() {
  return Session.getScriptTimeZone();
}

/** "08:00", "8h", "8h30" ou uma célula de hora -> minutos desde 00:00. */
function horaEmMin_(v, padrao) {
  if (v instanceof Date) v = Utilities.formatDate(v, planilha_().getSpreadsheetTimeZone(), 'HH:mm');
  const m = String(v === null || v === undefined ? '' : v).trim().match(/^(\d{1,2})(?:[:h](\d{2})?)?$/i);
  if (!m) return padrao;
  const h = Number(m[1]);
  const mi = Number(m[2] || 0);
  if (h > 23 || mi > 59) return padrao;
  return h * 60 + mi;
}

/** Date, "aaaa-mm-dd" ou "dd/mm/aaaa" -> Date à meia-noite (ou null). */
function paraData_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? null : new Date(v.getFullYear(), v.getMonth(), v.getDate());
  const s = String(v === null || v === undefined ? '' : v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return null;
}

function chaveDia_(d) {
  return d ? Utilities.formatDate(d, fuso_(), 'yyyy-MM-dd') : '';
}

/** Minutos dentro do expediente entre duas datas (desconta noites e fins de semana). */
function minutosUteis_(ini, fim, p) {
  if (!(ini instanceof Date) || !(fim instanceof Date) || fim <= ini) return 0;
  let total = 0;
  const dia = new Date(ini.getFullYear(), ini.getMonth(), ini.getDate());
  while (dia <= fim) {
    if (p.diasUteis.indexOf(dia.getDay()) !== -1) {
      const a = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, p.expInicio);
      const b = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, p.expFim);
      const s = ini > a ? ini : a;
      const e = fim < b ? fim : b;
      if (e > s) total += (e - s) / 60000;
    }
    dia.setDate(dia.getDate() + 1);
  }
  return Math.round(total);
}

// ---------------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------------

/** Converte o HTML que vem do Freshchat em texto simples. */
function limparTexto_(v) {
  return String(v === null || v === undefined ? '' : v)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\r/g, '')
    .replace(/[ \t\u00a0]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizar_(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
}

function primeiroNome_(nome) {
  return String(nome || '').trim().split(/\s+/)[0] || '';
}

// ---------------------------------------------------------------------------
// Usuário e permissões
// ---------------------------------------------------------------------------

function usuarioAtual_() {
  try {
    return Session.getActiveUser().getEmail() || '';
  } catch (e) {
    return '';
  }
}

function exigirPermissao_() {
  const p = parametros_();
  if (!p.restringir) return;
  const email = usuarioAtual_().toLowerCase();
  if (!email || email.slice(-(p.dominio.length + 1)) !== '@' + p.dominio) {
    throw new Error('Somente contas @' + p.dominio + ' podem alterar dados neste painel.');
  }
}

function exigirEstrutura_() {
  if (PropertiesService.getScriptProperties().getProperty('VERSAO_ESTRUTURA') !== VERSAO_ESTRUTURA) {
    throw new Error('A planilha ainda está na estrutura antiga. Rode a função configurarProjeto() uma vez no editor do Apps Script.');
  }
}
