/**
 * Página web (doGet) e dados que o painel consome.
 * O painel recebe os eventos "crus" do período e faz os cálculos no navegador,
 * o que permite trocar dia, período e filtro sem nova ida ao servidor.
 */

function doGet(e) {
  // Tela de pedidos de apoio interno: <url do app>?view=apoio
  if (e && e.parameter && e.parameter.view === 'apoio') {
    return HtmlService.createHtmlOutputFromFile('SolicitarApoio')
      .setTitle('Apoio Interno N2')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Carga N2')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * @param {string} inicioISO aaaa-mm-dd
 * @param {string} fimISO    aaaa-mm-dd (inclusivo)
 */
function getPainel(inicioISO, fimISO) {
  exigirEstrutura_();
  const p = parametros_();
  const ss = planilha_();
  const hoje = paraData_(new Date());
  const ini = paraData_(inicioISO) || new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 30);
  const ultimoDia = paraData_(fimISO) || hoje;
  const fim = new Date(ultimoDia.getFullYear(), ultimoDia.getMonth(), ultimoDia.getDate() + 1);
  const inicioFila = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 30);
  const ms = function (d) { return d instanceof Date && !isNaN(d.getTime()) ? d.getTime() : null; };
  const num = function (v) { return v === '' || v === null || isNaN(Number(v)) ? null : Number(v); };

  const apoios = [];
  lerLinhas_(ss.getSheetByName(ABAS.APOIOS), CABECALHOS.APOIOS.length).forEach(function (r, i) {
    const criado = r[AP.DATA];
    if (!(criado instanceof Date)) return;
    const status = String(r[AP.STATUS]).trim() || STATUS_APOIO.HISTORICO;
    const noPeriodo = criado >= ini && criado < fim;
    const naFila = status === STATUS_APOIO.AGUARDANDO && criado >= inicioFila;
    if (!noPeriodo && !naFila) return;
    apoios.push({
      linha: i + 2,
      id: String(r[AP.INTER]),
      url: String(r[AP.URL]),
      n2: String(r[AP.N2_EMAIL]).trim().toLowerCase(),
      n2Nome: String(r[AP.N2_NOME]),
      cliente: String(r[AP.CLIENTE]),
      solicitante: String(r[AP.NOME_AG]),
      grupo: String(r[AP.GRUPO]),
      criado: criado.getTime(),
      status: status,
      respondido: ms(r[AP.RESP_EM]),
      por: String(r[AP.RESP_POR]),
      corrido: num(r[AP.T_RESP]),
      util: num(r[AP.T_UTIL]),
      insatisfeito: String(r[AP.INSAT]) === 'Sim',
      resumo: resumoApoio_(r[AP.MSG])
    });
  });

  const agenda = [];
  lerLinhas_(ss.getSheetByName(ABAS.AGENDA), CABECALHOS.AGENDA.length).forEach(function (r) {
    const a = r[3], b = r[4];
    if (!(a instanceof Date) || !(b instanceof Date) || a < ini || a >= fim) return;
    agenda.push({ n2: String(r[1]).trim().toLowerCase(), ini: a.getTime(), fim: b.getTime() });
  });

  const manuais = [];
  lerLinhas_(ss.getSheetByName(ABAS.MANUAIS), CABECALHOS.MANUAIS.length).forEach(function (r) {
    const data = paraData_(r[1]);
    if (!data || data < ini || data >= fim) return;
    manuais.push({
      id: String(r[0]),
      data: data.getTime(),
      inicio: ms(r[2]),
      nome: String(r[3]),
      n2: String(r[4]).trim().toLowerCase(),
      categoria: String(r[6]) || 'Outro',
      descricao: String(r[7]),
      duracao: Number(r[8]) || 0,
      por: String(r[10])
    });
  });

  const sinc = PropertiesService.getScriptProperties().getProperty('ULTIMA_SINC_AGENDA');
  return {
    geradoEm: Date.now(),
    inicio: ini.getTime(),
    fim: ultimoDia.getTime(),
    params: {
      expInicio: p.expInicio, expFim: p.expFim, diasUteis: p.diasUteis, metaMin: p.metaMin,
      minPorApoio: p.minPorApoio, capacidade: p.capacidade, categorias: p.categorias
    },
    equipe: listarEquipe(),
    apoios: apoios,
    agenda: agenda,
    manuais: manuais,
    agendaSinc: sinc ? JSON.parse(sinc) : null,
    usuario: usuarioAtual_()
  };
}

/** Plano B para quando a resposta acontece fora do Freshchat (ex.: Discord). */
function marcarApoioRespondido(linha, id) {
  exigirEstrutura_();
  exigirPermissao_();
  const trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    const sh = planilha_().getSheetByName(ABAS.APOIOS);
    let l = Number(linha);
    const confere = function (n) {
      return n >= 2 && n <= sh.getLastRow() && String(sh.getRange(n, AP.INTER + 1).getValue()) === String(id || '');
    };
    if (!confere(l)) {
      l = id ? encontrarLinhas_(sh, AP.INTER + 1, String(id))[0] : null;
      if (!l) throw new Error('Não encontrei este apoio na planilha. Atualize o painel e tente de novo.');
    }
    const r = sh.getRange(l, 1, 1, CABECALHOS.APOIOS.length).getValues()[0];
    if (r[AP.STATUS] === STATUS_APOIO.RESPONDIDO) return 'Este apoio já estava respondido.';
    if (!(r[AP.DATA] instanceof Date)) throw new Error('Este apoio está sem data de pedido na planilha.');
    marcarRespondido_(sh, l, r[AP.DATA], new Date(), (usuarioAtual_() || 'Painel') + ' (manual)');
    return 'Apoio marcado como respondido.';
  } finally {
    trava.releaseLock();
  }
}
