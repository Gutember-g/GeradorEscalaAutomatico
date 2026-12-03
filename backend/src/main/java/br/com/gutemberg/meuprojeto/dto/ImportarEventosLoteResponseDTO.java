package br.com.gutemberg.meuprojeto.dto;

import java.util.ArrayList;
import java.util.List;

public class ImportarEventosLoteResponseDTO {

    private int criados;
    private int atualizados;
    private int ignorados;
    private List<EventoDTO> eventosSalvos = new ArrayList<>();
    private List<String> erros = new ArrayList<>();

    public ImportarEventosLoteResponseDTO() {
    }

    public ImportarEventosLoteResponseDTO(
            int criados,
            int atualizados,
            int ignorados,
            List<EventoDTO> eventosSalvos,
            List<String> erros) {
        this.criados = criados;
        this.atualizados = atualizados;
        this.ignorados = ignorados;
        this.eventosSalvos = eventosSalvos != null ? eventosSalvos : new ArrayList<>();
        this.erros = erros != null ? erros : new ArrayList<>();
    }

    public int getCriados() {
        return criados;
    }

    public void setCriados(int criados) {
        this.criados = criados;
    }

    public int getAtualizados() {
        return atualizados;
    }

    public void setAtualizados(int atualizados) {
        this.atualizados = atualizados;
    }

    public int getIgnorados() {
        return ignorados;
    }

    public void setIgnorados(int ignorados) {
        this.ignorados = ignorados;
    }

    public List<EventoDTO> getEventosSalvos() {
        return eventosSalvos;
    }

    public void setEventosSalvos(List<EventoDTO> eventosSalvos) {
        this.eventosSalvos = eventosSalvos;
    }

    public List<String> getErros() {
        return erros;
    }

    public void setErros(List<String> erros) {
        this.erros = erros;
    }
}
