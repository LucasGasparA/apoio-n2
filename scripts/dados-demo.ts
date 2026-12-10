/**
 * Preenche o banco com dados fictícios (o mesmo gerador do modo demonstração do Apps Script).
 * Uso: npm run demo        (apaga apoios, agenda, tarefas e equipe antes)
 */
import '../server/config';
import { gravarEstado, migrar, pool, transacao } from '../server/db';
import { idCurto, minutosUteis } from '../server/util';

let semente = 20261028;
const rnd = () => { semente = (semente * 1664525 + 1013904223) % 4294967296; return semente / 4294967296; };
const escolha = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)];
const p = { expInicio: 480, expFim: 1080, diasUteis: [1, 2, 3, 4, 5] };

const equipe = [
  { email: 'afonso.souza@nextfit.com.br', nome: 'Afonso Souza', time: 'Fúria', cap: null, apelido: '' },
  { email: 'joseluiz.giassi@nextfit.com.br', nome: 'José Giassi', time: 'Ghosters', cap: null, apelido: 'JOSÉ' },
  { email: 'vitor.freitas@nextfit.com.br', nome: 'Vitor Freitas', time: 'Eagles', cap: 420, apelido: '' }
];
const solicitantes = ['Pedro Henrique Ferreira', 'Alessandro Tramontin Frigo', 'Ana Ribeiro', 'Bruno Teixeira', 'Carla Nunes', 'Diego Prado', 'Elisa Moura', 'Fábio Lins'];
const grupos = ['1. Suporte Técnico', '1. Suporte Técnico', '1. Suporte Técnico', '3. Financeiro', '5. Renovação', '2. Implantação'];
const clientes = ['Academia Ritmo', 'Studio Pulso', 'Box Vértice', 'CT Atlas', 'Arena Fit Sul', 'Espaço Leveza', 'Equilíbrio Pilates', 'Força Total Gym', 'Movimento Kids', 'Cross Norte'];
const temas = [
  'Cobrança recorrente duplicada no Next Fit Pay depois da instabilidade de ontem. O aluno tem o estorno no extrato, mas o título aparece liquidado.',
  'Treinos não carregam apenas no Wi-Fi da academia. No 4G funciona. Qual ajuste o cliente pede para a provedora?',
  'Aluna parcelou uma mensalidade em 12x e a academia diz que foi o sistema. Como mostramos de onde veio o parcelamento?',
  'Alunos pagando taxa mesmo com pagamento no vencimento. Parece repasse de taxa de transação habilitado na venda.',
  'Catraca não libera aluno com plano ativo depois da renovação automática.',
  'Relatório de inadimplência mostra valores diferentes do financeiro para o mesmo mês.',
  'Contrato com desconto progressivo não aplica o segundo degrau no terceiro mês.'
];
const categorias = ['Contatos FBE', 'Contatos NPS', 'Outline', 'Desenvolvimento', 'Apadrinhamento', 'Treinamento', 'Reunião interna'];

