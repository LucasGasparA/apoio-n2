/**
 * Lê o Livre/Ocupado do Google Agenda de cada N2 ativo e grava em Agenda_Automatica.
 * Requer o serviço avançado "Calendar" (já habilitado no projeto) e que a agenda
 * de cada N2 esteja compartilhada, no mínimo, com "ver apenas livre/ocupado".
 *
 * A sincronização é idempotente: as linhas do dia são apagadas e regravadas,
 * então rodar várias vezes no mesmo dia não duplica nada.
 */

/** Acionador de hora em hora. */
function sincronizarAgendaHoje() {
  const hoje = new Date();
  return sincronizarPeriodo_(hoje, hoje);
}

/** Rode manualmente para preencher o histórico do último mês. */
function sincronizarUltimos30Dias() {
  const hoje = new Date();
  return sincronizarPeriodo_(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 30), hoje);
}

function sincronizarPeriodo_(inicio, fim) {
  exigirEstrutura_();
  const equipe = listarN2_().filter(function (n) { return n.ativo && n.email; });
  const sh = garantirAba_(ABAS.AGENDA, CABECALHOS.AGENDA);
  const agora = new Date();
  const novas = [];
  const diasSincronizados = {};
  const erros = {};

  const dia = paraData_(inicio);
  const ultimo = paraData_(fim);
  while (dia <= ultimo) {
    const d0 = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate());
    const d1 = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate() + 1);
    diasSincronizados[chaveDia_(d0)] = true;

    if (equipe.length) {
      const resposta = Calendar.Freebusy.query({
        timeMin: d0.toISOString(),
        timeMax: d1.toISOString(),
        timeZone: fuso_(),
        items: equipe.map(function (n) { return { id: n.email }; })
      });
      equipe.forEach(function (n) {
        const cal = resposta.calendars && resposta.calendars[n.email];
        if (!cal) { erros[n.email] = 'sem resposta da agenda'; return; }
        if (cal.errors && cal.errors.length) {
          erros[n.email] = cal.errors.map(function (x) { return x.reason; }).join(', ');
          return;
        }
        mesclarBlocos_((cal.busy || []).map(function (b) {
          return { ini: new Date(b.start), fim: new Date(b.end) };
        })).forEach(function (b) {
          const ini = b.ini < d0 ? d0 : b.ini;
          const fimB = b.fim > d1 ? d1 : b.fim;
          if (fimB <= ini) return;
          novas.push([d0, n.email, n.nome, ini, fimB, Math.round((fimB - ini) / 60000), agora]);
        });
      });
    }
    dia.setDate(dia.getDate() + 1);
  }

  const n = CABECALHOS.AGENDA.length;
  const manter = lerLinhas_(sh, n).filter(function (r) {
    const d = paraData_(r[0]);
    return d && !diasSincronizados[chaveDia_(d)];
  });
  const todas = manter.concat(novas).sort(function (a, b) { return a[3] - b[3]; });
  reescreverDados_(sh, todas, n);
  formatarAgenda_(sh);

  PropertiesService.getScriptProperties().setProperty('ULTIMA_SINC_AGENDA', JSON.stringify({
    quando: agora.getTime(),
    erros: erros
  }));
  return { blocos: novas.length, erros: erros };
}

function mesclarBlocos_(blocos) {
  const ordenados = blocos.slice().sort(function (a, b) { return a.ini - b.ini; });
  const saida = [];
  ordenados.forEach(function (b) {
    const ultimo = saida[saida.length - 1];
    if (ultimo && b.ini <= ultimo.fim) {
      if (b.fim > ultimo.fim) ultimo.fim = b.fim;
    } else {
      saida.push({ ini: b.ini, fim: b.fim });
    }
  });
  return saida;
}

function formatarAgenda_(sh) {
  const linhas = Math.max(sh.getMaxRows() - 1, 1);
  sh.getRange(2, 1, linhas, 1).setNumberFormat('dd/MM/yyyy');
  sh.getRange(2, 4, linhas, 2).setNumberFormat('HH:mm');
  sh.getRange(2, 7, linhas, 1).setNumberFormat('dd/MM/yyyy HH:mm');
}
