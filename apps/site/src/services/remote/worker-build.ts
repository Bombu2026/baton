import { readReply, type BuildRequest, type BuiltItem } from './deposit-build';

const NO_WORKER = 'The proof of work could not start.';

// One module worker per item, served from the page's own origin: the CSP allows no other script.
// The proof of work runs there, so the page keeps its frames.
export function workerBuild(request: BuildRequest): Promise<BuiltItem> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./deposit-worker.ts', import.meta.url), { type: 'module', name: 'baton-deposit' });
    } catch {
      reject(new Error(NO_WORKER));
      return;
    }
    worker.onmessage = (event: MessageEvent<unknown>) => {
      worker.terminate();
      const reply = readReply(event.data);
      if (reply.ok) resolve({ id: reply.id, bytes: reply.bytes });
      else reject(new Error(reply.message));
    };
    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault();
      worker.terminate();
      reject(new Error(NO_WORKER));
    };
    worker.postMessage(request);
  });
}
