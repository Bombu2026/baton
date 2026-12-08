import { buildItem, isBuildRequest, type BuildReply } from './deposit-build';

// The module worker behind worker-build.ts: one request in, one signed item out.

interface WorkerScope {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage(message: BuildReply, transfer?: Transferable[]): void;
}

const scope = self as unknown as WorkerScope;

async function answer(request: unknown): Promise<BuildReply> {
  if (!isBuildRequest(request)) return { ok: false, message: 'The proof of work got an unreadable request.' };
  try {
    const item = await buildItem(request);
    return { ok: true, id: item.id, bytes: item.bytes };
  } catch (error: unknown) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

scope.onmessage = (event) => {
  void answer(event.data).then((reply) => scope.postMessage(reply, reply.ok ? [reply.bytes.buffer as ArrayBuffer] : []));
};
