// Error reporting on the server starts here. Empty until a tool is chosen (infra.observability).
export type ErrorHooks = { hooks: { hook: (name: 'error', listener: (error: Error) => void) => unknown } };

export function observeServer(nitroApp: ErrorHooks): void {
  void nitroApp;
}
