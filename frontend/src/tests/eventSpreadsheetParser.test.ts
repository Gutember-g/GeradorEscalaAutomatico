import { describe, it, expect } from 'vitest';
import {
  parseEventSpreadsheetFile,
  parseEventRows,
  normalizarCorLiturgica,
  normalizarHorarioEvento,
  normalizarDataEvento
} from '../utils/eventSpreadsheetParser';

const CSV_BASE_PAROQUIA = `ESCALA DE MINISTROS EXTRAORDINÁRIOS - DEZEMBRO E INÍCIO DE JANEIRO,,,,,,,
,,,,,,,
,,,,,,,
Data,Dia da Semana,Horário,Cor Litúrgica,Programação Paroquial,Ministro 1,Ministro 2,Ministro 3
2026-12-04,Sexta-feira,08h00,Roxa,Missa Apostolado da oração,***,,
2026-12-06,Domingo,09h00,Roxa,2º Domingo Advento,,,
2026-12-06,Domingo,11h00,Roxa,2º Domingo Advento,,,
2026-12-06,Domingo,19h00,Roxa,2º Domingo Advento,,,
2026-12-08,Terça-feira,20h00,Branco,Missa Imaculada Conceição e Aniversário Pe. Fábio,,,
2026-12-11,Sexta-feira,20h00,Roxa,Missa de Cura e libertação,,,
2026-12-12,Sábado,07h00,Roxa,Missa e Mil Ave Maria,***,,
2026-12-13,Domingo,09h00,Rosa,3º Domingo Advento - Domingo da alegria,,,
2026-12-13,Domingo,11h00,Rosa,3º Domingo Advento - Domingo da alegria,,,
2026-12-13,Domingo,19h00,Rosa,3º Domingo Advento - Domingo da alegria,,,
2026-12-18,Sexta-feira,20h00,Roxa,Missa de Cura e libertação,,,
2026-12-19,Sábado,19h00,Roxa,Encerramento da Novena de Natal e Cantata de Natal,***,,
2026-12-20,Domingo,09h00,Roxa,4º Domingo Advento,,,
2026-12-20,Domingo,11h00,Roxa,4º Domingo Advento,,,
2026-12-20,Domingo,19h00,Roxa,4º Domingo Advento,,,
2026-12-24,Quinta-feira,20h00,Roxa,Missa de Véspera de Natal,,,
2026-12-25,Sexta-feira,09h00,Branco,Solenidade - Missa de Natal,,,
2026-12-25,Sexta-feira,11h00,Branco,Solenidade - Missa de Natal,,,
2026-12-27,Domingo,09h00,Branco,"Missa Sagrada Família de Jesus , Maria e José",,,
2026-12-27,Domingo,11h00,Branco,"Missa Sagrada Família de Jesus , Maria e José",,,
2026-12-27,Domingo,19h00,Branco,"Missa Sagrada Família de Jesus , Maria e José",,,
2026-12-31,Quinta-feira,20h00,Branco,Mãe de Deus,,,
2026-01-01,Sexta-feira,09h00,Branco,"Solenidade - Santa Maria, Mãe de Deus",,,
2026-01-03,Domingo,09h00,Branco,Solenidade - Epifania do Senhor,,,
2026-01-03,Domingo,11h00,Branco,Solenidade - Epifania do Senhor,,,
2026-01-03,Domingo,19h00,Branco,Solenidade - Epifania do Senhor,,,`;

