package br.com.gutemberg.meuprojeto.controller;

import br.com.gutemberg.meuprojeto.dto.EventoDTO;
import br.com.gutemberg.meuprojeto.dto.ImportarEventosLoteRequestDTO;
import br.com.gutemberg.meuprojeto.dto.ImportarEventosLoteResponseDTO;
import br.com.gutemberg.meuprojeto.model.Evento;
import br.com.gutemberg.meuprojeto.model.Organizacao;
import br.com.gutemberg.meuprojeto.model.PlanoType;
import br.com.gutemberg.meuprojeto.repository.EventoRepository;
import br.com.gutemberg.meuprojeto.repository.OrganizacaoRepository;
import br.com.gutemberg.meuprojeto.security.UsuarioPrincipal;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

public class EventoControllerTest {

    private EventoController controller;
    private EventoRepository eventoRepository;
    private OrganizacaoRepository organizacaoRepository;

    @BeforeEach
    public void setUp() {
        eventoRepository = Mockito.mock(EventoRepository.class);
        organizacaoRepository = Mockito.mock(OrganizacaoRepository.class);
        controller = new EventoController(eventoRepository, organizacaoRepository);

        UsuarioPrincipal principal = new UsuarioPrincipal(
                1L, "Voluntário Teste", "user@test.com", "senha", 1L, true, 1,
                List.of(new SimpleGrantedAuthority("ROLE_USER"))
        );
        UsernamePasswordAuthenticationToken auth = new UsernamePasswordAuthenticationToken(
                principal, null, principal.getAuthorities()
        );
        SecurityContextHolder.getContext().setAuthentication(auth);
    }

    @Test
    public void testCriarEventoComSucesso() {
        // Arrange
        Organizacao org = Organizacao.builder().id(1L).plano(PlanoType.GRATUITO).build();
        when(organizacaoRepository.findById(1L)).thenReturn(Optional.of(org));
        
        LocalDate data = LocalDate.of(2026, 8, 15);
        when(eventoRepository.existsByOrganizacaoIdAndNomeAndDataAndHoraInicio(eq(1L), any(), any(), any())).thenReturn(false);
        when(eventoRepository.countByOrganizacaoIdAndDataBetween(eq(1L), any(), any())).thenReturn(5L);

        EventoDTO dto = EventoDTO.builder()
                .nome("Missa Dominical")
                .data(data)
                .horaInicio(LocalTime.of(10, 0))
                .vagasNecessarias(2)
                .corLiturgica("VERDE")
                .build();

        Evento mockSalvo = Evento.builder()
                .id(200L)
                .nome("Missa Dominical")
                .data(data)
                .horaInicio(LocalTime.of(10, 0))
                .vagasNecessarias(2)
                .corLiturgica("VERDE")
                .build();
        when(eventoRepository.save(any(Evento.class))).thenReturn(mockSalvo);

        // Act
        ResponseEntity<?> response = controller.criar(dto);

        // Assert
        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        EventoDTO result = (EventoDTO) response.getBody();
        assertEquals("Missa Dominical", result.getNome());
    }

    @Test
    public void testBloquearCriacaoQuandoEstourarLimitePlanoGratuito() {
        // Arrange
        Organizacao org = Organizacao.builder().id(1L).plano(PlanoType.GRATUITO).build();
        when(organizacaoRepository.findById(1L)).thenReturn(Optional.of(org));

        LocalDate data = LocalDate.of(2026, 8, 15);
        when(eventoRepository.existsByOrganizacaoIdAndNomeAndDataAndHoraInicio(eq(1L), any(), any(), any())).thenReturn(false);
        // Já possui 15 eventos neste mês (limite do gratuito)
        when(eventoRepository.countByOrganizacaoIdAndDataBetween(eq(1L), any(), any())).thenReturn(15L);

        EventoDTO dto = EventoDTO.builder()
                .nome("Adoração")
                .data(data)
                .horaInicio(LocalTime.of(19, 30))
                .vagasNecessarias(1)
                .build();

        // Act
        ResponseEntity<?> response = controller.criar(dto);

        // Assert
        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        assertEquals("Limite de eventos para o mês excedido para o plano Gratuito (máximo 15).", body.get("message"));
    }

    @Test
    public void testBloquearCriacaoQuandoEstourarLimitePlanoPro() {
        // Arrange
        Organizacao org = Organizacao.builder().id(1L).plano(PlanoType.PRO).build();
        when(organizacaoRepository.findById(1L)).thenReturn(Optional.of(org));

        LocalDate data = LocalDate.of(2026, 8, 15);
        when(eventoRepository.existsByOrganizacaoIdAndNomeAndDataAndHoraInicio(eq(1L), any(), any(), any())).thenReturn(false);
        // Já possui 100 eventos neste mês (limite do Pro)
        when(eventoRepository.countByOrganizacaoIdAndDataBetween(eq(1L), any(), any())).thenReturn(100L);

        EventoDTO dto = EventoDTO.builder()
                .nome("Adoração")
                .data(data)
                .horaInicio(LocalTime.of(19, 30))
                .vagasNecessarias(1)
                .build();

        // Act
        ResponseEntity<?> response = controller.criar(dto);

        // Assert
        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        assertEquals("Limite de eventos para o mês excedido para o plano Pro (máximo 100).", body.get("message"));
    }

