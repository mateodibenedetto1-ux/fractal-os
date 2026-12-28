-- 021 · Alumnos del programa Fractal (consultoría grupal evergreen)
-- Un tercer tipo de cliente: 'fractal'. Su onboarding, diagnóstico y check-ins viven en client_brain (claves onb.*, dx.*, fx.*)
-- y en documents; no hacen falta tablas nuevas.

alter table organizations drop constraint if exists organizations_segment_check;
alter table organizations add constraint organizations_segment_check check (segment in ('b2b', 'consulting', 'fractal'));
