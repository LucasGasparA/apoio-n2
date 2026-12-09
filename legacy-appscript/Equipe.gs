/**
 * Cadastro dos N2 (aba Cadastros_N2). O e-mail é a chave de cada pessoa.
 */

function listarN2_() {
  const sh = garantirAba_(ABAS.CADASTROS, CABECALHOS.CADASTROS);
  const p = parametros_();
  return lerLinhas_(sh, CABECALHOS.CADASTROS.length)
    .map(function (r, i) {
      const capSalva = r[5] === '' || r[5] === null ? '' : Number(r[5]);
      const apelidoSalvo = String(r[6] || '').trim();
      return {
        linha: i + 2,
        nome: String(r[0]).trim(),
        time: String(r[1]).trim(),
        email: String(r[2]).trim().toLowerCase(),
        desde: r[3] instanceof Date ? r[3].getTime() : null,
        ativo: String(r[4]).trim().toLowerCase() !== 'inativo',
        capacidade: capSalva || p.capacidade,
        capacidadeSalva: capSalva,
        apelido: apelidoSalvo || primeiroNome_(r[0]).toUpperCase(),
        apelidoSalvo: apelidoSalvo
      };
    })
    .filter(function (n) { return n.nome || n.email; });
}

/** Lista da equipe para o painel (sem informações internas da planilha). */
function listarEquipe() {
  exigirEstrutura_();
  return listarN2_().map(function (n) {
    return {
      email: n.email, nome: n.nome, time: n.time, ativo: n.ativo, desde: n.desde,
      capacidade: n.capacidade, capacidadeSalva: n.capacidadeSalva, apelido: n.apelidoSalvo
    };
  });
}

function salvarN2(d) {
  exigirEstrutura_();
  exigirPermissao_();
  d = d || {};
  const nome = String(d.nome || '').trim();
  const time = String(d.time || '').trim();
  const email = String(d.email || '').trim().toLowerCase();
  const original = String(d.emailOriginal || '').trim().toLowerCase();
  const apelido = String(d.apelido || '').trim().toUpperCase();
  let cap = '';
  if (d.capacidade !== '' && d.capacidade !== null && d.capacidade !== undefined) {
    cap = Math.round(Number(d.capacidade));
    if (!(cap > 0 && cap <= 1440)) throw new Error('A capacidade diária deve ficar entre 1 e 1440 minutos.');
  }
  if (!nome) throw new Error('Informe o nome do N2.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Informe um e-mail válido.');

  const trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    const sh = planilha_().getSheetByName(ABAS.CADASTROS);
    const equipe = listarN2_();
    const existente = equipe.filter(function (n) { return n.email === (original || email); })[0];
    const conflito = equipe.filter(function (n) { return n.email === email && n !== existente; })[0];
    if (conflito) throw new Error('Já existe um N2 cadastrado com este e-mail.');

    if (existente) {
      sh.getRange(existente.linha, 1, 1, 3).setValues([[nome, time, email]]);
      sh.getRange(existente.linha, 6, 1, 2).setValues([[cap, apelido]]);
      return 'Cadastro atualizado.';
    }
    escreverLinhas_(sh, [[nome, time, email, new Date(), 'Ativo', cap, apelido]]);
    return 'N2 cadastrado.';
  } finally {
    trava.releaseLock();
  }
}

function alterarStatusN2(email, ativo) {
  exigirEstrutura_();
  exigirPermissao_();
  const alvo = listarN2_().filter(function (n) { return n.email === String(email || '').toLowerCase(); })[0];
  if (!alvo) throw new Error('Não encontrei este N2. Atualize o painel e tente de novo.');
  planilha_().getSheetByName(ABAS.CADASTROS).getRange(alvo.linha, 5).setValue(ativo ? 'Ativo' : 'Inativo');
  return ativo ? 'N2 reativado.' : 'N2 inativado.';
}