    @Test
    public void testImportarEmLoteCriaNovosEAtualizaExistentes() {
        Organizacao org = Organizacao.builder().id(1L).plano(PlanoType.ILIMITADO).build();
        when(organizacaoRepository.findById(1L)).thenReturn(Optional.of(org));

        Evento existente = Evento.builder()
                .id(10L)
                .nome("2º Domingo Advento")
                .data(LocalDate.of(2026, 12, 6))
                .horaInicio(LocalTime.of(9, 0))
                .vagasNecessarias(2)
                .corLiturgica("Verde")
                .organizacao(org)
                .build();

        when(eventoRepository.findByOrganizacaoIdAndDataBetween(
                eq(1L), eq(LocalDate.of(2026, 12, 4)), eq(LocalDate.of(2027, 1, 3))))
                .thenReturn(List.of(existente));

        when(eventoRepository.saveAll(anyList())).thenAnswer(inv -> inv.getArgument(0));

        ImportarEventosLoteRequestDTO req = new ImportarEventosLoteRequestDTO(
                List.of(
                        EventoDTO.builder()
                                .nome("Missa Apostolado da oração")
                                .data(LocalDate.of(2026, 12, 4))
                                .horaInicio(LocalTime.of(8, 0))
                                .vagasNecessarias(1)
                                .corLiturgica("Roxo")
                                .build(),
                        EventoDTO.builder()
                                .nome("2º domingo advento")
                                .data(LocalDate.of(2026, 12, 6))
                                .horaInicio(LocalTime.of(9, 0))
                                .vagasNecessarias(3)
                                .corLiturgica("Roxo")
                                .build(),
                        EventoDTO.builder()
                                .nome("Solenidade - Epifania do Senhor")
                                .data(LocalDate.of(2027, 1, 3))
                                .horaInicio(LocalTime.of(9, 0))
                                .vagasNecessarias(3)
                                .corLiturgica("Branco")
                                .build()
                ),
                true
        );

        ResponseEntity<?> response = controller.importarEmLote(req);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        ImportarEventosLoteResponseDTO body = (ImportarEventosLoteResponseDTO) response.getBody();
        assertEquals(2, body.getCriados());
        assertEquals(1, body.getAtualizados());
        assertEquals(0, body.getIgnorados());
        assertTrue(body.getErros().isEmpty());
        assertEquals(3, existente.getVagasNecessarias());
        assertEquals("Roxo", existente.getCorLiturgica());
    }

    @Test
    public void testImportarEmLoteRespeitaLimitePlanoGratuitoPorMes() {
        Organizacao org = Organizacao.builder().id(1L).plano(PlanoType.GRATUITO).build();
        when(organizacaoRepository.findById(1L)).thenReturn(Optional.of(org));
        when(eventoRepository.findByOrganizacaoIdAndDataBetween(eq(1L), any(), any())).thenReturn(List.of());
        // Dezembro já tem 14 eventos (só cabe mais 1); Janeiro tem 0
        when(eventoRepository.countByOrganizacaoIdAndDataBetween(
                eq(1L), eq(LocalDate.of(2026, 12, 1)), eq(LocalDate.of(2026, 12, 31))))
                .thenReturn(14L);
        when(eventoRepository.countByOrganizacaoIdAndDataBetween(
                eq(1L), eq(LocalDate.of(2027, 1, 1)), eq(LocalDate.of(2027, 1, 31))))
                .thenReturn(0L);
        when(eventoRepository.saveAll(anyList())).thenAnswer(inv -> inv.getArgument(0));

        ImportarEventosLoteRequestDTO req = new ImportarEventosLoteRequestDTO(
                List.of(
                        EventoDTO.builder()
                                .nome("Missa 1 Dez")
                                .data(LocalDate.of(2026, 12, 6))
                                .horaInicio(LocalTime.of(9, 0))
                                .vagasNecessarias(3)
                                .build(),
                        EventoDTO.builder()
                                .nome("Missa 2 Dez")
                                .data(LocalDate.of(2026, 12, 6))
                                .horaInicio(LocalTime.of(11, 0))
                                .vagasNecessarias(3)
                                .build(),
                        EventoDTO.builder()
                                .nome("Missa 1 Jan")
                                .data(LocalDate.of(2027, 1, 3))
                                .horaInicio(LocalTime.of(9, 0))
                                .vagasNecessarias(3)
                                .build()
                ),
                true
        );

        ResponseEntity<?> response = controller.importarEmLote(req);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        ImportarEventosLoteResponseDTO body = (ImportarEventosLoteResponseDTO) response.getBody();
        assertEquals(2, body.getCriados()); // 1 em Dez + 1 em Jan
        assertEquals(1, body.getErros().size());
        assertTrue(body.getErros().get(0).contains("12/2026"));
    }
}
