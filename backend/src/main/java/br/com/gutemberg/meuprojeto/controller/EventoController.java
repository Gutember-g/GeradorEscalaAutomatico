package br.com.gutemberg.meuprojeto.controller;

import br.com.gutemberg.meuprojeto.dto.EventoDTO;
import br.com.gutemberg.meuprojeto.dto.ImportarEventosLoteRequestDTO;
import br.com.gutemberg.meuprojeto.dto.ImportarEventosLoteResponseDTO;
import br.com.gutemberg.meuprojeto.model.Evento;
import br.com.gutemberg.meuprojeto.model.Organizacao;
import br.com.gutemberg.meuprojeto.model.PlanoType;
import br.com.gutemberg.meuprojeto.repository.EventoRepository;
import br.com.gutemberg.meuprojeto.repository.OrganizacaoRepository;
import br.com.gutemberg.meuprojeto.security.SecurityUtils;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import jakarta.validation.Valid;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/eventos")
@CrossOrigin(origins = "*")
public class EventoController {

    private final EventoRepository eventoRepository;
    private final OrganizacaoRepository organizacaoRepository;

    public EventoController(EventoRepository eventoRepository, OrganizacaoRepository organizacaoRepository) {
        this.eventoRepository = eventoRepository;
        this.organizacaoRepository = organizacaoRepository;
    }

    @GetMapping
    public List<EventoDTO> listar(
            @RequestParam(required = false) Integer mes,
            @RequestParam(required = false) Integer ano,
            @RequestParam(required = false) String inicio,
            @RequestParam(required = false) String fim) {
        Long tenantId = SecurityUtils.getCurrentTenantId();
        if (tenantId == null) {
            return java.util.Collections.emptyList();
        }
        List<Evento> eventos;

        if (inicio != null && fim != null) {
            java.time.LocalDate dInicio = java.time.LocalDate.parse(inicio);
            java.time.LocalDate dFim = java.time.LocalDate.parse(fim);
            eventos = eventoRepository.findByOrganizacaoIdAndDataBetween(tenantId, dInicio, dFim);
        } else if (mes != null && ano != null) {
            if (mes < 1 || mes > 12) {
                throw new IllegalArgumentException("Mês deve estar entre 1 e 12");
            }
            java.time.LocalDate dInicio = java.time.LocalDate.of(ano, mes, 1);
            java.time.LocalDate dFim = dInicio.withDayOfMonth(dInicio.lengthOfMonth());
            eventos = eventoRepository.findByOrganizacaoIdAndDataBetween(tenantId, dInicio, dFim);
        } else {
            eventos = eventoRepository.findByOrganizacaoId(tenantId);
        }

        return eventos.stream()
                .sorted((e1, e2) -> {
                    int c = e1.getData().compareTo(e2.getData());
                    if (c != 0) return c;
                    return e1.getHoraInicio().compareTo(e2.getHoraInicio());
                })
                .map(this::convertToDTO)
                .collect(Collectors.toList());
    }

