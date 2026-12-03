import React, { useState, useRef, useMemo } from 'react';
import {
  X,
  FileSpreadsheet,
  Download,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Calendar,
  Trash2,
  RefreshCw,
  PlusCircle,
  Sparkles
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { Evento } from '../types';
import {
  parseEventSpreadsheetFile,
  gerarModeloPlanilhaEventos,
  CORES_LITURGICAS_PADRAO,
  type ParsedEventRow,
  type IgnoredEventRow
} from '../utils/eventSpreadsheetParser';
import { eventoService } from '../services/api';

interface ModalImportarEventosProps {
  isOpen: boolean;
  onClose: () => void;
  onSucesso: (primeiroPeriodo?: { mes: number; ano: number }) => void;
}

interface PreviewEventItem extends ParsedEventRow {
  selecionado: boolean;
}

const MESES_CURTOS = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

function buildKey(nome: string, data: string, horaInicio: string): string {
  return `${nome.trim().toLowerCase()}|${data}|${horaInicio.slice(0, 5)}`;
}

const ModalImportarEventos: React.FC<ModalImportarEventosProps> = ({
  isOpen,
  onClose,
  onSucesso
}) => {
  const [passo, setPasso] = useState<'upload' | 'previa'>('upload');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [processando, setProcessando] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const [itens, setItens] = useState<PreviewEventItem[]>([]);
  const [linhasIgnoradas, setLinhasIgnoradas] = useState<IgnoredEventRow[]>([]);
  const [datasComAnoAjustado, setDatasComAnoAjustado] = useState(0);
  const [existentesMap, setExistentesMap] = useState<Map<string, Evento>>(new Map());
  const [errosImportacao, setErrosImportacao] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const resumo = useMemo(() => {
    const selecionados = itens.filter(i => i.selecionado);
    let novos = 0;
    let atualizar = 0;
    const mesesSet = new Set<string>();

    for (const item of selecionados) {
      if (item.data && item.data.length >= 7) {
        const [ano, mes] = item.data.split('-');
        const mesIdx = parseInt(mes, 10) - 1;
        if (mesIdx >= 0 && mesIdx < 12) {
          mesesSet.add(`${MESES_CURTOS[mesIdx]}/${ano}`);
        }
      }
      const key = buildKey(item.nome, item.data, item.horaInicio);
      if (existentesMap.has(key)) {
        atualizar++;
      } else {
        novos++;
      }
    }

    return {
      totalSelecionados: selecionados.length,
      novos,
      atualizar,
      mesesLabel: Array.from(mesesSet).join(', ') || '-'
    };
  }, [itens, existentesMap]);

  if (!isOpen) return null;

  const handleReset = () => {
    setPasso('upload');
    setArquivo(null);
    setItens([]);
    setLinhasIgnoradas([]);
    setDatasComAnoAjustado(0);
    setExistentesMap(new Map());
    setErrosImportacao([]);
    setIsDragging(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    if (salvando) return;
    handleReset();
    onClose();
  };

  const validarESelecionarArquivo = (f: File) => {
    const ext = f.name.split('.').pop()?.toLowerCase();
    if (ext !== 'xlsx' && ext !== 'xls' && ext !== 'csv') {
      toast.error('Formato inválido. Envie um arquivo .xlsx, .xls ou .csv.');
      return;
    }
    setArquivo(f);
    setErrosImportacao([]);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      validarESelecionarArquivo(files[0]);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      validarESelecionarArquivo(e.dataTransfer.files[0]);
    }
  };

  const handleBaixarModelo = async () => {
    try {
      await gerarModeloPlanilhaEventos();
      toast.success('Modelo de planilha baixado com sucesso!');
    } catch (err) {
      console.error(err);
      toast.error('Erro ao gerar a planilha modelo.');
    }
  };

  const handleGerarPrevia = async () => {
    if (!arquivo) {
      toast.error('Selecione uma planilha antes de continuar.');
      return;
    }

    try {
      setProcessando(true);
      setErrosImportacao([]);

      const parsed = await parseEventSpreadsheetFile(arquivo);
      if (parsed.eventos.length === 0) {
        const motivo = parsed.linhasIgnoradas[0]?.motivo || 'Nenhum evento válido foi encontrado na planilha.';
        toast.error(motivo);
        return;
      }

      // Buscar eventos já cadastrados no intervalo de datas da planilha para marcar "Novo" vs "Atualizar"
      const datasOrdenadas = parsed.eventos.map(e => e.data).sort();
      const inicio = datasOrdenadas[0];
      const fim = datasOrdenadas[datasOrdenadas.length - 1];

      const mapaExistentes = new Map<string, Evento>();
      try {
        const existentes = await eventoService.listar({ inicio, fim }, { forceRefresh: true });
        for (const evt of existentes) {
          mapaExistentes.set(buildKey(evt.nome, evt.data, evt.horaInicio), evt);
        }
      } catch (err) {
        console.warn('Não foi possível consultar eventos existentes para prévia:', err);
      }

      const previewItems: PreviewEventItem[] = parsed.eventos.map(e => ({
        ...e,
        selecionado: !e.duplicadoNaPlanilha
      }));

      setExistentesMap(mapaExistentes);
      setItens(previewItems);
      setLinhasIgnoradas(parsed.linhasIgnoradas);
      setDatasComAnoAjustado(parsed.datasComAnoAjustado);
      setPasso('previa');
    } catch (err) {
      console.error(err);
      toast.error('Erro ao processar a planilha. Verifique a formatação do arquivo.');
    } finally {
      setProcessando(false);
    }
  };

  const atualizarItem = (tempId: string, patch: Partial<PreviewEventItem>) => {
    setItens(prev => prev.map(item => (item.tempId === tempId ? { ...item, ...patch } : item)));
  };

  const removerItem = (tempId: string) => {
    setItens(prev => prev.filter(item => item.tempId !== tempId));
  };

  const toggleTodos = (checked: boolean) => {
    setItens(prev => prev.map(item => ({ ...item, selecionado: checked })));
  };

  const todosSelecionados = itens.length > 0 && itens.every(i => i.selecionado);

  const handleConfirmarImportacao = async () => {
    const selecionados = itens.filter(i => i.selecionado);
    if (selecionados.length === 0) {
      toast.error('Selecione pelo menos um evento para importar.');
      return;
    }

    // Validar campos editados antes do envio
    const invalido = selecionados.find(
      item => !item.nome.trim() || !item.data || !item.horaInicio || !item.vagasNecessarias || item.vagasNecessarias < 1
    );
    if (invalido) {
      toast.error(`Verifique a linha ${invalido.linhaOrigem}: Nome, Data, Horário e Vagas (>= 1) são obrigatórios.`);
      return;
    }

    const payloadEventos: Evento[] = selecionados.map(item => ({
      nome: item.nome.trim(),
      data: item.data,
      horaInicio: item.horaInicio.length === 5 ? `${item.horaInicio}:00` : item.horaInicio,
      vagasNecessarias: Math.max(1, Math.floor(Number(item.vagasNecessarias) || 1)),
      corLiturgica: item.corLiturgica || undefined
    }));

    const loadingToast = toast.loading(`Importando ${payloadEventos.length} evento(s)...`);
    try {
      setSalvando(true);
      setErrosImportacao([]);

      const resposta = await eventoService.importarLote({
        eventos: payloadEventos,
        atualizarExistentes: true
      });

      const partesResumo: string[] = [];
      if (resposta.criados > 0) partesResumo.push(`${resposta.criados} criado(s)`);
      if (resposta.atualizados > 0) partesResumo.push(`${resposta.atualizados} atualizado(s)`);
      if (resposta.ignorados > 0) partesResumo.push(`${resposta.ignorados} ignorado(s)`);

      // Determinar o período principal importado (mês com maior quantidade de eventos; desempate pela data mais cedo)
      const contagemPorPeriodo = new Map<string, { ano: number; mes: number; qtd: number }>();
      for (const evt of payloadEventos) {
        if (!evt.data || evt.data.length < 7) continue;
        const [anoStr, mesStr] = evt.data.split('-');
        const ano = parseInt(anoStr, 10);
        const mes = parseInt(mesStr, 10);
        const chavePeriodo = `${anoStr}-${mesStr}`;
        const atual = contagemPorPeriodo.get(chavePeriodo);
        if (atual) {
          atual.qtd++;
        } else {
          contagemPorPeriodo.set(chavePeriodo, { ano, mes, qtd: 1 });
        }
      }

      let primeiroPeriodo: { mes: number; ano: number } | undefined;
      const periodosOrdenados = Array.from(contagemPorPeriodo.entries()).sort((a, b) => {
        if (b[1].qtd !== a[1].qtd) return b[1].qtd - a[1].qtd;
        return a[0].localeCompare(b[0]);
      });
      if (periodosOrdenados.length > 0) {
        primeiroPeriodo = {
          ano: periodosOrdenados[0][1].ano,
          mes: periodosOrdenados[0][1].mes
        };
      }

      if (resposta.erros && resposta.erros.length > 0) {
        setErrosImportacao(resposta.erros);
        if (resposta.criados > 0 || resposta.atualizados > 0) {
          toast.success(`Importação concluída parcialmente: ${partesResumo.join(', ')}.`, { id: loadingToast });
          onSucesso(primeiroPeriodo);
        } else {
          toast.error('Nenhum evento foi importado. Verifique os avisos abaixo.', { id: loadingToast });
        }
        return;
      }

      toast.success(
        `Importação concluída: ${partesResumo.join(', ') || 'nenhuma alteração'} (${resumo.mesesLabel})!`,
        { id: loadingToast }
      );
      onSucesso(primeiroPeriodo);
      handleReset();
      onClose();
    } catch (err: any) {
      console.error(err);
      toast.error(
        err.response?.data?.message || 'Erro ao importar os eventos da planilha.',
        { id: loadingToast }
      );
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                <FileSpreadsheet size={18} />
              </span>
              <h2 className="text-lg font-bold text-slate-800">
                Importar Eventos via Planilha
              </h2>
            </div>
            <p className="text-slate-500 text-xs mt-1">
              Envie sua planilha (.xlsx, .xls ou .csv) com a programação paroquial para criar ou atualizar eventos em lote.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Fechar modal"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Corpo */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {passo === 'upload' ? (
            <div className="space-y-5">
              {/* Card explicativo e download do modelo */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-indigo-50/50 rounded-2xl border border-indigo-100/70">
                <div className="text-xs text-indigo-950 space-y-1">
                  <span className="font-bold flex items-center gap-1.5">
                    <Sparkles size={14} className="text-indigo-600" /> Estrutura aceita da planilha
                  </span>
                  <p className="text-indigo-800/90 leading-relaxed">
                    Colunas reconhecidas: <strong>Data</strong>, <strong>Horário</strong> (ex: 09h00 ou 09:00),{' '}
                    <strong>Cor Litúrgica</strong>, <strong>Programação Paroquial</strong> (Nome) e{' '}
                    <strong>Vagas Necessárias</strong> (ou colunas <strong>Ministro 1, 2, 3</strong>).
                  </p>
                  <p className="text-[11px] text-indigo-700/80">
                    • Linhas marcadas com <strong>***</strong> nos ministros recebem <strong>1 vaga</strong>; as demais recebem <strong>3 vagas</strong> (tudo editável na prévia).<br />
                    • Todos os meses da planilha são importados de uma vez e eventos já cadastrados têm vagas e cor atualizadas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleBaixarModelo}
                  className="inline-flex items-center gap-1.5 bg-white hover:bg-indigo-50 text-indigo-700 font-semibold px-3.5 py-2 rounded-xl text-xs border border-indigo-200 transition shadow-xs cursor-pointer shrink-0 w-max"
                >
                  <Download size={14} /> Baixar modelo (.xlsx)
                </button>
              </div>

              {/* Dropzone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={e => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition ${
                  isDragging
                    ? 'border-indigo-500 bg-indigo-50/40'
                    : arquivo
                    ? 'border-emerald-300 bg-emerald-50/30'
                    : 'border-slate-200 hover:border-indigo-400 bg-slate-50/50 hover:bg-slate-50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  data-testid="input-planilha-eventos"
                  className="hidden"
                />
                {arquivo ? (
                  <div className="space-y-2">
                    <CheckCircle2 size={38} className="mx-auto text-emerald-600" />
                    <span className="font-bold text-sm text-slate-800 block">
                      {arquivo.name}
                    </span>
                    <span className="text-xs text-slate-400 block">
                      {(arquivo.size / 1024).toFixed(1)} KB • Clique ou arraste para trocar de arquivo
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <UploadCloud size={38} className="mx-auto text-slate-400" />
                    <span className="font-bold text-sm text-slate-700 block">
                      Clique ou arraste a planilha de eventos aqui
                    </span>
                    <span className="text-xs text-slate-400 block">
                      Suporta arquivos .xlsx, .xls e .csv (UTF-8 ou Excel PT-BR)
                    </span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* KPIs da Prévia */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 bg-emerald-50/60 rounded-2xl border border-emerald-100 flex items-center gap-3">
                  <div className="w-9 h-9 bg-emerald-100 rounded-xl flex items-center justify-center text-emerald-700 shrink-0">
                    <PlusCircle size={18} />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-emerald-600 block">
                      Novos Eventos
                    </span>
                    <span className="text-xl font-black text-emerald-800">
                      {resumo.novos}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 bg-indigo-50/60 rounded-2xl border border-indigo-100 flex items-center gap-3">
                  <div className="w-9 h-9 bg-indigo-100 rounded-xl flex items-center justify-center text-indigo-700 shrink-0">
                    <RefreshCw size={18} />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-indigo-600 block">
                      Atualizar Existentes
                    </span>
                    <span className="text-xl font-black text-indigo-800">
                      {resumo.atualizar}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 flex items-center gap-3">
                  <div className="w-9 h-9 bg-slate-200/70 rounded-xl flex items-center justify-center text-slate-700 shrink-0">
                    <Calendar size={18} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      Períodos Detectados
                    </span>
                    <span className="text-xs font-bold text-slate-800 truncate block" title={resumo.mesesLabel}>
                      {resumo.mesesLabel}
                    </span>
                  </div>
                </div>

                <div className="p-3.5 bg-amber-50/60 rounded-2xl border border-amber-100 flex items-center gap-3">
                  <div className="w-9 h-9 bg-amber-100 rounded-xl flex items-center justify-center text-amber-700 shrink-0">
                    <AlertTriangle size={18} />
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-amber-600 block">
                      Linhas Ignoradas
                    </span>
                    <span className="text-xl font-black text-amber-800">
                      {linhasIgnoradas.length}
                    </span>
                  </div>
                </div>
              </div>

              {/* Aviso de virada de ano corrigida automaticamente */}
              {datasComAnoAjustado > 0 && (
                <div className="p-3.5 bg-indigo-50/70 border border-indigo-200 rounded-2xl text-xs text-indigo-900 flex items-start gap-2.5">
                  <Calendar size={16} className="text-indigo-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>Virada de ano detectada automaticamente:</strong>{' '}
                    {datasComAnoAjustado} data(s) de início de ano após Dezembro estavam com o ano anterior na planilha e foram ajustadas para o ano seguinte. Você pode editar qualquer data na tabela abaixo antes de confirmar.
                  </div>
                </div>
              )}

              {/* Erros retornados pelo servidor (ex: limite de plano) */}
              {errosImportacao.length > 0 && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl space-y-1.5">
                  <span className="text-xs font-bold text-rose-800 block">
                    Avisos durante o salvamento ({errosImportacao.length}):
                  </span>
                  <div className="max-h-28 overflow-y-auto space-y-1 text-[11px] text-rose-700">
                    {errosImportacao.map((msg, idx) => (
                      <div key={idx}>• {msg}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tabela Editável de Prévia */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Revise e edite os eventos antes de confirmar ({resumo.totalSelecionados} de {itens.length} selecionados):
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Você pode ajustar datas, horários, nomes, cores ou vagas diretamente na tabela.
                  </span>
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto max-h-[42vh]">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                        <tr className="text-[10px] uppercase font-bold text-slate-500">
                          <th className="p-2.5 w-8 text-center">
                            <input
                              type="checkbox"
                              checked={todosSelecionados}
                              onChange={e => toggleTodos(e.target.checked)}
                              aria-label="Selecionar todos os eventos"
                              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                            />
                          </th>
                          <th className="p-2.5 w-24">Status</th>
                          <th className="p-2.5 w-36">Data</th>
                          <th className="p-2.5 w-24">Horário</th>
                          <th className="p-2.5 min-w-[220px]">Programação Paroquial</th>
                          <th className="p-2.5 w-32">Cor Litúrgica</th>
                          <th className="p-2.5 w-28">Vagas</th>
                          <th className="p-2.5 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {itens.map(item => {
                          const existente = existentesMap.get(buildKey(item.nome, item.data, item.horaInicio));
                          return (
                            <tr
                              key={item.tempId}
                              className={`transition ${
                                item.selecionado ? 'bg-white hover:bg-slate-50/70' : 'bg-slate-50/60 opacity-60'
                              }`}
                            >
                              <td className="p-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={item.selecionado}
                                  onChange={e => atualizarItem(item.tempId, { selecionado: e.target.checked })}
                                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                />
                              </td>
                              <td className="p-2">
                                {item.duplicadoNaPlanilha ? (
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200"
                                    title="Linha repetida dentro da mesma planilha"
                                  >
                                    Duplicado
                                  </span>
                                ) : existente ? (
                                  <span
                                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200"
                                    title={`Já cadastrado (Vagas atuais: ${existente.vagasNecessarias}, Cor: ${existente.corLiturgica || 'Nenhuma'}). Será atualizado.`}
                                  >
                                    Atualizar
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                    Novo
                                  </span>
                                )}
                              </td>
                              <td className="p-2">
                                <input
                                  type="date"
                                  value={item.data}
                                  onChange={e => atualizarItem(item.tempId, { data: e.target.value })}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="time"
                                  value={item.horaInicio}
                                  onChange={e => atualizarItem(item.tempId, { horaInicio: e.target.value })}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                                />
                              </td>
                              <td className="p-2">
                                <input
                                  type="text"
                                  value={item.nome}
                                  onChange={e => atualizarItem(item.tempId, { nome: e.target.value })}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                                />
                              </td>
                              <td className="p-2">
                                <select
                                  value={item.corLiturgica}
                                  onChange={e => atualizarItem(item.tempId, { corLiturgica: e.target.value })}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                                >
                                  <option value="">Nenhuma</option>
                                  {CORES_LITURGICAS_PADRAO.map(cor => (
                                    <option key={cor} value={cor}>
                                      {cor}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-2">
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={1}
                                    value={item.vagasNecessarias}
                                    onChange={e =>
                                      atualizarItem(item.tempId, {
                                        vagasNecessarias: Math.max(1, parseInt(e.target.value, 10) || 1)
                                      })
                                    }
                                    onFocus={e => e.target.select()}
                                    aria-label={`Vagas para ${item.nome}`}
                                    className="w-16 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-center focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                                  />
                                  {item.origemVagas === 'asterisco' && (
                                    <span
                                      className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800"
                                      title="Vaga reduzida automaticamente porque a planilha continha '***'"
                                    >
                                      ***
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="p-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => removerItem(item.tempId)}
                                  title="Remover da importação"
                                  className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Linhas ignoradas */}
              {linhasIgnoradas.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-bold text-amber-700 uppercase tracking-wider block">
                    Linhas ignoradas da planilha ({linhasIgnoradas.length}):
                  </span>
                  <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                    {linhasIgnoradas.map((ign, idx) => (
                      <div
                        key={idx}
                        className="p-2 bg-amber-50 text-amber-900 border border-amber-100 rounded-lg text-[11px]"
                      >
                        <strong>Linha {ign.linhaOrigem}:</strong> {ign.motivo}
                        {ign.conteudo ? ` (${ign.conteudo})` : ''}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
          {passo === 'upload' ? (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleGerarPrevia}
                disabled={processando || !arquivo}
                className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition shadow-sm cursor-pointer disabled:opacity-50"
              >
                {processando ? (
                  <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white"></div>
                ) : (
                  <>
                    Gerar Prévia <ArrowRight size={14} />
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setPasso('upload');
                  setErrosImportacao([]);
                }}
                disabled={salvando}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 transition cursor-pointer disabled:opacity-50"
              >
                <ArrowLeft size={14} /> Voltar
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={salvando}
                  className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 transition cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmarImportacao}
                  disabled={salvando || resumo.totalSelecionados === 0}
                  className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs transition shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {salvando ? (
                    <div className="animate-spin rounded-full h-3.5 w-3.5 border-b-2 border-white"></div>
                  ) : (
                    <CheckCircle2 size={14} />
                  )}
                  Confirmar Importação ({resumo.totalSelecionados})
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default ModalImportarEventos;
