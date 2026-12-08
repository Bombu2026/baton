// Shared, display-only view of the gesture in progress. Input writes it, the renderer reads it.
// It never reaches the rules: only the released throw becomes an input event.

export interface AimPreview {
  readonly aim: number;
  readonly power: number;
}

export interface AimChannel {
  read(): AimPreview | null;
  write(preview: AimPreview | null): void;
}

export function createAimChannel(): AimChannel {
  let current: AimPreview | null = null;
  return {
    read: () => current,
    write: (preview) => {
      current = preview === null ? null : Object.freeze({ aim: preview.aim, power: preview.power });
    },
  };
}
