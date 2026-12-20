import type { Project, SectionDefinition } from '@kvadrat/domain/project';

/**
 * The reusable parts read off the one project, purely (ADR 0028):
 * each definition whole, with what a list of parts states beside it
 * - how many placements it holds and how many times the sequence
 * sounds it. An unused part states zero instances rather than
 * hiding, because a part not yet sequenced is material, not an
 * error. Editing a part is the sections interface's own work; this
 * is only the reading its entry stands on.
 */

/** One part as its row states it: the definition, its size, its returns. */
export type SectionDefinitionRow = {
  readonly definition: SectionDefinition;
  readonly placements: number;
  readonly instances: number;
};

/** Every part of the song, in definition order, returns counted. */
export const sectionDefinitionRows = (project: Project): readonly SectionDefinitionRow[] =>
  project.sectionDefinitions.map((definition) => ({
    definition,
    placements: definition.placements.length,
    instances: project.sequence.filter((instance) => instance.section === definition.id).length,
  }));
