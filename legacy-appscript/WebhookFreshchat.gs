/**
 * Recebe os eventos do Freshchat enviados pelo Cloudflare Worker.
 *   POST <url do app>?tipo=apoio     -> novo pedido de apoio
 *   POST <url do app>?tipo=resposta  -> resposta na conversa (qualquer tipo diferente de "apoio")
 * Corpo: { "dados": { url_conversa, id_conversa, id_interacao, mensagem, email_agente, nome_cliente, grupo, nome_agente } }
 *
 * Mudanças em relação à versão anterior:
 *   - descobre para qual N2 o apoio foi pedido (e-mail na mensagem ou "@APOIO NOME")
 *   - ignora eventos repetidos (mesmo ID de interação)
 *   - ao chegar uma resposta, fecha o apoio em aberto da mesma conversa e calcula o tempo na hora
 *   - trava de concorrência para dois eventos simultâneos não gravarem na mesma linha
 */

function doPost(e) {
  const trava = LockService.getScriptLock();
  if (!trava.tryLock(25000)) return respostaTexto_('Erro: planilha ocupada, tente novamente.');
  try {
    const tipo = String((e && e.parameter && e.parameter.tipo) || '').trim().toLowerCase();
    const corpo = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const dados = corpo.dados || corpo;
    const agora = new Date();
    const resultado = tipo === 'apoio' ? registrarApoio_(dados, agora) : registrarResposta_(dados, agora);
    if (tipo !== 'apoio') espelharRespostaPainelNovo_(corpo);
    return respostaTexto_('Ok: ' + resultado);
  } catch (erro) {
    console.error('Webhook Freshchat: ' + erro + (erro && erro.stack ? '\n' + erro.stack : ''));
    return respostaTexto_('Erro: ' + erro);
  } finally {
    trava.releaseLock();
  }
}

/**
 * Periodo de comparacao com o painel novo (Railway): repassa a resposta ao Cloudflare Worker,
 * que encaminha so para o painel novo. Erro aqui nao afeta a planilha. Remover quando a planilha for desligada.
 */
function espelharRespostaPainelNovo_(corpo) {
  try {
    UrlFetchApp.fetch('https://freshchat-webhookn2apoio.marcos-borges.workers.dev/?tipo=resposta', {
      method: 'post', contentType: 'application/json', payload: JSON.stringify(corpo), muteHttpExceptions: true
    });
  } catch (erro) {
    console.error('Painel novo: ' + erro);
  }
}

function respostaTexto_(texto) {
  return ContentService.createTextOutput(texto).setMimeType(ContentService.MimeType.TEXT);
}

function registrarApoio_(d, agora) {
  const sh = garantirAba_(ABAS.APOIOS, CABECALHOS.APOIOS);
  const idInter = String(d.id_interacao || '').trim();
  if (idInter && encontrarLinhas_(sh, AP.INTER + 1, idInter).length) return 'apoio repetido ignorado';

  const msg = limparTexto_(d.mensagem);
  const n2 = identificarN2_(msg, listarN2_());
  escreverLinhas_(sh, [[
    String(d.url_conversa || ''),
    String(d.id_conversa || '').trim(),
    idInter,
    msg,
    String(d.email_agente || '').trim().toLowerCase(),
    String(d.nome_cliente || ''),
    String(d.grupo || ''),
    String(d.nome_agente || ''),
    agora,
    n2.email,
    n2.nome,
    lerInsatisfeito_(msg),
    STATUS_APOIO.AGUARDANDO,
    '', '', '', '', ''
  ]]);
  return 'apoio registrado' + (n2.nome ? ' para ' + n2.nome : ' (N2 não identificado)');
}

function registrarResposta_(d, agora) {
  const shR = garantirAba_(ABAS.RESPOSTAS, CABECALHOS.RESPOSTAS);
  const idInter = String(d.id_interacao || '').trim();
  if (idInter && encontrarLinhas_(shR, 3, idInter).length) return 'resposta repetida ignorada';

  const conv = String(d.id_conversa || '').trim();
  const quem = String(d.nome_agente || d.email_agente || '').trim();
  const vinculo = conv ? fecharApoioDaConversa_(conv, agora, quem) : null;

  escreverLinhas_(shR, [[
    String(d.url_conversa || ''),
    conv,
    idInter,
    limparTexto_(d.mensagem),
    String(d.email_agente || '').trim().toLowerCase(),
    String(d.nome_cliente || ''),
    String(d.grupo || ''),
    String(d.nome_agente || ''),
    agora,
    vinculo ? new Date(vinculo.criado) : '',
    vinculo ? vinculo.corridos : '',
    vinculo ? vinculo.linha : ''
  ]]);
  return vinculo ? 'resposta vinculada ao apoio da linha ' + vinculo.linha : 'resposta sem apoio em aberto';
}