async function main() {
  await migrar();
  await transacao(async c => {
    await c.query('TRUNCATE respostas, apoios, agenda_blocos, tarefas, n2 RESTART IDENTITY CASCADE');
    for (const n of equipe) {
      await c.query('INSERT INTO n2 (email, nome, time, data_cadastro, ativo, capacidade, apelido) VALUES ($1,$2,$3,now(),TRUE,$4,$5)',
        [n.email, n.nome, n.time, n.cap, n.apelido]);
    }
    const agora = Date.now();
    const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    let conv = 1;
    for (let i = 34; i >= 0; i--) {
      const d = new Date(hoje); d.setDate(d.getDate() - i);
      const ehHoje = i === 0;
      if (!ehHoje && !p.diasUteis.includes(d.getDay())) continue;
      const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const em = (h: number, m: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
      for (const [idx, n] of equipe.entries()) {
        const blocos: [number, number, number][] = [[9, 30 + idx * 5, 20]];
        ([[10, 30, 30], [11, 0, 60], [14, 0, 45], [15, 30, 60], [16, 30, 30]] as [number, number, number][]).forEach(b => { if (rnd() < .38) blocos.push(b); });
        if (rnd() < .2) blocos.push([12, 0, 60]);
        for (const [h, m, dur] of blocos) {
          const ini = em(h, m);
          if (ehHoje && ini > agora + 6 * 36e5) continue;
          await c.query('INSERT INTO agenda_blocos (dia, n2_email, n2_nome, inicio, fim, duracao_min, atualizado_em) VALUES ($1,$2,$3,$4,$5,$6,now())',
            [dia, n.email, n.nome, new Date(ini), new Date(ini + dur * 6e4), dur]);
        }
        const qtd = 2 + Math.floor(rnd() * 4) + (idx === 0 ? 2 : 0);
        for (let k = 0; k < qtd; k++) {
          const criado = em(8, 5) + Math.floor(rnd() * 9.6 * 36e5);
          if (ehHoje && criado > agora - 4 * 6e4) continue;
          let espera = Math.round(-Math.log(1 - rnd()) * (idx === 0 ? 34 : 20)) + 2;
          if (rnd() < .06) espera += 120;
          let respondido = criado + espera * 6e4;
          const aguardando = ehHoje && (respondido > agora || (rnd() < .12 && agora - criado < 3 * 36e5));
          if (respondido > em(18, 0) && !ehHoje) respondido = em(18, 0) - Math.floor(rnd() * 30) * 6e4;
          respondido = Math.max(respondido, criado);
          const util = aguardando ? null : minutosUteis(new Date(criado), new Date(respondido), p);
          const tema = escolha(temas);
          await c.query(
            `INSERT INTO apoios (url_conversa, conversation_id, id_interacao, mensagem, nome_cliente, grupo, nome_agente, criado_em,
               n2_email, n2_nome, insatisfeito, status, respondido_em, respondido_por, tempo_resposta_min, tempo_util_min, dentro_meta)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
            ['', `demo-c${conv}`, `demo-i${conv++}`, `@APOIO ${n.nome.split(' ')[0].toUpperCase()}\nDescrição: ${tema}\nCliente insatisfeito: ${rnd() < .09 ? 'Sim' : 'Não'}`,
              escolha(clientes), escolha(grupos), escolha(solicitantes), new Date(criado), n.email, n.nome, '',
              aguardando ? 'Aguardando' : 'Respondido', aguardando ? null : new Date(respondido), aguardando ? '' : n.nome,
              aguardando ? null : Math.round((respondido - criado) / 6e4), util, aguardando ? '' : util! <= 30 ? 'Sim' : 'Não']
          );
        }
        if (rnd() < .45) {
          const ini = rnd() < .6 ? em(13 + Math.floor(rnd() * 3), rnd() < .5 ? 0 : 30) : null;
          if (!(ehHoje && ini && ini > agora)) {
            await c.query(
              `INSERT INTO tarefas (id, data, inicio, n2_nome, n2_email, time, categoria, descricao, duracao_min, registrado_em, registrado_por)
               VALUES ($1,$2,$3,$4,$5,$6,$7,'',$8,now(),'demo')`,
              [idCurto(), dia, ini ? new Date(ini) : null, n.nome, n.email, n.time, escolha(categorias), escolha([30, 45, 60, 90, 120])]
            );
          }
        }
      }
    }
    // hoje: apoios aguardando (um já passou da meta) e N2 em zonas mais altas, para mostrar todos os estados
    const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    const esperando: [number, number, string][] = [[0, 55, 'Ana Ribeiro'], [1, 21, 'Bruno Teixeira'], [2, 7, 'Carla Nunes']];
    for (const [idx, min, quem] of esperando) {
      const n = equipe[idx];
      await c.query(
        `INSERT INTO apoios (conversation_id, id_interacao, mensagem, nome_cliente, grupo, nome_agente, criado_em, n2_email, n2_nome, insatisfeito, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'Aguardando')`,
        [`demo-c${conv}`, `demo-i${conv++}`, `@APOIO ${n.nome.split(' ')[0].toUpperCase()}\nDescrição: ${escolha(temas)}\nCliente insatisfeito: ${idx === 0 ? 'Sim' : 'Não'}`,
          escolha(clientes), escolha(grupos), quem, new Date(agora - min * 6e4), n.email, n.nome, idx === 0 ? 'Sim' : 'Não']
      );
    }
    for (const [idx, dur, cat] of [[0, 210, 'Desenvolvimento'], [1, 120, 'Treinamento']] as [number, number, string][]) {
      const n = equipe[idx];
      await c.query(
        `INSERT INTO tarefas (id, data, inicio, n2_nome, n2_email, time, categoria, descricao, duracao_min, registrado_em, registrado_por)
         VALUES ($1,$2,NULL,$3,$4,$5,$6,'',$7,now(),'demo')`,
        [idCurto(), hojeIso, n.nome, n.email, n.time, cat, dur]
      );
    }
    await gravarEstado(c, 'DEMO', true);
    await c.query("UPDATE apoios SET insatisfeito = CASE WHEN mensagem ILIKE '%insatisfeito: Sim%' THEN 'Sim' ELSE 'Não' END");
    await gravarEstado(c, 'ULTIMA_SINC_AGENDA', { quando: agora - 17 * 6e4, erros: {} });
  });
  console.log('Dados de demonstração gravados.');
  await pool.end();
}
main().catch(async e => { console.error(e); await pool.end(); process.exit(1); });
