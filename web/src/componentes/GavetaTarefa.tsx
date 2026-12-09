import { useRef, useState } from 'react';
import { useCtx } from '../contexto';
import { BotaoFechar, Dialogo } from './Dialogo';
import { Select } from './Select';
import { Calendario } from './Calendario';
import { Icone } from './Icone';
import { api } from '../api';
import { deISO, fmtMin, hhmm, hojeISO, mensagemErro, SEMANA } from '../util';

interface Props { aberto: boolean; onFechar: () => void; n2Inicial: string; dataInicial: string; }

export function GavetaTarefa(props: Props) {
  return (
    <Dialogo aberto={props.aberto} onFechar={props.onFechar} className="gaveta" labelledBy="dlg-tarefa-titulo">
      {props.aberto && <FormTarefa {...props} />}
    </Dialogo>
  );
}

const ATALHOS: [number, string][] = [[15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1h'], [90, '1h30'], [120, '2h']];

function FormTarefa({ onFechar, n2Inicial, dataInicial }: Props) {
  const { dados: D, avisar, carregar, recarregar } = useCtx();
  const ativos = D.ativos;
  const cats = D.params.categorias.length ? D.params.categorias : ['Outro'];
  const [n2, setN2] = useState(ativos.some(n => n.email === n2Inicial) ? n2Inicial : ativos[0]?.email || '');
  const [data, setData] = useState(dataInicial);
  const [inicio, setInicio] = useState('');
  const [cat, setCat] = useState(cats[0]);
  const [desc, setDesc] = useState('');
  const [dur, setDur] = useState('');
  const [cal, setCal] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [excluindo, setExcluindo] = useState('');
  const btnData = useRef<HTMLButtonElement>(null);
  const refDur = useRef<HTMLInputElement>(null);

  const jaRegistrado = D.manuais.filter(t => t.n2 === n2 && t.dia === data);

  const mudarData = async (d: string) => {
    setData(d);
    try { await carregar(d, hojeISO()); } catch { /* aviso já exibido */ }
  };

  const salvar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const duracao = Number(dur);
    if (!data) { avisar('Informe a data da tarefa.', true); return; }
    if (!(duracao > 0 && duracao <= 720)) { refDur.current?.focus(); avisar('Informe a duração em minutos, entre 1 e 720.', true); return; }
    setSalvando(true);
    try {
      const r = await api.registrarTarefa({ email: n2, data, inicio, categoria: cat, descricao: desc.trim(), duracao });
      avisar(r.mensagem || 'Tarefa registrada.');
      setDesc(''); setDur(''); setInicio('');
      await recarregar();
    } catch (e) {
      avisar(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  };

  const excluir = async (id: string) => {
    setExcluindo(id);
    try {
      avisar((await api.excluirTarefa(id)).mensagem);
      await recarregar();
    } catch (e) {
      avisar(mensagemErro(e), true);
    } finally {
      setExcluindo('');
    }
  };

  const sem = SEMANA[deISO(data).getDay()];

  return (
    <form className="gaveta-form" noValidate onSubmit={salvar}>
      <div className="gaveta-cab">
        <div><h2 id="dlg-tarefa-titulo">Registrar tarefa</h2><p>O tempo entra na ocupação do N2 no Dia e no Período.</p></div>
        <BotaoFechar onClick={onFechar} />
      </div>
      <div className="gaveta-corpo">
        <div className="campo"><label htmlFor="t-n2">N2</label>
          <Select id="t-n2" value={n2} onChange={setN2}
            opcoes={ativos.map(n => ({ value: n.email, label: D.nomeDe(n.email), avatar: D.avatarTxt(n.email), cor: D.corDe(n.email) }))} />
        </div>
        <div className="duas-campos">
          <div className="campo">
            <label htmlFor="t-data-btn">Data</label>
            <button ref={btnData} type="button" className="sel-gatilho" id="t-data-btn" aria-haspopup="dialog" aria-expanded={cal} onClick={() => setCal(c => !c)}>
              <span className="sel-valor"><span className="sel-txt">{deISO(data).toLocaleDateString('pt-BR')}<small>{sem}{data === hojeISO() ? ' · hoje' : ''}</small></span></span>
              <Icone nome="calendar" />
            </button>
            {cal && <Calendario ancora={btnData} onFechar={foco => { setCal(false); if (foco) btnData.current?.focus(); }}
              opcoes={{ valor: data, max: hojeISO(), aoEscolher: mudarData }} />}
          </div>
          <div className="campo"><label htmlFor="t-inicio">Início <span className="opc">(opcional)</span></label>
            <input id="t-inicio" type="time" value={inicio} onChange={e => setInicio(e.target.value)} /></div>
        </div>
        <div className="campo"><label htmlFor="t-cat">Categoria</label>
          <Select id="t-cat" value={cat} onChange={setCat} opcoes={cats.map(c => ({ value: c, label: c }))} /></div>
        <div className="campo"><label htmlFor="t-desc">Descrição <span className="opc">(opcional)</span></label>
          <textarea id="t-desc" rows={2} maxLength={500} value={desc} onChange={e => setDesc(e.target.value)} /></div>
        <div className="campo">
          <label htmlFor="t-dur">Duração em minutos</label>
          <input id="t-dur" ref={refDur} type="number" min={1} max={720} inputMode="numeric" required value={dur} onChange={e => setDur(e.target.value)} />
          <div className="atalhos">
            {ATALHOS.map(([mm, r]) => <button key={mm} type="button" onClick={() => { setDur(String(mm)); refDur.current?.focus(); }}>{r}</button>)}
          </div>
        </div>
        {jaRegistrado.length > 0 && (
          <div className="ja-registrado">
            <h3>Já registrado neste dia</h3>
            <ul>
              {jaRegistrado.map(t => (
                <li key={t.id}>
                  <span>{t.categoria}{t.descricao ? `: ${t.descricao}` : ''}<small>{fmtMin(t.duracao)}{t.inicio ? ` · às ${hhmm(t.inicio)}` : ' · sem horário'}</small></span>
                  <button className="btn pequeno perigo" type="button" disabled={excluindo === t.id} onClick={() => excluir(t.id)}>Excluir</button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="gaveta-rodape">
        <button className="btn grande" type="button" onClick={onFechar}>Cancelar</button>
        <button className="btn primario grande" type="submit" disabled={salvando}>Registrar tarefa</button>
      </div>
    </form>
  );
}
