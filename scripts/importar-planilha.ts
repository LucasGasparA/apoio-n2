/**
 * Importa os dados da planilha do Apps Script para o Postgres.
 *
 * 1. Na planilha, para cada aba, use Arquivo > Fazer download > CSV (a aba atual).
 * 2. Salve os arquivos numa pasta com o nome da aba:
 *      Cadastros_N2.csv, Apoios_Freshchat.csv, Respostas_Freshchat.csv,
 *      Agenda_Automatica.csv, Lancamentos_Manuais.csv, Parametros.csv
 *    (abas ausentes são ignoradas)
 * 3. Rode:  npm run importar -- ./pasta-dos-csv            (acrescenta)
 *           npm run importar -- ./pasta-dos-csv --limpar   (apaga os dados atuais antes)
 *
 * As datas são lidas no formato da planilha (dd/mm/aaaa hh:mm[:ss]) no fuso America/Sao_Paulo.
 */
import '../server/config';
import fs from 'node:fs';
import path from 'node:path';
import type pg from 'pg';
import { migrar, pool, transacao } from '../server/db';
import { horaEmMin, idCurto } from '../server/util';

const args = process.argv.slice(2);
const dir = args.find(a => !a.startsWith('--'));
const limpar = args.includes('--limpar');
if (!dir) {
  console.error('Uso: npm run importar -- <pasta com os CSV> [--limpar]');
  process.exit(1);
}

/** CSV (RFC 4180): aspas, vírgulas e quebras de linha dentro de campos. */
function lerCsv(arquivo: string): Record<string, string>[] {
  const t = fs.readFileSync(arquivo, 'utf8').replace(/^﻿/, '');
  const linhas: string[][] = [];
  let campo = '', linha: string[] = [], aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === ',') { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      linha.push(campo); linhas.push(linha); linha = []; campo = '';
    } else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
  const [cab, ...dados] = linhas;
  if (!cab) return [];
  const nomes = cab.map(s => s.trim());
  return dados.map(l => Object.fromEntries(nomes.map((n, i) => [n, (l[i] ?? '').trim()])));
}

function abrir(aba: string) {
  const f = path.join(dir!, `${aba}.csv`);
  if (!fs.existsSync(f)) { console.log(`- ${aba}.csv não encontrado, pulando.`); return null; }
  const linhas = lerCsv(f);
  console.log(`- ${aba}: ${linhas.length} linhas`);
  return linhas;
}

/** "28/10/2026 14:32[:10]", "28/10/2026", "2026-10-28T14:32:10Z" -> Date. */
function dataHora(v: string): Date | null {
  if (!v) return null;
  const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}
/** Célula de hora ("14:30") combinada com o dia. */
function naData(dia: Date | null, hora: string): Date | null {
  if (!dia) return null;
  const cheia = dataHora(hora);
  if (cheia && /\d{4}/.test(hora)) return cheia;
  const min = horaEmMin(hora.replace(/:\d{2}:\d{2}$/, s => s.slice(0, 3)), null);
  return min === null ? null : new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, min);
}
const diaIso = (d: Date | null) => d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : null;
const num = (v: string) => { if (v === '') return null; const n = Number(v.replace(',', '.')); return isNaN(n) ? null : Math.round(n); };

async function inserir(c: pg.PoolClient, tabela: string, colunas: string[], linhas: unknown[][], retornar = false) {
  const ids: number[] = [];
  for (let i = 0; i < linhas.length; i += 500) {
    const lote = linhas.slice(i, i + 500);
    const valores: unknown[] = [];
    const tuplas = lote.map(l => `(${l.map(v => { valores.push(v); return `$${valores.length}`; }).join(',')})`);
    const r = await c.query(`INSERT INTO ${tabela} (${colunas.join(',')}) VALUES ${tuplas.join(',')}${retornar ? ' RETURNING id' : ''}`, valores);
    if (retornar) ids.push(...r.rows.map(x => Number(x.id)));
  }
  return ids;
}