    @GetMapping("/{id}")
    public ResponseEntity<EventoDTO> buscarPorId(@PathVariable Long id) {
        Long tenantId = SecurityUtils.getCurrentTenantId();
        return eventoRepository.findByIdAndOrganizacaoId(id, tenantId)
                .map(this::convertToDTO)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @PostMapping
    public ResponseEntity<?> criar(@Valid @RequestBody EventoDTO dto) {
        Long tenantId = SecurityUtils.getCurrentTenantId();
        
        // 1. Verificar duplicados
        if (eventoRepository.existsByOrganizacaoIdAndNomeAndDataAndHoraInicio(tenantId, dto.getNome(), dto.getData(), dto.getHoraInicio())) {
            return ResponseEntity.badRequest().body(java.util.Map.of("message", "Já existe um evento cadastrado com o mesmo nome, data e horário de início."));
        }
        
        // 2. Verificar limites de plano
        br.com.gutemberg.meuprojeto.model.Organizacao org = organizacaoRepository.findById(tenantId)
                .orElseThrow(() -> new RuntimeException("Organização não encontrada"));
                
        if (org.getPlano() != br.com.gutemberg.meuprojeto.model.PlanoType.ILIMITADO) {
            java.time.LocalDate targetDate = dto.getData();
            java.time.LocalDate startOfMonth = targetDate.withDayOfMonth(1);
            java.time.LocalDate endOfMonth = targetDate.withDayOfMonth(targetDate.lengthOfMonth());
            
            long eventCountThisMonth = eventoRepository.countByOrganizacaoIdAndDataBetween(tenantId, startOfMonth, endOfMonth);
            
            if (org.getPlano() == br.com.gutemberg.meuprojeto.model.PlanoType.GRATUITO && eventCountThisMonth >= 15) {
                return ResponseEntity.badRequest().body(java.util.Map.of("message", "Limite de eventos para o mês excedido para o plano Gratuito (máximo 15)."));
            }
            if (org.getPlano() == br.com.gutemberg.meuprojeto.model.PlanoType.PRO && eventCountThisMonth >= 100) {
                return ResponseEntity.badRequest().body(java.util.Map.of("message", "Limite de eventos para o mês excedido para o plano Pro (máximo 100)."));
            }
        }
        
        Evento evento = convertToEntity(dto);
        evento.setOrganizacao(org);
        Evento salvo = eventoRepository.save(evento);
        return ResponseEntity.status(HttpStatus.CREATED).body(convertToDTO(salvo));
    }

    @PostMapping("/importar-lote")
    @Transactional
    public ResponseEntity<?> importarEmLote(@Valid @RequestBody ImportarEventosLoteRequestDTO request) {
        Long tenantId = SecurityUtils.getCurrentTenantId();
        if (tenantId == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Organização não autenticada."));
        }

        List<EventoDTO> recebidos = request.getEventos();
        if (recebidos == null || recebidos.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Nenhum evento informado para importação."));
        }

        Organizacao org = organizacaoRepository.findById(tenantId)
                .orElseThrow(() -> new RuntimeException("Organização não encontrada"));

        boolean atualizarExistentes = Boolean.TRUE.equals(request.getAtualizarExistentes());

        // 1. Deduplicar payload preservando a ordem (última ocorrência vence em caso de duplicata na planilha)
        Map<String, EventoDTO> unicosPayload = new LinkedHashMap<>();
        int duplicadosNoPayload = 0;
        LocalDate minData = null;
        LocalDate maxData = null;

        for (EventoDTO dto : recebidos) {
            String nomeLimpo = dto.getNome() != null ? dto.getNome().trim() : "";
            LocalDate data = dto.getData();
            LocalTime hora = dto.getHoraInicio();
            if (nomeLimpo.isEmpty() || data == null || hora == null) {
                continue;
            }
            dto.setNome(nomeLimpo);
            if (dto.getCorLiturgica() != null && dto.getCorLiturgica().trim().isEmpty()) {
                dto.setCorLiturgica(null);
            } else if (dto.getCorLiturgica() != null) {
                dto.setCorLiturgica(dto.getCorLiturgica().trim());
            }
            int vagas = (dto.getVagasNecessarias() != null && dto.getVagasNecessarias() >= 1)
                    ? dto.getVagasNecessarias() : 1;
            dto.setVagasNecessarias(vagas);

            String chave = buildEventKey(nomeLimpo, data, hora);
            if (unicosPayload.containsKey(chave)) {
                duplicadosNoPayload++;
            }
            unicosPayload.put(chave, dto);

            if (minData == null || data.isBefore(minData)) minData = data;
            if (maxData == null || data.isAfter(maxData)) maxData = data;
        }

        if (unicosPayload.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Nenhum evento válido encontrado para importação."));
        }

        // 2. Buscar eventos existentes no intervalo inteiro em uma única consulta
        List<Evento> existentes = eventoRepository.findByOrganizacaoIdAndDataBetween(tenantId, minData, maxData);
        Map<String, Evento> existentesMap = new HashMap<>();
        for (Evento e : existentes) {
            existentesMap.put(buildEventKey(e.getNome(), e.getData(), e.getHoraInicio()), e);
        }

        // 3. Controle de limites do plano por mês (consultado sob demanda por YearMonth)
        Map<YearMonth, Long> contagemPorMes = new HashMap<>();
        List<Evento> paraSalvar = new ArrayList<>();
        List<String> erros = new ArrayList<>();
        int criados = 0;
        int atualizados = 0;
        int ignorados = duplicadosNoPayload;

        for (Map.Entry<String, EventoDTO> entry : unicosPayload.entrySet()) {
            String chave = entry.getKey();
            EventoDTO dto = entry.getValue();
            Evento existente = existentesMap.get(chave);

            if (existente != null) {
                if (atualizarExistentes) {
                    existente.setNome(dto.getNome());
                    existente.setVagasNecessarias(dto.getVagasNecessarias());
                    existente.setCorLiturgica(dto.getCorLiturgica());
                    paraSalvar.add(existente);
                    atualizados++;
                } else {
                    ignorados++;
                }
                continue;
            }

            // Verificar limite do plano apenas para novos eventos
            if (org.getPlano() != PlanoType.ILIMITADO) {
                YearMonth ym = YearMonth.from(dto.getData());
                long countMes = contagemPorMes.computeIfAbsent(ym, key ->
                        eventoRepository.countByOrganizacaoIdAndDataBetween(
                                tenantId, key.atDay(1), key.atEndOfMonth()));

                if (org.getPlano() == PlanoType.GRATUITO && countMes >= 15) {
                    erros.add(String.format(
                            "Limite do plano Gratuito (15 eventos/mês) atingido em %02d/%d. Evento \"%s\" (%s) não criado.",
                            ym.getMonthValue(), ym.getYear(), dto.getNome(), dto.getData()));
                    continue;
                }
                if (org.getPlano() == PlanoType.PRO && countMes >= 100) {
                    erros.add(String.format(
                            "Limite do plano Pro (100 eventos/mês) atingido em %02d/%d. Evento \"%s\" (%s) não criado.",
                            ym.getMonthValue(), ym.getYear(), dto.getNome(), dto.getData()));
                    continue;
                }
                contagemPorMes.put(ym, countMes + 1);
            }

            Evento novo = convertToEntity(dto);
            novo.setId(null);
            novo.setOrganizacao(org);
            paraSalvar.add(novo);
            existentesMap.put(chave, novo);
            criados++;
        }

        List<EventoDTO> salvosDTO = paraSalvar.isEmpty()
                ? new ArrayList<>()
                : eventoRepository.saveAll(paraSalvar).stream()
                        .map(this::convertToDTO)
                        .collect(Collectors.toList());

        ImportarEventosLoteResponseDTO response = new ImportarEventosLoteResponseDTO(
                criados,
                atualizados,
                ignorados,
                salvosDTO,
                erros
        );
        return ResponseEntity.ok(response);
    }

    private String buildEventKey(String nome, LocalDate data, LocalTime horaInicio) {
        String nomeNorm = nome != null ? nome.trim().toLowerCase(Locale.ROOT) : "";
        LocalTime horaNorm = horaInicio != null ? horaInicio.withSecond(0).withNano(0) : LocalTime.MIDNIGHT;
        return nomeNorm + "|" + data + "|" + horaNorm;
    }

    @PutMapping("/{id}")
    public ResponseEntity<EventoDTO> atualizar(@PathVariable Long id, @Valid @RequestBody EventoDTO dto) {
        Long tenantId = SecurityUtils.getCurrentTenantId();
        return eventoRepository.findByIdAndOrganizacaoId(id, tenantId)
                .map(evento -> {
                    eventoRepository.findByOrganizacaoIdAndNomeAndDataAndHoraInicio(tenantId, dto.getNome(), dto.getData(), dto.getHoraInicio())
                            .ifPresent(existing -> {
                                if (!existing.getId().equals(id)) {
                                    throw new IllegalArgumentException("Já existe outro evento cadastrado com o mesmo nome, data e horário de início.");
                                }
                            });

                    evento.setNome(dto.getNome());
                    evento.setData(dto.getData());
                    evento.setHoraInicio(dto.getHoraInicio());
                    evento.setVagasNecessarias(dto.getVagasNecessarias());
                    evento.setCorLiturgica(dto.getCorLiturgica());
                    
                    Evento atualizado = eventoRepository.save(evento);
                    return ResponseEntity.ok(convertToDTO(atualizado));
                })
                .orElse(ResponseEntity.notFound().build());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deletar(@PathVariable Long id) {
        Long tenantId = SecurityUtils.getCurrentTenantId();
        return eventoRepository.findByIdAndOrganizacaoId(id, tenantId)
                .map(evento -> {
                    eventoRepository.delete(evento);
                    return ResponseEntity.noContent().<Void>build();
                })
                .orElse(ResponseEntity.notFound().build());
    }

    private EventoDTO convertToDTO(Evento e) {
        return EventoDTO.builder()
                .id(e.getId())
                .nome(e.getNome())
                .data(e.getData())
                .horaInicio(e.getHoraInicio())
                .vagasNecessarias(e.getVagasNecessarias())
                .corLiturgica(e.getCorLiturgica())
                .build();
    }

    private Evento convertToEntity(EventoDTO dto) {
        return Evento.builder()
                .id(dto.getId())
                .nome(dto.getNome())
                .data(dto.getData())
                .horaInicio(dto.getHoraInicio())
                .vagasNecessarias(dto.getVagasNecessarias() != null ? dto.getVagasNecessarias() : 1)
                .corLiturgica(dto.getCorLiturgica())
                .build();
    }
}
