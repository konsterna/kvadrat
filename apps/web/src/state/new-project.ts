import { applyCommand } from '@kvadrat/domain/commands';
import type { DomainError } from '@kvadrat/domain/errors';
import type { Preset } from '@kvadrat/domain/preset';
import { isPresetSlot } from '@kvadrat/domain/primitives';
import type { Project } from '@kvadrat/domain/project';
import { createEmptyProject } from '@kvadrat/domain/project';
import * as E from 'fp-ts/lib/Either.js';
import type { Either } from 'fp-ts/lib/Either.js';

/**
 * A new project as the specification states it: the domain's empty
 * project, which knows no sounds, with the factory presets a shell
 * injects standing in the first slots. Installed through the
 * domain's own preset-slot commands, so a new project is judged by
 * the same rules as any edit, and the slots after the factory ones
 * stay empty. Without this a new song's tracks all name an empty
 * slot and nothing written in it could sound.
 */
export const newProjectWithFactoryPresets = (
  title: string,
  factory: readonly Preset[],
): Either<DomainError, Project> =>
  factory.reduce<Either<DomainError, Project>>(
    (standing, preset, index) =>
      E.chain((project: Project) =>
        isPresetSlot(index)
          ? applyCommand(project, {
              kind: 'set-preset-slot',
              slot: index,
              state: { kind: 'occupied', preset },
            })
          : E.right(project),
      )(standing),
    createEmptyProject(title),
  );
