package br.com.gutemberg.meuprojeto.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;

import java.util.List;

public class ImportarEventosLoteRequestDTO {

    @NotEmpty(message = "A lista de eventos para importação não pode ser vazia")
    private List<@Valid EventoDTO> eventos;

    private Boolean atualizarExistentes = true;

    public ImportarEventosLoteRequestDTO() {
    }

    public ImportarEventosLoteRequestDTO(List<EventoDTO> eventos, Boolean atualizarExistentes) {
        this.eventos = eventos;
        this.atualizarExistentes = atualizarExistentes != null ? atualizarExistentes : true;
    }

    public List<EventoDTO> getEventos() {
        return eventos;
    }

    public void setEventos(List<EventoDTO> eventos) {
        this.eventos = eventos;
    }

    public Boolean getAtualizarExistentes() {
        return atualizarExistentes != null ? atualizarExistentes : true;
    }

    public void setAtualizarExistentes(Boolean atualizarExistentes) {
        this.atualizarExistentes = atualizarExistentes != null ? atualizarExistentes : true;
    }
}
