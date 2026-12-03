import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';

export type OrigemVagas = 'coluna' | 'asterisco' | 'colunas_ministro' | 'padrao';

export interface ParsedEventRow {
  tempId: string;
  linhaOrigem: number; // 1-indexed spreadsheet line number
  nome: string;
  data: string; // YYYY-MM-DD
  horaInicio: string; // HH:mm
  corLiturgica: string; // '', 'Branco', 'Vermelho', 'Verde', 'Roxo', 'Rosa', 'Dourado'
  vagasNecessarias: number;
  origemVagas: OrigemVagas;
  duplicadoNaPlanilha: boolean;
  anoAjustadoAutomaticamente?: boolean;
}

export interface IgnoredEventRow {
  linhaOrigem: number;
  conteudo: string;
  motivo: string;
}

export interface ParsedEventsResult {
  eventos: ParsedEventRow[];
  linhasIgnoradas: IgnoredEventRow[];
  colunasMinistroDetectadas: number;
  possuiColunaVagas: boolean;
  datasComAnoAjustado: number;
}

export const CORES_LITURGICAS_PADRAO = [
  'Branco',
  'Vermelho',
  'Verde',
  'Roxo',
  'Rosa',
  'Dourado'
] as const;

/**
 * Remove acentos, converte para minúsculas e normaliza espaços.
 */
