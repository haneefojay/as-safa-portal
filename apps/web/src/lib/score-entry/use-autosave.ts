'use client';

import * as React from 'react';
import { AutosaveController, type AutosaveOptions, type RunResult } from './autosave';

/**
 * React wrapper around `AutosaveController`. `run` may change every render (it reads the latest
 * state); the controller always calls the newest one.
 */
export function useAutosave(
  run: () => Promise<RunResult>,
  options: Omit<AutosaveOptions, 'run'> = {},
) {
  const [controller] = React.useState(() => new AutosaveController({ ...options, run }));
  React.useEffect(() => {
    controller.setRun(run);
  });
  React.useEffect(() => {
    controller.resume();
    return () => controller.stop();
  }, [controller]);

  const status = React.useSyncExternalStore(
    controller.subscribe,
    controller.getStatus,
    controller.getStatus,
  );
  return { controller, status };
}
