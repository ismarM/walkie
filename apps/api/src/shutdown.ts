import type { Server } from 'node:http';

// Drain normal requests, then close remaining sockets (including active streams).
export function shutdownServer(server: Server, graceMs = 5000): Promise<void> {
  return new Promise(resolve => {
    const timer = setTimeout(() => server.closeAllConnections(), graceMs);
    timer.unref();
    server.close(() => {clearTimeout(timer); resolve();});
  });
}
export function installShutdown(server: Server) {
  let stopping = false;
  function shutdown() {
    if (stopping) return;
    stopping = true;
    void shutdownServer(server).then(dispose);
  }
  function dispose() {process.off('SIGINT', shutdown); process.off('SIGTERM', shutdown);}
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
  return dispose;
}