export function normalizarTextoHeader(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  return String(valor)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normaliza a cor litúrgica (ex: "Roxa" -> "Roxo", "Branca" -> "Branco", "VERMELHA" -> "Vermelho").
 */
export function normalizarCorLiturgica(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  const bruto = String(valor).trim();
  if (!bruto) return '';

  const norm = normalizarTextoHeader(bruto);
  if (norm === 'branco' || norm === 'branca') return 'Branco';
  if (norm === 'vermelho' || norm === 'vermelha') return 'Vermelho';
  if (norm === 'verde') return 'Verde';
  if (norm === 'roxo' || norm === 'roxa') return 'Roxo';
  if (norm === 'rosa' || norm === 'rosea' || norm === 'roseo') return 'Rosa';
  if (norm === 'dourado' || norm === 'dourada' || norm === 'ouro') return 'Dourado';

  // Capitalizar primeira letra se for outro texto personalizado
  return bruto.charAt(0).toUpperCase() + bruto.slice(1);
}

/**
 * Normaliza horários para HH:mm (suporta "08h00", "8h", "08:00", "08:00:00", fração serial do Excel e Date).
 */
export function normalizarHorarioEvento(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;

  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return null;
    const h = valor.getHours();
    const m = valor.getMinutes();
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  // Número serial do Excel: fração do dia (0 <= n < 1) ou data+hora (> 1 com parte fracionária)
  if (typeof valor === 'number' && !isNaN(valor) && valor >= 0) {
    const frac = valor < 1 ? valor : valor - Math.floor(valor);
    if (valor < 1 || frac > 0) {
      const totalMinutes = Math.round(frac * 24 * 60);
      const hours = Math.floor(totalMinutes / 60) % 24;
      const minutes = totalMinutes % 60;
      return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    }
  }

  const str = String(valor).trim();
  if (!str) return null;

  // HH:mm, HH:mm:ss ou HH:mmh
  const matchColon = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*[hH]?$/);
  if (matchColon) {
    const h = parseInt(matchColon[1], 10);
    const m = parseInt(matchColon[2], 10);
    if (h >= 0 && h < 24 && m >= 0 && m < 60) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  // 08h00, 8h30, 08h, 8h00min
  const matchH = str.match(/^(\d{1,2})\s*[hH]\s*(\d{2})?(?:\s*min)?$/i);
  if (matchH) {
    const h = parseInt(matchH[1], 10);
    const m = matchH[2] ? parseInt(matchH[2], 10) : 0;
    if (h >= 0 && h < 24 && m >= 0 && m < 60) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  return null;
}

function validarDataCalendario(ano: number, mes: number, dia: number): string | null {
  if (ano < 1900 || ano > 2100 || mes < 1 || mes > 12 || dia < 1 || dia > 31) {
    return null;
  }
  const dt = new Date(Date.UTC(ano, mes - 1, dia));
  if (
    dt.getUTCFullYear() !== ano ||
    dt.getUTCMonth() + 1 !== mes ||
    dt.getUTCDate() !== dia
  ) {
    return null;
  }
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/**
 * Converte valores de data (ISO, dd/mm/aaaa, serial do Excel, Date) para YYYY-MM-DD sem deslocamento de fuso.
 */
export function normalizarDataEvento(valor: unknown, defaultYear = new Date().getFullYear()): string | null {
  if (valor === null || valor === undefined) return null;

  if (valor instanceof Date) {
    if (isNaN(valor.getTime())) return null;
    return validarDataCalendario(valor.getFullYear(), valor.getMonth() + 1, valor.getDate());
  }

  // Número serial do Excel (ex: 46360 -> 2026-12-04)
  if (typeof valor === 'number' && !isNaN(valor) && valor > 20000 && valor < 100000) {
    const utcDays = Math.floor(valor - 25569);
    const dt = new Date(utcDays * 86400 * 1000);
    if (isNaN(dt.getTime())) return null;
    return validarDataCalendario(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }

  const str = String(valor).trim();
  if (!str) return null;

  // YYYY-MM-DD (ou YYYY/MM/DD)
  const matchIso = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (matchIso) {
    return validarDataCalendario(
      parseInt(matchIso[1], 10),
      parseInt(matchIso[2], 10),
      parseInt(matchIso[3], 10)
    );
  }

  // DD/MM/YYYY ou DD-MM-YYYY
  const matchBr = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (matchBr) {
    return validarDataCalendario(
      parseInt(matchBr[3], 10),
      parseInt(matchBr[2], 10),
      parseInt(matchBr[1], 10)
    );
  }

  // DD/MM/YY ou DD-MM-YY
  const matchBrShort = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/);
  if (matchBrShort) {
    return validarDataCalendario(
      2000 + parseInt(matchBrShort[3], 10),
      parseInt(matchBrShort[2], 10),
      parseInt(matchBrShort[1], 10)
    );
  }

  // DD/MM ou DD-MM
  const matchSemAno = str.match(/^(\d{1,2})[/-](\d{1,2})$/);
  if (matchSemAno) {
    return validarDataCalendario(
      defaultYear,
      parseInt(matchSemAno[2], 10),
      parseInt(matchSemAno[1], 10)
    );
  }

  return null;
}

interface ColumnMap {
  dataCol: number;
  horarioCol: number;
  corCol: number;
  nomeCol: number;
  vagasCol: number;
  ministroCols: number[];
}

function classificarColuna(headerNorm: string): 'data' | 'horario' | 'cor' | 'nome' | 'vagas' | 'ministro' | null {
  if (!headerNorm) return null;

  if (headerNorm === 'data' || headerNorm === 'date' || headerNorm === 'data do evento') {
    return 'data';
  }
  if (
    headerNorm === 'horario' ||
    headerNorm === 'hora' ||
    headerNorm === 'hora inicio' ||
    headerNorm === 'horario inicio' ||
    headerNorm === 'horario de inicio' ||
    headerNorm === 'inicio'
  ) {
    return 'horario';
  }
  if (headerNorm === 'cor liturgica' || headerNorm === 'cor') {
    return 'cor';
  }
  if (
    headerNorm === 'programacao paroquial' ||
    headerNorm === 'programacao' ||
    headerNorm === 'nome' ||
    headerNorm === 'nome do evento' ||
    headerNorm === 'evento' ||
    headerNorm === 'celebracao' ||
    headerNorm === 'descricao' ||
    headerNorm === 'missa' ||
    headerNorm === 'titulo'
  ) {
    return 'nome';
  }
  if (
    headerNorm === 'vagas' ||
    headerNorm === 'vagas necessarias' ||
    headerNorm === 'qtd vagas' ||
    headerNorm === 'quantidade de vagas' ||
    headerNorm === 'quantidade' ||
    headerNorm === 'qtd' ||
    headerNorm === 'ministros necessarios' ||
    headerNorm === 'num ministros' ||
    headerNorm === 'numero de ministros' ||
    headerNorm === 'n ministros'
  ) {
    return 'vagas';
  }
  if (
    /^ministro(\s*\d+)?$/.test(headerNorm) ||
    /^colaborador(\s*\d+)?$/.test(headerNorm)
  ) {
    return 'ministro';
  }

  return null;
}

function extrairMapaColunas(row: unknown[]): ColumnMap {
  const map: ColumnMap = {
    dataCol: -1,
    horarioCol: -1,
    corCol: -1,
    nomeCol: -1,
    vagasCol: -1,
    ministroCols: []
  };

  for (let col = 0; col < row.length; col++) {
    const headerNorm = normalizarTextoHeader(row[col]);
    const role = classificarColuna(headerNorm);
    if (role === 'data' && map.dataCol === -1) map.dataCol = col;
    else if (role === 'horario' && map.horarioCol === -1) map.horarioCol = col;
    else if (role === 'cor' && map.corCol === -1) map.corCol = col;
    else if (role === 'nome' && map.nomeCol === -1) map.nomeCol = col;
    else if (role === 'vagas' && map.vagasCol === -1) map.vagasCol = col;
    else if (role === 'ministro') map.ministroCols.push(col);
  }

  return map;
}

function temAsteriscoMarcador(valor: unknown): boolean {
  if (valor === null || valor === undefined) return false;
  const s = String(valor).trim();
  if (!s) return false;
  return /\*{2,}/.test(s) || /^\*+$/.test(s);
}

function parseVagasExplicita(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    const rounded = Math.floor(valor);
    return rounded >= 1 ? rounded : null;
  }
  const str = String(valor).trim();
  if (!str) return null;
  const match = str.match(/^(\d+)$/);
  if (match) {
    const num = parseInt(match[1], 10);
    return num >= 1 ? num : null;
  }
  return null;
}

/**
 * Faz o parse de uma matriz bruta de linhas (sheet_to_json com header: 1) em eventos prontos para prévia.
 */
export function parseEventRows(rawRows: unknown[][], defaultYear = new Date().getFullYear()): ParsedEventsResult {
  if (!rawRows || rawRows.length === 0) {
    return {
      eventos: [],
      linhasIgnoradas: [],
      colunasMinistroDetectadas: 0,
      possuiColunaVagas: false,
      datasComAnoAjustado: 0
    };
  }

  // 1. Detectar a linha de cabeçalho nas primeiras 25 linhas
  let headerRowIdx = -1;
  let colMap: ColumnMap = {
    dataCol: -1,
    horarioCol: -1,
    corCol: -1,
    nomeCol: -1,
    vagasCol: -1,
    ministroCols: []
  };

  const limiteBusca = Math.min(rawRows.length, 25);
  for (let i = 0; i < limiteBusca; i++) {
    const row = rawRows[i];
    if (!row || row.length === 0) continue;
    const candidate = extrairMapaColunas(row);
    const hasCore =
      candidate.dataCol !== -1 &&
      (candidate.horarioCol !== -1 || candidate.nomeCol !== -1);

    if (hasCore) {
      headerRowIdx = i;
      colMap = candidate;
      break;
    }
  }

  let startDataIdx = 0;

  if (headerRowIdx !== -1) {
    startDataIdx = headerRowIdx + 1;

    // Verificar se a linha logo abaixo é um subcabeçalho (ex: planilha exportada pelo sistema com células mescladas)
    if (startDataIdx < rawRows.length) {
      const nextRow = rawRows[startDataIdx] || [];
      const nextDataVal = colMap.dataCol !== -1 ? nextRow[colMap.dataCol] : undefined;
      const nextHasDate = normalizarDataEvento(nextDataVal, defaultYear) !== null;
      if (!nextHasDate) {
        const subMap = extrairMapaColunas(nextRow);
        const subHasHeaders =
          subMap.ministroCols.length > 0 ||
          subMap.vagasCol !== -1 ||
          subMap.horarioCol !== -1 ||
          subMap.nomeCol !== -1;

        if (subHasHeaders) {
          if (colMap.horarioCol === -1 && subMap.horarioCol !== -1) colMap.horarioCol = subMap.horarioCol;
          if (colMap.corCol === -1 && subMap.corCol !== -1) colMap.corCol = subMap.corCol;
          if (colMap.nomeCol === -1 && subMap.nomeCol !== -1) colMap.nomeCol = subMap.nomeCol;
          if (colMap.vagasCol === -1 && subMap.vagasCol !== -1) colMap.vagasCol = subMap.vagasCol;
          if (subMap.ministroCols.length > 0) {
            colMap.ministroCols = Array.from(new Set([...colMap.ministroCols, ...subMap.ministroCols])).sort(
              (a, b) => a - b
            );
          }
          startDataIdx = headerRowIdx + 2;
        }
      }
    }
  } else {
    // Fallback posicional para planilhas sem cabeçalho no layout padrão (Data | Dia | Horário | Cor | Programação | Ministros...)
    const temLinhaValida = rawRows.some(
      r => r && r.length >= 5 && normalizarDataEvento(r[0], defaultYear) !== null && normalizarHorarioEvento(r[2]) !== null
    );
    if (!temLinhaValida) {
      return {
        eventos: [],
        linhasIgnoradas: [
          {
            linhaOrigem: 1,
            conteudo: 'Cabeçalho não identificado',
            motivo:
              'Não foram encontradas as colunas obrigatórias (Data, Horário e Programação Paroquial / Nome do Evento).'
          }
        ],
        colunasMinistroDetectadas: 0,
        possuiColunaVagas: false,
        datasComAnoAjustado: 0
      };
    }
    colMap = {
      dataCol: 0,
      horarioCol: 2,
      corCol: 3,
      nomeCol: 4,
      vagasCol: -1,
      ministroCols: [5, 6, 7]
    };
    startDataIdx = 0;
  }

  // 2. Processar linhas de dados
  const eventos: ParsedEventRow[] = [];
  const linhasIgnoradas: IgnoredEventRow[] = [];
  const chavesVistas = new Set<string>();
  let ultimaDataValida: string | null = null;
  let anoDezembroVisto: number | null = null;
  let datasComAnoAjustado = 0;

  for (let i = startDataIdx; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row || row.length === 0) continue;

    // Checar se a linha inteira está vazia
    const celulasPreenchidas = row.filter(c => c !== null && c !== undefined && String(c).trim() !== '');
    if (celulasPreenchidas.length === 0) continue;

    const rawData = colMap.dataCol !== -1 ? row[colMap.dataCol] : undefined;
    const rawHora = colMap.horarioCol !== -1 ? row[colMap.horarioCol] : undefined;
    const rawCor = colMap.corCol !== -1 ? row[colMap.corCol] : undefined;
    const rawNome = colMap.nomeCol !== -1 ? row[colMap.nomeCol] : undefined;
    const rawVagas = colMap.vagasCol !== -1 ? row[colMap.vagasCol] : undefined;

    const nomeLimpo = rawNome !== null && rawNome !== undefined ? String(rawNome).trim() : '';
    const horaNorm = normalizarHorarioEvento(rawHora);
    let dataNorm = normalizarDataEvento(rawData, defaultYear);
    let anoAjustadoAutomaticamente = false;

    // Suporte a células mescladas verticalmente na coluna Data: herdar última data válida
    const dataEstaVazia = rawData === null || rawData === undefined || String(rawData).trim() === '';
    if (!dataNorm && dataEstaVazia && horaNorm && nomeLimpo && ultimaDataValida) {
      dataNorm = ultimaDataValida;
    }

    // Detectar virada de ano (ex: planilha de Dezembro/2026 seguida de 2026-01-01 gerada pelo Excel sem incrementar o ano)
    if (dataNorm) {
      const [anoNum, mesNum, diaNum] = dataNorm.split('-').map(n => parseInt(n, 10));
      if (mesNum === 12) {
        anoDezembroVisto = anoNum;
      } else if (anoDezembroVisto !== null && anoNum === anoDezembroVisto && mesNum <= 2) {
        const dataAjustada = validarDataCalendario(anoNum + 1, mesNum, diaNum);
        if (dataAjustada) {
          dataNorm = dataAjustada;
          anoAjustadoAutomaticamente = true;
          datasComAnoAjustado++;
        }
      }
      ultimaDataValida = dataNorm;
    }

    // Validar campos obrigatórios
    const faltando: string[] = [];
    if (!dataNorm) {
      faltando.push(dataEstaVazia ? 'Data ausente' : `Data inválida ("${String(rawData).trim()}")`);
    }
    if (!horaNorm) {
      const horaVazia = rawHora === null || rawHora === undefined || String(rawHora).trim() === '';
      faltando.push(horaVazia ? 'Horário ausente' : `Horário inválido ("${String(rawHora).trim()}")`);
    }
    if (!nomeLimpo) {
      faltando.push('Nome / Programação Paroquial ausente');
    }

    if (faltando.length > 0) {
      linhasIgnoradas.push({
        linhaOrigem: i + 1,
        conteudo: celulasPreenchidas.map(c => String(c).trim()).slice(0, 5).join(' | '),
        motivo: faltando.join('; ')
      });
      continue;
    }

    // Calcular vagas necessárias
    let vagasNecessarias = 3;
    let origemVagas: OrigemVagas = 'padrao';

    const vagasExplicita = parseVagasExplicita(rawVagas);
    if (colMap.vagasCol !== -1 && vagasExplicita !== null) {
      vagasNecessarias = vagasExplicita;
      origemVagas = 'coluna';
    } else if (colMap.ministroCols.length > 0) {
      const possuiAsterisco = colMap.ministroCols.some(colIdx => temAsteriscoMarcador(row[colIdx]));
      if (possuiAsterisco) {
        vagasNecessarias = 1;
        origemVagas = 'asterisco';
      } else {
        vagasNecessarias = Math.max(1, colMap.ministroCols.length);
        origemVagas = 'colunas_ministro';
      }
    }

    const corNorm = normalizarCorLiturgica(rawCor);
    const chave = `${nomeLimpo.toLowerCase()}|${dataNorm}|${horaNorm}`;
    const duplicadoNaPlanilha = chavesVistas.has(chave);
    chavesVistas.add(chave);

    eventos.push({
      tempId: `row-${i + 1}-${eventos.length}`,
      linhaOrigem: i + 1,
      nome: nomeLimpo,
      data: dataNorm!,
      horaInicio: horaNorm!,
      corLiturgica: corNorm,
      vagasNecessarias,
      origemVagas,
      duplicadoNaPlanilha,
      anoAjustadoAutomaticamente
    });
  }

  return {
    eventos,
    linhasIgnoradas,
    colunasMinistroDetectadas: colMap.ministroCols.length,
    possuiColunaVagas: colMap.vagasCol !== -1,
    datasComAnoAjustado
  };
}

/**
 * Decodifica texto CSV tratando UTF-8 (com ou sem BOM) e fallback para Windows-1252.
 */
function decodificarTextoCsv(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return text.replace(/^\uFEFF/, '');
}

/**
 * Detecta se um CSV usa ponto e vírgula (padrão Excel PT-BR) ou vírgula como separador.
 */
function detectarDelimitadorCsv(csvText: string): ',' | ';' {
  const linhas = csvText.split(/\r?\n/).filter(l => l.trim().length > 0).slice(0, 15);
  const linhaHeader =
    linhas.find(l => normalizarTextoHeader(l).includes('data') && (normalizarTextoHeader(l).includes('horario') || normalizarTextoHeader(l).includes('hora'))) ||
    linhas[0] ||
    '';

  const semAspas = linhaHeader.replace(/"[^"]*"/g, '');
  const qtdPontoVirgula = (semAspas.match(/;/g) || []).length;
  const qtdVirgula = (semAspas.match(/,/g) || []).length;
  return qtdPontoVirgula > qtdVirgula ? ';' : ',';
}

/**
 * Lê um arquivo .xlsx, .xls ou .csv e retorna os eventos parseados e avisos.
 */
export async function parseEventSpreadsheetFile(
  file: File,
  defaultYear = new Date().getFullYear()
): Promise<ParsedEventsResult> {
  const arrayBuffer = await file.arrayBuffer();
  const isCsv = file.name.toLowerCase().endsWith('.csv');

  let workbook: XLSX.WorkBook;
  if (isCsv) {
    const csvText = decodificarTextoCsv(arrayBuffer);
    const fs = detectarDelimitadorCsv(csvText);
    workbook = XLSX.read(csvText, { type: 'string', raw: true, FS: fs });
  } else {
    // cellDates: false mantém números seriais exatos do Excel, evitando deslocamentos de fuso horário
    workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: false });
  }

  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  if (!worksheet) {
    return {
      eventos: [],
      linhasIgnoradas: [],
      colunasMinistroDetectadas: 0,
      possuiColunaVagas: false,
      datasComAnoAjustado: 0
    };
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    raw: true,
    defval: ''
  });

  return parseEventRows(rawRows, defaultYear);
}