/** Fecha o apoio mais antigo ainda aguardando resposta nesta conversa. */
function fecharApoioDaConversa_(conv, quando, quem) {
  const sh = garantirAba_(ABAS.APOIOS, CABECALHOS.APOIOS);
  let alvo = null;
  encontrarLinhas_(sh, AP.CONV + 1, conv).forEach(function (l) {
    const r = sh.getRange(l, 1, 1, CABECALHOS.APOIOS.length).getValues()[0];
    const criado = r[AP.DATA];
    if (r[AP.STATUS] !== STATUS_APOIO.AGUARDANDO || !(criado instanceof Date) || criado > quando) return;
    if (!alvo || criado < alvo.criado) alvo = { linha: l, criado: criado };
  });
  return alvo ? marcarRespondido_(sh, alvo.linha, alvo.criado, quando, quem) : null;
}

function marcarRespondido_(sh, linha, criado, quando, quem) {
  const p = parametros_();
  const corridos = Math.max(0, Math.round((quando - criado) / 60000));
  const uteis = minutosUteis_(criado, quando, p);
  sh.getRange(linha, AP.STATUS + 1, 1, 6).setValues([[
    STATUS_APOIO.RESPONDIDO, quando, quem, corridos, uteis, uteis <= p.metaMin ? 'Sim' : 'Não'
  ]]);
  return { linha: linha, criado: criado.getTime(), corridos: corridos, uteis: uteis };
}

/**
 * Descobre o N2 de destino do apoio. Ordem de tentativa:
 *   1. "Email: fulano@dominio" na mensagem
 *   2. qualquer e-mail cadastrado que apareça na mensagem
 *   3. a marcação "@APOIO NOME" comparada ao apelido ou primeiro nome do cadastro
 */
function identificarN2_(texto, equipe) {
  const t = String(texto || '');
  const p = parametros_();
  const porEmail = function (email) {
    return equipe.filter(function (n) { return n.email === email; })[0];
  };

  const rotulo = t.match(/e-?mail\s*:\s*([^\s<>&,;]+@[^\s<>&,;]+)/i);
  if (rotulo) {
    const n = porEmail(rotulo[1].toLowerCase());
    if (n) return { email: n.email, nome: n.nome };
  }

  const dominio = p.dominio.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const emails = (t.match(new RegExp('[a-z0-9._%+-]+@' + dominio, 'gi')) || [])
    .map(function (e) { return e.toLowerCase(); });
  for (let i = 0; i < emails.length; i++) {
    const n = porEmail(emails[i]);
    if (n) return { email: n.email, nome: n.nome };
  }

  const marca = t.match(/@apoio\s+([^\s<>&@]+)/i);
  if (marca) {
    const tag = normalizar_(marca[1]);
    const n = equipe.filter(function (x) {
      return normalizar_(x.apelido) === tag || normalizar_(primeiroNome_(x.nome)) === tag;
    })[0];
    if (n) return { email: n.email, nome: n.nome };
  }

  if (rotulo) return { email: rotulo[1].toLowerCase(), nome: '' };
  return { email: '', nome: '' };
}

function lerInsatisfeito_(texto) {
  const m = String(texto || '').match(/insatisfeito\s*:\s*([a-zà-ú]+)/i);
  if (!m) return '';
  if (/^s/i.test(m[1])) return 'Sim';
  if (/^n/i.test(m[1])) return 'Não';
  return '';
}

/** Descrição completa do apoio, sem o cabeçalho padrão do formulário (mantém as quebras de linha). */
function resumoApoio_(msg) {
  let t = limparTexto_(msg);
  const i = t.search(/descri[cç][aã]o\s*:/i);
  if (i >= 0) t = t.slice(i).replace(/^descri[cç][aã]o\s*:\s*/i, '');
  return t.replace(/cliente\s+insatisfeito\s*:[\s\S]*$/i, '')
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
