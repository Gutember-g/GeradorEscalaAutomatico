import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import Colaboradores from '../pages/Colaboradores';
import { colaboradorService, eventoService } from '../services/api';
import { obterMesReferenciaPadrao } from '../utils/dateUtils';
import toast from 'react-hot-toast';

vi.mock('../services/api', () => ({
  colaboradorService: {
    listar: vi.fn(() => Promise.resolve([])),
    criar: vi.fn(() => Promise.resolve({ id: 1, nome: 'João Silva', telefone: '9999-9999' })),
    atualizar: vi.fn(() => Promise.resolve({})),
    deletar: vi.fn(() => Promise.resolve()),
    obterDisponibilidade: vi.fn(() => Promise.resolve([])),
    salvarDisponibilidade: vi.fn(() => Promise.resolve()),
  },
  eventoService: {
    listar: vi.fn(() => Promise.resolve([])),
  }
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 1, nome: "Paróquia São José", role: "ROLE_USER" }
  })
}));

describe('Colaboradores Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('deve renderizar a tela de colaboradores corretamente', async () => {
    render(<Colaboradores onSelectColaboradorForDisponibilidade={vi.fn()} />);
    
    await waitFor(() => {
      expect(screen.getByText(/Colaboradores/i)).toBeInTheDocument();
    });
  });

  it('deve abrir o modal de cadastro e enviar formulario com sucesso', async () => {
    render(<Colaboradores onSelectColaboradorForDisponibilidade={vi.fn()} />);

    // Esperar carregar estado inicial (como mock retorna [], exibe "Cadastrar Primeiro")
    const btnNovo = await screen.findByText('Cadastrar Primeiro');
    fireEvent.click(btnNovo);

    // Preencher campos
    const inputNome = screen.getByPlaceholderText('Nome do colaborador');
    const inputTelefone = screen.getByPlaceholderText('(00) 00000-0000');
    
    fireEvent.change(inputNome, { target: { value: 'João Silva' } });
    fireEvent.change(inputTelefone, { target: { value: '9999-9999' } });

    // Enviar formulário
    const btnSalvar = screen.getByRole('button', { name: 'Salvar' });
    fireEvent.click(btnSalvar);

    await waitFor(() => {
      expect(colaboradorService.criar).toHaveBeenCalledWith({
        nome: 'João Silva',
        telefone: '9999-9999'
      });
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('sucesso'),
        expect.any(Object)
      );
    });
  });

  it('deve pesquisar colaboradores por nome', async () => {
    (colaboradorService.listar as any).mockResolvedValue([
      { id: 1, nome: 'Alberto' },
      { id: 2, nome: 'Bernardo' }
    ]);

    render(<Colaboradores onSelectColaboradorForDisponibilidade={vi.fn()} />);

    // Ambos devem ser listados inicialmente
    await screen.findByText('Alberto');
    expect(screen.getByText('Bernardo')).toBeInTheDocument();

    // Pesquisar por "Alb"
    const inputBusca = screen.getByPlaceholderText('Buscar colaborador pelo nome...');
    fireEvent.change(inputBusca, { target: { value: 'Alb' } });

    expect(screen.getByText('Alberto')).toBeInTheDocument();
    expect(screen.queryByText('Bernardo')).not.toBeInTheDocument();
  });

  it('deve exibir a barra flutuante de acoes em lote ao selecionar multiplos colaboradores', async () => {
    (colaboradorService.listar as any).mockResolvedValue([
      { id: 1, nome: 'Alberto' },
      { id: 2, nome: 'Bernardo' }
    ]);

    render(<Colaboradores onSelectColaboradorForDisponibilidade={vi.fn()} />);

    // Encontrar checkboxes
    const checkboxes = await screen.findAllByRole('checkbox');
    
    // Selecionar Alberto e Bernardo clicando no checkbox do cabeçalho (selecionar todos)
    fireEvent.click(checkboxes[0]);

    // Deve aparecer a barra de lote: "2 selecionados"
    await screen.findByText(/selecionados/i);
    expect(screen.getByText('2', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Editar em Lote/i })).toBeInTheDocument();
  });

  it('deve ordenar cronologicamente os eventos no modal de edicao em lote na aba disponibilidade', async () => {
    const refPadrao = obterMesReferenciaPadrao();
    const currentYear = refPadrao.ano;
    const currentMonth = refPadrao.mes;
    const monthStr = String(currentMonth).padStart(2, '0');

    (colaboradorService.listar as any).mockResolvedValue([
      { id: 1, nome: 'Alberto' },
      { id: 2, nome: 'Bernardo' }
    ]);

    // Mockar eventos fora de ordem cronológica para o mês atual
    (eventoService.listar as any).mockResolvedValue([
      { id: 101, nome: 'Culto da Noite', data: `${currentYear}-${monthStr}-15`, horaInicio: '19:00:00' },
      { id: 102, nome: 'Missa da Manhã', data: `${currentYear}-${monthStr}-01`, horaInicio: '08:00:00' },
      { id: 103, nome: 'Missa do Meio-dia', data: `${currentYear}-${monthStr}-01`, horaInicio: '12:00:00' }
    ]);

    render(<Colaboradores onSelectColaboradorForDisponibilidade={vi.fn()} />);

    // Selecionar todos os colaboradores
    const checkboxes = await screen.findAllByRole('checkbox');
    fireEvent.click(checkboxes[0]);

    // Abrir modal de edição em lote
    const btnLote = await screen.findByRole('button', { name: /Editar em Lote/i });
    fireEvent.click(btnLote);

    // Mudar para aba "Disponibilidade Mensal"
    const tabDisp = screen.getByRole('button', { name: /Disponibilidade Mensal/i });
    fireEvent.click(tabDisp);

    // Aguardar o carregamento dos eventos
    await screen.findByText('Missa da Manhã');

    // Verificar se a ordem na renderização é: Missa da Manhã (01/08h), Missa do Meio-dia (01/12h), Culto da Noite (15/19h)
    const eventosRend = screen.getAllByText(/(Missa da Manhã|Missa do Meio-dia|Culto da Noite)/);
    expect(eventosRend[0].textContent).toBe('Missa da Manhã');
    expect(eventosRend[1].textContent).toBe('Missa do Meio-dia');
    expect(eventosRend[2].textContent).toBe('Culto da Noite');
  });

  it('deve alterar o perfil de disponibilidade via dropdown na linha e chamar api', async () => {
    (colaboradorService.listar as any).mockResolvedValue([
      { id: 1, nome: 'Alberto', perfilDisponibilidade: 'SEM_RESTRICAO' }
    ]);
    (colaboradorService.atualizarPerfil as any) = vi.fn().mockResolvedValue({
      id: 1,
      nome: 'Alberto',
      perfilDisponibilidade: 'SOMENTE_DOMINGOS'
    });

    render(<Colaboradores onSelectColaboradorForDisponibilidade={vi.fn()} />);

    await screen.findByText('Alberto');

    // Localizar seletor de perfil na linha
    const select = screen.getByDisplayValue('Sem restrição');
    fireEvent.change(select, { target: { value: 'SOMENTE_DOMINGOS' } });

    expect(colaboradorService.atualizarPerfil).toHaveBeenCalledWith(1, 'SOMENTE_DOMINGOS');
  });

  it('deve filtrar colaboradores pelo seletor de perfil', async () => {
    (colaboradorService.listar as any).mockResolvedValue([
      { id: 1, nome: 'Alberto Domingo', perfilDisponibilidade: 'SOMENTE_DOMINGOS' },
      { id: 2, nome: 'Bernardo Livre', perfilDisponibilidade: 'SEM_RESTRICAO' }
    ]);

    render(<Colaboradores onSelectColaboradorForDisponibilidade={vi.fn()} />);

    await screen.findByText('Alberto Domingo');
    expect(screen.getByText('Bernardo Livre')).toBeInTheDocument();

    // Mudar filtro de perfil para "Somente domingos"
    const filtroSelect = screen.getByDisplayValue('Todos os perfis');
    fireEvent.change(filtroSelect, { target: { value: 'SOMENTE_DOMINGOS' } });

    expect(screen.getByText('Alberto Domingo')).toBeInTheDocument();
    expect(screen.queryByText('Bernardo Livre')).not.toBeInTheDocument();
  });
});
