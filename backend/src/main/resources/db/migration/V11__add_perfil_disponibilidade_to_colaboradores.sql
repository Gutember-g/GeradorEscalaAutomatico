-- V11: Adicionar perfil de disponibilidade e horários de domingo aos colaboradores
ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS perfil_disponibilidade VARCHAR(50) DEFAULT 'SEM_RESTRICAO';
ALTER TABLE colaboradores ADD COLUMN IF NOT EXISTS horarios_domingo TEXT;

UPDATE colaboradores SET perfil_disponibilidade = 'SEM_RESTRICAO' WHERE perfil_disponibilidade IS NULL;