function criarArquivoCsv(conteudo: string, nome = 'escala.csv'): File {
  const bytes = new TextEncoder().encode(conteudo);
  const file = new File([bytes], nome, { type: 'text/csv;charset=utf-8' });
  // Garantir compatibilidade com jsdom caso file.arrayBuffer não exista
  if (typeof file.arrayBuffer !== 'function') {
    Object.defineProperty(file, 'arrayBuffer', {
      value: () => Promise.resolve(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
    });
  }
  return file;
}

describe('eventSpreadsheetParser', () => {
  it('deve normalizar cores liturgicas, horarios e datas corretamente', () => {
    expect(normalizarCorLiturgica('Roxa')).toBe('Roxo');
    expect(normalizarCorLiturgica('branca')).toBe('Branco');
    expect(normalizarCorLiturgica('VERMELHA')).toBe('Vermelho');
    expect(normalizarCorLiturgica('Rosa')).toBe('Rosa');
    expect(normalizarCorLiturgica('')).toBe('');

    expect(normalizarHorarioEvento('08h00')).toBe('08:00');
    expect(normalizarHorarioEvento('9h')).toBe('09:00');
    expect(normalizarHorarioEvento('19:30:00')).toBe('19:30');
    expect(normalizarHorarioEvento(0.375)).toBe('09:00');

    expect(normalizarDataEvento('2026-12-04')).toBe('2026-12-04');
    expect(normalizarDataEvento('04/12/2026')).toBe('2026-12-04');
    expect(normalizarDataEvento(46360)).toBe('2026-12-04');
  });

  it('deve importar todos os 26 eventos da planilha base da paroquia com regras de *** e cores', async () => {
    const file = criarArquivoCsv(CSV_BASE_PAROQUIA, 'escala_dezembro_janeiro.csv');
    const result = await parseEventSpreadsheetFile(file);

    expect(result.linhasIgnoradas).toHaveLength(0);
    expect(result.colunasMinistroDetectadas).toBe(3);
    expect(result.possuiColunaVagas).toBe(false);
    expect(result.eventos).toHaveLength(26);

    // 1º evento: 2026-12-04, 08h00, Roxa -> Roxo, *** -> 1 vaga
    expect(result.eventos[0]).toMatchObject({
      data: '2026-12-04',
      horaInicio: '08:00',
      corLiturgica: 'Roxo',
      nome: 'Missa Apostolado da oração',
      vagasNecessarias: 1,
      origemVagas: 'asterisco',
      duplicadoNaPlanilha: false
    });

    // 2º evento: 2026-12-06, 09h00, sem *** -> 3 vagas
    expect(result.eventos[1]).toMatchObject({
      data: '2026-12-06',
      horaInicio: '09:00',
      corLiturgica: 'Roxo',
      nome: '2º Domingo Advento',
      vagasNecessarias: 3,
      origemVagas: 'colunas_ministro'
    });

    // Todos os 3 eventos com *** recebem 1 vaga
    const eventosComAsterisco = result.eventos.filter(e => e.origemVagas === 'asterisco');
    expect(eventosComAsterisco).toHaveLength(3);
    expect(eventosComAsterisco.every(e => e.vagasNecessarias === 1)).toBe(true);

    // Eventos com vírgula dentro de aspas preservam o nome completo e ajustam a virada de ano (2026-01-01 -> 2027-01-01)
    expect(result.datasComAnoAjustado).toBe(4);
    const santaMaria = result.eventos.find(e => e.data === '2027-01-01');
    expect(santaMaria?.nome).toBe('Solenidade - Santa Maria, Mãe de Deus');
    expect(santaMaria?.corLiturgica).toBe('Branco');
    expect(santaMaria?.vagasNecessarias).toBe(3);
    expect(santaMaria?.anoAjustadoAutomaticamente).toBe(true);

    const epifania = result.eventos.filter(e => e.data === '2027-01-03');
    expect(epifania).toHaveLength(3);
  });

  it('deve suportar CSV separado por ponto e virgula com coluna explicita de Vagas', async () => {
    const csvPtBr = [
      'Data;Dia da Semana;Horário;Cor Litúrgica;Programação Paroquial;Vagas Necessárias',
      '06/12/2026;Domingo;09:00;Roxa;2º Domingo Advento;4',
      '08/12/2026;Terça-feira;20h00;Branca;Imaculada Conceição;2'
    ].join('\n');

    const result = await parseEventSpreadsheetFile(criarArquivoCsv(csvPtBr, 'modelo.csv'));
    expect(result.possuiColunaVagas).toBe(true);
    expect(result.eventos).toHaveLength(2);
    expect(result.eventos[0]).toMatchObject({
      data: '2026-12-06',
      horaInicio: '09:00',
      corLiturgica: 'Roxo',
      vagasNecessarias: 4,
      origemVagas: 'coluna'
    });
    expect(result.eventos[1]).toMatchObject({
      data: '2026-12-08',
      horaInicio: '20:00',
      corLiturgica: 'Branco',
      vagasNecessarias: 2,
      origemVagas: 'coluna'
    });
  });

  it('deve herdar a data em celulas mescladas verticalmente e detectar subcabecalho de Ministros', () => {
    const rawRows = [
      ['ESCALA DE MINISTROS EXTRAORDINÁRIOS'],
      ['DEZEMBRO/2026'],
      ['Data', 'Dia da Semana', 'Horário', 'Cor Litúrgica', 'Programação Paroquial', 'Ministros', '', ''],
      ['', '', '', '', '', 'Ministro 1', 'Ministro 2', 'Ministro 3'],
      ['06/12/2026', 'Domingo', '09:00', 'Roxo', '2º Domingo Advento', '', '', ''],
      ['', '', '11:00', 'Roxo', '2º Domingo Advento', '', '', ''],
      ['', '', '19:00', 'Roxo', '2º Domingo Advento', '***', '', '']
    ];

    const result = parseEventRows(rawRows);
    expect(result.eventos).toHaveLength(3);
    expect(result.eventos.map(e => e.data)).toEqual(['2026-12-06', '2026-12-06', '2026-12-06']);
    expect(result.eventos.map(e => e.vagasNecessarias)).toEqual([3, 3, 1]);
  });

  it('deve sinalizar duplicados na planilha e reportar linhas invalidas', () => {
    const rawRows = [
      ['Data', 'Horário', 'Cor Litúrgica', 'Programação Paroquial', 'Ministro 1', 'Ministro 2'],
      ['2026-12-06', '09h00', 'Roxa', 'Missa Dominical', '', ''],
      ['2026-12-06', '09:00', 'Roxo', 'Missa Dominical', '', ''],
      ['data-invalida', '10h00', 'Branco', 'Evento Quebrado', '', '']
    ];

    const result = parseEventRows(rawRows);
    expect(result.eventos).toHaveLength(2);
    expect(result.eventos[0].duplicadoNaPlanilha).toBe(false);
    expect(result.eventos[1].duplicadoNaPlanilha).toBe(true);
    expect(result.linhasIgnoradas).toHaveLength(1);
    expect(result.linhasIgnoradas[0].linhaOrigem).toBe(4);
  });
});
