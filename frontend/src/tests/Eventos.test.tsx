import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import Eventos from '../pages/Eventos';
import { eventoService } from '../services/api';
import { obterMesReferenciaPadrao } from '../utils/dateUtils';

vi.mock('../services/api', () => ({
  eventoService: {
    listar: vi.fn(() => Promise.resolve([])),
    criar: vi.fn(() => Promise.resolve({ id: 1 })),
    atualizar: vi.fn(() => Promise.resolve({})),
    deletar: vi.fn(() => Promise.resolve()),
    importarLote: vi.fn(() =>
      Promise.resolve({ criados: 2, atualizados: 0, ignorados: 0, eventosSalvos: [], erros: [] })
    ),
  }
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, nome: "Paróquia São José", role: "ROLE_USER" }
  })
}));

describe('Eventos Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('deve renderizar a tela de eventos e criar campos extras para multiplos horarios', async () => {
    (eventoService.listar as any).mockResolvedValue([]);
    render(<Eventos />);
    
    await waitFor(() => {
      expect(screen.getByText(/Eventos & Plantões/i)).toBeInTheDocument();
    });

    // Clicar em Novo Evento
    const btnNovo = screen.getAllByText('Novo Evento')[0];
    fireEvent.click(btnNovo);

    // Verificar que o checkbox de múltiplos horários existe
    const checkboxRepetir = screen.getByRole('checkbox');
    expect(checkboxRepetir).toBeInTheDocument();

    // Marcar checkbox
    fireEvent.click(checkboxRepetir);

    // Deve aparecer os inputs de repetições (segundo spinbutton)
    const inputs = screen.getAllByRole('spinbutton');
    const inputRepeticoes = inputs[1] as HTMLInputElement;
    expect(inputRepeticoes).toBeInTheDocument();
    expect(inputRepeticoes.value).toBe('1');

    // Alterar repetições para 2 e verificar inputs de horário gerados
    fireEvent.change(inputRepeticoes, { target: { value: '2' } });

    // Devem aparecer os labels "Horário 2"
    expect(screen.getByText(/Horário 2/i)).toBeInTheDocument();
  });

  it('deve selecionar todo o conteudo ao focar em campos numericos', async () => {
    (eventoService.listar as any).mockResolvedValue([]);
    render(<Eventos />);

    const btnNovo = await screen.findAllByText('Novo Evento');
    fireEvent.click(btnNovo[0]);

    // Obter o input de vagas (que tem o valor inicial '1')
    const inputs = screen.getAllByRole('spinbutton');
    const inputVagas = inputs[0] as HTMLInputElement;
    expect(inputVagas.value).toBe('1');

    // Focar no campo e simular seleção automática
    const selectSpy = vi.spyOn(inputVagas, 'select');
    fireEvent.focus(inputVagas);

    expect(selectSpy).toHaveBeenCalled();
  });

  it('deve ordenar eventos cronologicamente e filtrar por nome', async () => {
    const refPadrao = obterMesReferenciaPadrao();
    const ano = refPadrao.ano;
    const mes = String(refPadrao.mes).padStart(2, '0');

    (eventoService.listar as any).mockResolvedValue([
      { id: 2, nome: 'Missa Tarde', data: `${ano}-${mes}-20`, horaInicio: '18:00:00', vagasNecessarias: 3 },
      { id: 1, nome: 'Missa Manhã', data: `${ano}-${mes}-15`, horaInicio: '09:00:00', vagasNecessarias: 2 }
    ]);

    render(<Eventos />);

    // Mudar para o modo lista para verificar ordenação cronológica
    const btnLista = await screen.findByRole('button', { name: /Lista/i });
    fireEvent.click(btnLista);

    // Deve renderizar em ordem cronológica crescente (Missa Manhã em primeiro)
    const cards = await screen.findAllByText(/Missa/);
    expect(cards[0].textContent).toBe('Missa Manhã');
    expect(cards[1].textContent).toBe('Missa Tarde');

    // Filtrar por 'Manhã'
    const inputBusca = screen.getByPlaceholderText('Buscar por nome...');
    fireEvent.change(inputBusca, { target: { value: 'Manhã' } });

    expect(screen.getByText('Missa Manhã')).toBeInTheDocument();
    expect(screen.queryByText('Missa Tarde')).not.toBeInTheDocument();
  });

  it('deve abrir o modal de duplicacao ao clicar no botao copiar', async () => {
    const refPadrao = obterMesReferenciaPadrao();
    const ano = refPadrao.ano;
    const mes = String(refPadrao.mes).padStart(2, '0');

    (eventoService.listar as any).mockResolvedValue([
      { id: 1, nome: 'Missa de Domingo', data: `${ano}-${mes}-12`, horaInicio: '10:00:00', vagasNecessarias: 2 }
    ]);

    render(<Eventos />);

    // Mudar para o modo lista para encontrar o botão de duplicação
    const btnLista = await screen.findByRole('button', { name: /Lista/i });
    fireEvent.click(btnLista);

    const btnCopiar = await screen.findByTitle('Duplicar Evento');
    fireEvent.click(btnCopiar.closest('button') || btnCopiar);

    await screen.findByText('Duplicar Evento', { selector: 'h3' });
    expect(await screen.findByText('Missa de Domingo', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText(/Origem:/i)).toBeInTheDocument();
  });

  it('deve importar eventos via planilha com previa editavel e envio em lote', async () => {
    (eventoService.listar as any).mockResolvedValue([]);
    (eventoService.importarLote as any).mockResolvedValue({
      criados: 2,
      atualizados: 0,
      ignorados: 0,
      eventosSalvos: [],
      erros: []
    });

    render(<Eventos />);

    const btnImportar = await screen.findByRole('button', { name: /Importar Planilha/i });
    fireEvent.click(btnImportar);

    expect(await screen.findByText('Importar Eventos via Planilha')).toBeInTheDocument();

    const csvConteudo = [
      'ESCALA DE MINISTROS EXTRAORDINÁRIOS,,,,,,,',
      'Data,Dia da Semana,Horário,Cor Litúrgica,Programação Paroquial,Ministro 1,Ministro 2,Ministro 3',
      '2026-12-04,Sexta-feira,08h00,Roxa,Missa Apostolado da oração,***,,',
      '2026-12-06,Domingo,09h00,Branco,2º Domingo Advento,,,'
    ].join('\n');

    const bytes = new TextEncoder().encode(csvConteudo);
    const arquivo = new File([bytes], 'escala.csv', { type: 'text/csv' });
    if (typeof arquivo.arrayBuffer !== 'function') {
      Object.defineProperty(arquivo, 'arrayBuffer', {
        value: () => Promise.resolve(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
      });
    }

    const inputArquivo = screen.getByTestId('input-planilha-eventos');
    fireEvent.change(inputArquivo, { target: { files: [arquivo] } });

    const btnPrevia = screen.getByRole('button', { name: /Gerar Prévia/i });
    fireEvent.click(btnPrevia);

    // Aguardar prévia com os dois eventos e editar a vaga do primeiro (de 1 para 2)
    const inputVagasApostolado = await screen.findByLabelText('Vagas para Missa Apostolado da oração');
    expect((inputVagasApostolado as HTMLInputElement).value).toBe('1');
    fireEvent.change(inputVagasApostolado, { target: { value: '2' } });

    const btnConfirmar = screen.getByRole('button', { name: /Confirmar Importação \(2\)/i });
    fireEvent.click(btnConfirmar);

    await waitFor(() => {
      expect(eventoService.importarLote).toHaveBeenCalledWith({
        atualizarExistentes: true,
        eventos: [
          {
            nome: 'Missa Apostolado da oração',
            data: '2026-12-04',
            horaInicio: '08:00:00',
            vagasNecessarias: 2,
            corLiturgica: 'Roxo'
          },
          {
            nome: '2º Domingo Advento',
            data: '2026-12-06',
            horaInicio: '09:00:00',
            vagasNecessarias: 3,
            corLiturgica: 'Branco'
          }
        ]
      });
    });
  });
});
