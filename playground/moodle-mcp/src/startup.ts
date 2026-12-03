export type StartupStep =
  | "reading configuration"
  | "reading password from OS credential storage"
  | "authenticating with Moodle"
  | "connecting MCP transport";

/** Bound startup and identify the pending step without logging credentials. */
export async function startup(
  run: (
    step: (value: StartupStep) => void,
    signal: AbortSignal,
  ) => Promise<void>,
): Promise<void> {
  let step: StartupStep = "reading configuration";
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Moodle MCP failed: timed out after 5s while ${step}.`));
    }, 5_000);
  });
  try {
    await Promise.race([
      run((value) => {
        step = value;
      }, controller.signal),
      timeout,
    ]);
  } finally {
    clearTimeout(timer!);
  }
}
