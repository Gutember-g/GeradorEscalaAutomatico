package br.com.gutemberg.meuprojeto.controller;

import br.com.gutemberg.meuprojeto.dto.ColaboradorDTO;
import br.com.gutemberg.meuprojeto.model.Colaborador;
import br.com.gutemberg.meuprojeto.model.Organizacao;
import br.com.gutemberg.meuprojeto.model.PlanoType;
import br.com.gutemberg.meuprojeto.repository.ColaboradorRepository;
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

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

public class ColaboradorControllerTest {

    private ColaboradorController controller;
    private ColaboradorRepository colaboradorRepository;
    private OrganizacaoRepository organizacaoRepository;

    @BeforeEach
    public void setUp() {
        colaboradorRepository = Mockito.mock(ColaboradorRepository.class);
        organizacaoRepository = Mockito.mock(OrganizacaoRepository.class);
        controller = new ColaboradorController(colaboradorRepository, null, null, organizacaoRepository);

        // Configurar usuário mockado no SecurityContext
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
    public void testCriarColaboradorComSucesso() {
        // Arrange
        Organizacao org = Organizacao.builder().id(1L).plano(PlanoType.GRATUITO).build();
        when(organizacaoRepository.findById(1L)).thenReturn(Optional.of(org));
        when(colaboradorRepository.countByOrganizacaoId(1L)).thenReturn(5L);

        ColaboradorDTO dto = ColaboradorDTO.builder().nome("Maria Silva").telefone("9999-9999").build();
        Colaborador mockSalvo = Colaborador.builder().id(100L).nome("Maria Silva").telefone("9999-9999").build();
        when(colaboradorRepository.save(any(Colaborador.class))).thenReturn(mockSalvo);

        // Act
        ResponseEntity<?> response = controller.criar(dto);

        // Assert
        assertEquals(HttpStatus.CREATED, response.getStatusCode());
        ColaboradorDTO result = (ColaboradorDTO) response.getBody();
        assertEquals("Maria Silva", result.getNome());
    }

    @Test
    public void testBloquearCriacaoQuandoEstourarLimitePlanoGratuito() {
        // Arrange
        Organizacao org = Organizacao.builder().id(1L).plano(PlanoType.GRATUITO).build();
        when(organizacaoRepository.findById(1L)).thenReturn(Optional.of(org));
        // Já possui 10 colaboradores (limite do gratuito)
        when(colaboradorRepository.countByOrganizacaoId(1L)).thenReturn(10L);

        ColaboradorDTO dto = ColaboradorDTO.builder().nome("Pedro Alves").telefone("8888-8888").build();

        // Act
        ResponseEntity<?> response = controller.criar(dto);

        // Assert
        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        assertEquals("Limite de colaboradores atingido para o plano Gratuito (máximo 10).", body.get("message"));
    }

    @Test
    public void testBloquearCriacaoQuandoEstourarLimitePlanoPro() {
        // Arrange
        Organizacao org = Organizacao.builder().id(1L).plano(PlanoType.PRO).build();
        when(organizacaoRepository.findById(1L)).thenReturn(Optional.of(org));
        // Já possui 50 colaboradores (limite do Pro)
        when(colaboradorRepository.countByOrganizacaoId(1L)).thenReturn(50L);

        ColaboradorDTO dto = ColaboradorDTO.builder().nome("Pedro Alves").telefone("8888-8888").build();

        // Act
        ResponseEntity<?> response = controller.criar(dto);

        // Assert
        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        assertEquals("Limite de colaboradores atingido para o plano Pro (máximo 50).", body.get("message"));
    }

    @Test
    public void testBloquearCircularPartnership() {
        // Arrange
        Organizacao org = Organizacao.builder().id(1L).plano(PlanoType.ILIMITADO).build();
        when(organizacaoRepository.findById(1L)).thenReturn(Optional.of(org));

        // Tentar cadastrar com o mesmo ID em ambas as listas de preferência e exclusão
        List<Long> naoTrabalhar = List.of(2L);
        List<Long> prefTrabalhar = List.of(2L);

        ColaboradorDTO dto = ColaboradorDTO.builder()
                .nome("Thiago")
                .telefone("7777-7777")
                .naoTrabalharCom(naoTrabalhar)
                .preferenciaTrabalharCom(prefTrabalhar)
                .build();

        // Act
        ResponseEntity<?> response = controller.criar(dto);

        // Assert
        assertEquals(HttpStatus.BAD_REQUEST, response.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) response.getBody();
        assertEquals("Um colaborador não pode estar nas listas de 'Não trabalhar com' e 'Preferência de trabalho' ao mesmo tempo.", body.get("message"));
    }

    @Test
    public void testReciprocidadeAdicionarERemoverConflito() {
        // Arrange
        Colaborador joao = Colaborador.builder().id(1L).nome("João").naoTrabalharCom(new ArrayList<>()).preferenciaTrabalharCom(new ArrayList<>()).build();
        Colaborador maria = Colaborador.builder().id(2L).nome("Maria").naoTrabalharCom(new ArrayList<>()).preferenciaTrabalharCom(new ArrayList<>()).build();

        when(colaboradorRepository.findByOrganizacaoId(1L)).thenReturn(List.of(joao, maria));
        when(colaboradorRepository.findByIdAndOrganizacaoId(1L, 1L)).thenReturn(Optional.of(joao));
        when(colaboradorRepository.findByIdAndOrganizacaoId(2L, 1L)).thenReturn(Optional.of(maria));
        when(colaboradorRepository.save(any(Colaborador.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // Act 1: João marca Maria em naoTrabalharCom
        ColaboradorDTO dtoAdicionar = ColaboradorDTO.builder().id(1L).nome("João").naoTrabalharCom(List.of(2L)).build();
        ResponseEntity<?> respAdd = controller.atualizar(1L, dtoAdicionar);

        // Assert 1: Maria deve conter 1L em naoTrabalharCom
        assertEquals(HttpStatus.OK, respAdd.getStatusCode());
        assertEquals(List.of(1L), maria.getNaoTrabalharCom());

        // Act 2: João desmarca Maria
        ColaboradorDTO dtoRemover = ColaboradorDTO.builder().id(1L).nome("João").naoTrabalharCom(new ArrayList<>()).build();
        ResponseEntity<?> respRem = controller.atualizar(1L, dtoRemover);

        // Assert 2: Maria não deve mais conter 1L em naoTrabalharCom
        assertEquals(HttpStatus.OK, respRem.getStatusCode());
        assertEquals(0, maria.getNaoTrabalharCom().size());
    }

    @Test
    public void testReciprocidadeAdicionarERemoverParceria() {
        // Arrange
        Colaborador joao = Colaborador.builder().id(1L).nome("João").naoTrabalharCom(new ArrayList<>()).preferenciaTrabalharCom(new ArrayList<>()).build();
        Colaborador maria = Colaborador.builder().id(2L).nome("Maria").naoTrabalharCom(new ArrayList<>()).preferenciaTrabalharCom(new ArrayList<>()).build();

        when(colaboradorRepository.findByOrganizacaoId(1L)).thenReturn(List.of(joao, maria));
        when(colaboradorRepository.findByIdAndOrganizacaoId(1L, 1L)).thenReturn(Optional.of(joao));
        when(colaboradorRepository.findByIdAndOrganizacaoId(2L, 1L)).thenReturn(Optional.of(maria));
        when(colaboradorRepository.save(any(Colaborador.class))).thenAnswer(invocation -> invocation.getArgument(0));

        // Act 1: João marca Maria em preferenciaTrabalharCom
        ColaboradorDTO dtoAdicionar = ColaboradorDTO.builder().id(1L).nome("João").preferenciaTrabalharCom(List.of(2L)).build();
        ResponseEntity<?> respAdd = controller.atualizar(1L, dtoAdicionar);

        // Assert 1: Maria deve conter 1L em preferenciaTrabalharCom
        assertEquals(HttpStatus.OK, respAdd.getStatusCode());
        assertEquals(List.of(1L), maria.getPreferenciaTrabalharCom());

        // Act 2: João desmarca Maria das parcerias
        ColaboradorDTO dtoRemover = ColaboradorDTO.builder().id(1L).nome("João").preferenciaTrabalharCom(new ArrayList<>()).build();
        ResponseEntity<?> respRem = controller.atualizar(1L, dtoRemover);

        // Assert 2: Maria não deve mais conter 1L em preferenciaTrabalharCom
        assertEquals(HttpStatus.OK, respRem.getStatusCode());
        assertEquals(0, maria.getPreferenciaTrabalharCom().size());
    }

    @Test
    public void testAtualizarPerfilIndividual() {
        Colaborador joao = Colaborador.builder().id(1L).nome("João").build();
        when(colaboradorRepository.findByIdAndOrganizacaoId(1L, 1L)).thenReturn(Optional.of(joao));
        when(colaboradorRepository.save(any(Colaborador.class))).thenAnswer(invocation -> invocation.getArgument(0));

        ResponseEntity<?> response = controller.atualizarPerfil(1L, Map.of(
                "perfilDisponibilidade", "SOMENTE_DOMINGOS_HORARIOS",
                "horariosDomingo", List.of("07:00", "09:00")
        ));

        assertEquals(HttpStatus.OK, response.getStatusCode());
        ColaboradorDTO dto = (ColaboradorDTO) response.getBody();
        assertEquals("SOMENTE_DOMINGOS_HORARIOS", dto.getPerfilDisponibilidade());
        assertEquals(List.of("07:00", "09:00"), dto.getHorariosDomingo());
    }

    @Test
    public void testAtualizarPerfilEmLote() {
        Colaborador joao = Colaborador.builder().id(1L).nome("João").build();
        Colaborador maria = Colaborador.builder().id(2L).nome("Maria").build();
        when(colaboradorRepository.findByOrganizacaoId(1L)).thenReturn(List.of(joao, maria));

        ColaboradorController.PerfilLoteDTO lote = new ColaboradorController.PerfilLoteDTO();
        lote.setIds(List.of(1L, 2L));
        lote.setPerfilDisponibilidade("SOMENTE_DOMINGOS");

        ResponseEntity<?> response = controller.atualizarPerfilEmLote(lote);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertEquals("SOMENTE_DOMINGOS", joao.getPerfilDisponibilidade());
        assertEquals("SOMENTE_DOMINGOS", maria.getPerfilDisponibilidade());
    }
}