/**
 * Gera e dispara o download do modelo oficial de planilha para importação de eventos (.xlsx),
 * seguindo o formato da escala paroquial acrescido da coluna "Vagas Necessárias".
 */
export async function gerarModeloPlanilhaEventos(): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Eventos');

  worksheet.getColumn(1).width = 14; // Data
  worksheet.getColumn(2).width = 16; // Dia da Semana
  worksheet.getColumn(3).width = 11; // Horário
  worksheet.getColumn(4).width = 15; // Cor Litúrgica
  worksheet.getColumn(5).width = 42; // Programação Paroquial
  worksheet.getColumn(6).width = 18; // Vagas Necessárias

  // Título
  worksheet.mergeCells(1, 1, 1, 6);
  const titleCell = worksheet.getCell(1, 1);
  titleCell.value = 'ESCALA DE MINISTROS EXTRAORDINÁRIOS - MODELO DE EVENTOS';
  titleCell.font = { name: 'Arial', size: 13, bold: true, color: { argb: '1E293B' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  worksheet.getRow(1).height = 28;

  // Subtítulo orientativo
  worksheet.mergeCells(2, 1, 2, 6);
  const subCell = worksheet.getCell(2, 1);
  subCell.value = 'Preencha Data (AAAA-MM-DD ou DD/MM/AAAA), Horário (ex: 09h00 ou 09:00), Cor Litúrgica, Programação Paroquial e Vagas Necessárias.';
  subCell.font = { name: 'Arial', size: 9, italic: true, color: { argb: '64748B' } };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  worksheet.getRow(2).height = 20;

  // Linha em branco
  worksheet.getRow(3).height = 10;

  // Cabeçalho da tabela (Linha 4)
  const headers = [
    'Data',
    'Dia da Semana',
    'Horário',
    'Cor Litúrgica',
    'Programação Paroquial',
    'Vagas Necessárias'
  ];

  const headerRow = worksheet.getRow(4);
  headerRow.height = 24;
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: '4F46E5' }
    };
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  // Linhas de exemplo baseadas na planilha paroquial
  const exemplos = [
    ['2026-12-04', 'Sexta-feira', '08h00', 'Roxo', 'Missa Apostolado da oração', 1],
    ['2026-12-06', 'Domingo', '09h00', 'Roxo', '2º Domingo Advento', 3],
    ['2026-12-06', 'Domingo', '11h00', 'Roxo', '2º Domingo Advento', 3],
    ['2026-12-06', 'Domingo', '19h00', 'Roxo', '2º Domingo Advento', 3],
    ['2026-12-08', 'Terça-feira', '20h00', 'Branco', 'Missa Imaculada Conceição', 3],
    ['2026-12-13', 'Domingo', '09h00', 'Rosa', '3º Domingo Advento - Domingo da alegria', 3]
  ];

  exemplos.forEach((rowVals, idx) => {
    const row = worksheet.getRow(5 + idx);
    row.height = 22;
    rowVals.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.font = { name: 'Arial', size: 10 };
      cell.alignment = {
        horizontal: colIdx === 4 ? 'left' : 'center',
        vertical: 'middle'
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'E2E8F0' } },
        left: { style: 'thin', color: { argb: 'E2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'E2E8F0' } },
        right: { style: 'thin', color: { argb: 'E2E8F0' } }
      };
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'modelo_importacao_eventos.xlsx';
  anchor.click();
  window.URL.revokeObjectURL(url);
}