async function main() {
  await migrar();
  await transacao(async c => {
    await c.query("DELETE FROM estado WHERE chave = 'DEMO'");
    if (limpar) {
      await c.query('TRUNCATE respostas, apoios, agenda_blocos, tarefas, n2 RESTART IDENTITY CASCADE');
      console.log('Dados atuais apagados.');
    }

    const par = abrir('Parametros');
    for (const r of par || []) {
      const chave = r['Parâmetro'];
      if (!chave) continue;
      await c.query(
        `INSERT INTO parametros (chave, valor, descricao) VALUES ($1,$2,$3)
         ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`,
        [chave, r['Valor'] ?? '', r['Para que serve'] ?? '']
      );
    }

    const cad = abrir('Cadastros_N2');
    for (const r of cad || []) {
      const email = (r['Email'] || '').toLowerCase();
      if (!email && !r['Nome N2']) continue;
      await c.query(
        `INSERT INTO n2 (email, nome, time, data_cadastro, ativo, capacidade, apelido) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (email) DO UPDATE SET nome = EXCLUDED.nome, time = EXCLUDED.time, ativo = EXCLUDED.ativo,
           capacidade = EXCLUDED.capacidade, apelido = EXCLUDED.apelido`,
        [email || `sem-email-${idCurto()}`, r['Nome N2'] || email, r['Time'] || '', dataHora(r['Data de Cadastro']),
          (r['Status'] || '').toLowerCase() !== 'inativo', num(r['Capacidade (min/dia)'] || '') || null,
          (r['Apelido no apoio'] || '').toUpperCase()]
      );
    }

    // linha da planilha (base 1, contando o cabeçalho) -> id do apoio no banco
    const linhaParaId = new Map<number, number>();
    const ap = abrir('Apoios_Freshchat');
    if (ap) {
      const validos: { linha: number; v: unknown[] }[] = [];
      ap.forEach((r, i) => {
        const criado = dataHora(r['Data/Hora']);
        if (!criado) return;
        validos.push({ linha: i + 2, v: [
          r['URL Conversa'], r['Conversation ID'], r['ID Interação'], r['Mensagem'], (r['Email Agente'] || '').toLowerCase(),
          r['Nome Cliente'], r['Grupo'], r['Nome Agente'], criado, (r['N2 Email'] || '').toLowerCase(), r['N2 Nome'] || '',
          r['Cliente Insatisfeito'] || '', r['Status'] || 'Sem registro', dataHora(r['Respondido Em'] || ''), r['Respondido Por'] || '',
          num(r['Tempo Resposta (min)'] || ''), num(r['Tempo Útil (min)'] || ''), r['Dentro da Meta'] || ''
        ].map(x => x ?? '') });
      });
      const ids = await inserir(c, 'apoios', ['url_conversa', 'conversation_id', 'id_interacao', 'mensagem', 'email_agente', 'nome_cliente',
        'grupo', 'nome_agente', 'criado_em', 'n2_email', 'n2_nome', 'insatisfeito', 'status', 'respondido_em', 'respondido_por',
        'tempo_resposta_min', 'tempo_util_min', 'dentro_meta'], validos.map(x => x.v.map((v, j) => ([13, 15, 16].includes(j) && v === '' ? null : v))), true);
      validos.forEach((x, i) => linhaParaId.set(x.linha, ids[i]));
      console.log(`  ${ids.length} apoios importados (${ap.length - ids.length} linhas sem data ignoradas)`);
    }

    const resp = abrir('Respostas_Freshchat');
    if (resp) {
      const linhas = resp.map(r => {
        const criado = dataHora(r['Data/Hora']);
        if (!criado) return null;
        const linhaApoio = num(r['Linha do Apoio'] || '');
        return [r['URL Conversa'] || '', r['Conversation ID'] || '', r['ID Interação'] || '', r['Mensagem'] || '',
          (r['Email Agente'] || '').toLowerCase(), r['Nome Cliente'] || '', r['Grupo'] || '', r['Nome Agente'] || '', criado,
          dataHora(r['Data/Hora Apoio'] || ''), num(r['Tempo de Resposta (Minutos)'] || ''),
          linhaApoio !== null ? linhaParaId.get(linhaApoio) ?? null : null];
      }).filter(x => x !== null) as unknown[][];
      await inserir(c, 'respostas', ['url_conversa', 'conversation_id', 'id_interacao', 'mensagem', 'email_agente', 'nome_cliente',
        'grupo', 'nome_agente', 'criado_em', 'apoio_criado_em', 'tempo_resposta_min', 'apoio_id'], linhas);
      console.log(`  ${linhas.length} respostas importadas`);
    }

    const ag = abrir('Agenda_Automatica');
    if (ag) {
      const linhas = ag.map(r => {
        const dia = dataHora(r['Data']);
        const ini = naData(dia, r['Início']), fim = naData(dia, r['Fim']);
        if (!dia || !ini || !fim) return null;
        return [diaIso(dia), (r['Email N2'] || '').toLowerCase(), r['Nome N2'] || '', ini, fim,
          num(r['Duração (min)'] || '') ?? Math.round((fim.getTime() - ini.getTime()) / 60000), dataHora(r['Atualizado em'] || '')];
      }).filter(x => x !== null) as unknown[][];
      await inserir(c, 'agenda_blocos', ['dia', 'n2_email', 'n2_nome', 'inicio', 'fim', 'duracao_min', 'atualizado_em'], linhas);
      console.log(`  ${linhas.length} blocos de agenda importados`);
    }

    const man = abrir('Lancamentos_Manuais');
    if (man) {
      const vistos = new Set<string>();
      const linhas = man.map(r => {
        const dia = dataHora(r['Data']);
        if (!dia) return null;
        let id = r['ID'] || idCurto();
        while (vistos.has(id)) id = idCurto();
        vistos.add(id);
        return [id, diaIso(dia), r['Início'] ? naData(dia, r['Início']) : null, r['Nome N2'] || '', (r['Email N2'] || '').toLowerCase(),
          r['Time'] || '', r['Categoria'] || 'Outro', r['Descrição'] || '', num(r['Duração (min)'] || '') || 0,
          dataHora(r['Registrado em'] || ''), r['Registrado por'] || ''];
      }).filter(x => x !== null) as unknown[][];
      await inserir(c, 'tarefas', ['id', 'data', 'inicio', 'n2_nome', 'n2_email', 'time', 'categoria', 'descricao', 'duracao_min',
        'registrado_em', 'registrado_por'], linhas);
      console.log(`  ${linhas.length} tarefas importadas`);
    }
  });
  console.log('Importação concluída.');
  await pool.end();
}

main().catch(async e => { console.error(e); await pool.end(); process.exit(1); });
