/**
 * Tarefas registradas manualmente pelo painel (aba Lancamentos_Manuais).
 */

function registrarTarefa(d) {
  exigirEstrutura_();
  exigirPermissao_();
  d = d || {};
  const n2 = listarN2_().filter(function (n) { return n.email === String(d.email || '').toLowerCase(); })[0];
  if (!n2) throw new Error('Escolha um N2 da lista.');

  const data = paraData_(d.data);
  if (!data) throw new Error('Informe a data da tarefa.');

  const duracao = Math.round(Number(d.duracao));
  if (!(duracao > 0 && duracao <= 720)) throw new Error('Informe a duração em minutos, entre 1 e 720.');

  let inicio = '';
  if (d.inicio) {
    const min = horaEmMin_(d.inicio, null);
    if (min === null) throw new Error('Informe o horário de início no formato HH:mm, ou deixe em branco.');
    inicio = new Date(data.getFullYear(), data.getMonth(), data.getDate(), 0, min);
  }

  const categoria = String(d.categoria || '').trim() || 'Outro';
  const descricao = String(d.descricao || '').trim().slice(0, 500);
  const id = Utilities.getUuid().slice(0, 8);

  const trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    const sh = garantirAba_(ABAS.MANUAIS, CABECALHOS.MANUAIS);
    escreverLinhas_(sh, [[id, data, inicio, n2.nome, n2.email, n2.time, categoria, descricao, duracao, new Date(), usuarioAtual_()]]);
  } finally {
    trava.releaseLock();
  }
  return { id: id, mensagem: 'Tarefa registrada.' };
}

function excluirTarefa(id) {
  exigirEstrutura_();
  exigirPermissao_();
  const trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try {
    const sh = garantirAba_(ABAS.MANUAIS, CABECALHOS.MANUAIS);
    const linhas = encontrarLinhas_(sh, 1, String(id || ''));
    if (!linhas.length) throw new Error('Esta tarefa não existe mais. Atualize o painel.');
    sh.deleteRow(linhas[0]);
  } finally {
    trava.releaseLock();
  }
  return 'Tarefa excluída.';
}
