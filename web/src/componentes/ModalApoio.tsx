import { useState } from 'react';
import { useCtx } from '../contexto';
import { BotaoFechar, Dialogo } from './Dialogo';
import { Icone } from './Icone';
import { api } from '../api';
import { deISO, fmtMin, hhmm, mensagemErro } from '../util';

export function ModalApoio({ linha, onFechar }: { linha: number | null; onFechar: () => void }) {
  const { dados: D } = useCtx();
  const a = linha !== null ? D.apoios.find(x => x.linha === linha) : undefined;
  return (
    <Dialogo aberto={!!a} onFechar={onFechar} className="modal" labelledBy="dlg-apoio-titulo">
      {a && <Corpo linha={a.linha} onFechar={onFechar} />}
    </Dialogo>
  );
}

function Corpo({ linha, onFechar }: { linha: number; onFechar: () => void }) {
  const { dados: D, avisar, recarregar } = useCtx();
  const [enviando, setEnviando] = useState(false);
  const a = D.apoios.find(x => x.linha === linha)!;
  const est = D.estadoApoio(a, Date.now());
  const situacao = a.status === 'Respondido'
    ? `Respondido às ${hhmm(a.respondido!)}${a.por ? ` por ${a.por}` : ''}, ${fmtMin(a.util)} úteis (${fmtMin(a.corrido)} corridos)`
    : a.status === 'Aguardando' ? `Aguardando há ${fmtMin(est.espera)} úteis` : 'Sem registro de resposta';

  const responder = async () => {
    setEnviando(true);
    try {
      avisar((await api.responderApoio(a.linha)).mensagem);
      onFechar();
      await recarregar();
    } catch (e) {
      avisar(mensagemErro(e), true);
      setEnviando(false);
    }
  };

  return (
    <>
      <div className="modal-cab"><h2 id="dlg-apoio-titulo">{a.cliente || 'Apoio'}</h2><BotaoFechar onClick={onFechar} /></div>
      <div className="modal-corpo detalhe">
        <dl>
          <dt>Pedido por</dt><dd>{a.solicitante || 'Não informado'}{a.grupo && <><br /><span className="t-suave">{a.grupo}</span></>}</dd>
          <dt>Para</dt><dd>{a.n2 ? D.nomeDe(a.n2) : 'N2 não identificado'}</dd>
          <dt>Pedido em</dt><dd>{deISO(a.dia).toLocaleDateString('pt-BR')} às {hhmm(a.criado)}</dd>
          <dt>Situação</dt><dd className={est.classe === 'espera-atraso' || est.classe === 'atraso' ? 't-alerta' : ''}>{situacao}</dd>
          {a.insatisfeito && <><dt>Cliente</dt><dd className="t-alerta">Insatisfeito</dd></>}
        </dl>
        {a.resumo && <div className="texto">{a.resumo}</div>}
        <div className="acoes">
          {a.url && /^https?:\/\//i.test(a.url) && (
            <a className="btn" href={a.url} target="_blank" rel="noopener noreferrer"><Icone nome="externo" />Abrir no Freshchat</a>
          )}
          {a.status === 'Aguardando' && <button className="btn primario" type="button" disabled={enviando} onClick={responder}>Marcar como respondido</button>}
        </div>
      </div>
    </>
  );
}
