import { useEffect, useRef, useState } from 'react';
import { useCtx } from '../contexto';
import { chaveCor, TIMES } from '../dados';
import { BotaoFechar, Dialogo } from './Dialogo';
import { Select } from './Select';
import { api } from '../api';
import { fmtMin, iniciais, mensagemErro, normalizar, primeiroNome } from '../util';

/** email === null: fechada; '' : novo N2; e-mail: edição. */
export function GavetaN2({ email, onFechar }: { email: string | null; onFechar: () => void }) {
  return (
    <Dialogo aberto={email !== null} onFechar={onFechar} className="gaveta" labelledBy="n2-titulo">
      {email !== null && <FormN2 email={email} onFechar={onFechar} />}
    </Dialogo>
  );
}

function FormN2({ email, onFechar }: { email: string; onFechar: () => void }) {
  const { dados: D, avisar, recarregar } = useCtx();
  const p = D.params;
  const n = email ? D.porEmail[email] : null;

  // times definidos + algum time antigo que já esteja no cadastro, para não perdê-lo
  const times = TIMES.map(t => t[0]);
  D.equipe.forEach(x => { if (x.time && !times.some(t => normalizar(t) === normalizar(x.time))) times.push(x.time); });
  const opcoesCap = [...new Set([240, 360, 480, p.capacidade])].sort((a, b) => a - b);
  const capInicial = n ? n.capacidade : p.capacidade;

  const [nome, setNome] = useState(n?.nome || '');
  const [time, setTime] = useState(n ? (times.find(t => normalizar(t) === normalizar(n.time)) || '') : '');
  const [mail, setMail] = useState(n?.email || '');
  const [apelido, setApelido] = useState(n?.apelido || '');
  const [capSel, setCapSel] = useState<number | 'outro'>(opcoesCap.includes(capInicial) ? capInicial : 'outro');
  const [capOutro, setCapOutro] = useState(opcoesCap.includes(capInicial) ? '' : String(+(capInicial / 60).toFixed(2)));
  const [salvando, setSalvando] = useState(false);
  const refNome = useRef<HTMLInputElement>(null);
  const refEmail = useRef<HTMLInputElement>(null);
  const refOutro = useRef<HTMLInputElement>(null);

  useEffect(() => { refNome.current?.focus(); }, []);
  useEffect(() => { if (capSel === 'outro') refOutro.current?.focus(); }, [capSel]);

  const cap = capSel !== 'outro' ? capSel : (() => {
    const h = Number(capOutro.replace(',', '.'));
    return h > 0 ? Math.round(h * 60) : null;
  })();
  const padrao = `${fmtMin(p.capacidade)} por dia é o padrão da equipe (${p.capacidade} min).`;
  const ajudaCap = capSel === p.capacidade ? padrao
    : cap ? `Capacidade personalizada: ${fmtMin(cap)} por dia (${cap} min). ${padrao}` : 'Informe as horas por dia, entre 0,25 e 24.';

  const primeiro = primeiroNome(nome.trim()).toUpperCase();
  const apelidoPrevia = apelido.trim().toUpperCase() || primeiro || 'NOME';
  const cor = time ? (D.cores[chaveCor(time, '')] || D.proximaCor()) : (nome.trim() ? D.proximaCor() : 'cinza');

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!cap || cap > 1440) { refOutro.current?.focus(); avisar('Informe a capacidade diária entre 0,25 e 24 horas.', true); return; }
    if (!nome.trim()) { refNome.current?.focus(); avisar('Informe o nome do N2.', true); return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail.trim())) { refEmail.current?.focus(); avisar('Informe um e-mail válido.', true); return; }
    setSalvando(true);
    try {
      const r = await api.salvarN2({ emailOriginal: n ? n.email : '', nome, time, email: mail, capacidade: cap === p.capacidade ? '' : cap, apelido });
      avisar(r.mensagem);
      onFechar();
      await recarregar();
    } catch (e) {
      avisar(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form className="gaveta-form" noValidate onSubmit={salvar}>
      <div className="gaveta-cab">
        <div><h2 id="n2-titulo">{n ? 'Editar N2' : 'Novo N2'}</h2><p>Os dados ficam disponíveis no Dia e no Período.</p></div>
        <BotaoFechar onClick={onFechar} />
      </div>
      <div className="gaveta-corpo">
        <div className="campo"><label htmlFor="n2-nome">Nome completo</label>
          <input id="n2-nome" ref={refNome} required autoComplete="off" placeholder="Ex.: Afonso Souza" value={nome} onChange={e => setNome(e.target.value)} /></div>
        <div className="campo">
          <label htmlFor="n2-time">Time</label>
          <Select id="n2-time" value={time} onChange={setTime} vazio="Selecione o time"
            opcoes={[{ value: '', label: 'Sem time' }, ...times.map(t => ({ value: t, label: t, cor: D.corTime(t) }))]} />
        </div>
        <div className="campo">
          <label htmlFor="n2-email">E-mail corporativo</label>
          <input id="n2-email" ref={refEmail} type="email" required autoComplete="off" placeholder="nome@nextfit.com.br" value={mail} onChange={e => setMail(e.target.value)} />
          <span className="ajuda">Usado para ler a agenda e reconhecer os apoios.</span>
        </div>
        <div className="campo">
          <span className="rotulo" id="n2-cap-rot">Capacidade diária</span>
          <div className="opcoes" role="group" aria-labelledby="n2-cap-rot" style={{ '--n': opcoesCap.length + 1 } as React.CSSProperties}>
            {opcoesCap.map(mm => <button key={mm} type="button" aria-pressed={capSel === mm} onClick={() => setCapSel(mm)}>{fmtMin(mm)}</button>)}
            <button type="button" aria-pressed={capSel === 'outro'} onClick={() => setCapSel('outro')}>Outro</button>
          </div>
          <input ref={refOutro} type="number" min="0.25" max="24" step="0.25" inputMode="decimal" placeholder="Horas por dia, ex.: 7,5"
            aria-label="Horas por dia" hidden={capSel !== 'outro'} value={capOutro} onChange={e => setCapOutro(e.target.value)} />
          <span className="ajuda">{ajudaCap}</span>
        </div>
        <div className="campo">
          <label htmlFor="n2-apelido">Apelido <span className="opc">(opcional)</span></label>
          <div className="prefixado"><span className="prefixo">@APOIO</span>
            <input id="n2-apelido" autoComplete="off" placeholder={primeiro || 'AFONSO'} value={apelido} onChange={e => setApelido(e.target.value)} /></div>
          <span className="ajuda">Nome usado nas menções de apoio. Em branco, vale o primeiro nome.</span>
        </div>
        <div className="previa" aria-live="polite">
          <p className="previa-rot">Pré-visualização</p>
          <div className="pessoa">
            <span className={`avatar grande cor-${cor}`} aria-hidden="true">{nome.trim() ? iniciais(nome) : '?'}</span>
            <div className="pessoa-txt">
              <strong>{nome.trim() || 'Nome do N2'}{time && <span className={`tag-time cor-${cor}`} style={{ marginLeft: 6, verticalAlign: 1 }}>{time}</span>}</strong>
              <small>Reconhecido em <code>@APOIO {apelidoPrevia}</code> · {cap ? `${fmtMin(cap)}/dia` : '—'}</small>
            </div>
          </div>
        </div>
      </div>
      <div className="gaveta-rodape">
        <button className="btn grande" type="button" onClick={onFechar}>Cancelar</button>
        <button className="btn primario grande" type="submit" disabled={salvando}>Salvar N2</button>
      </div>
    </form>
  );
}
