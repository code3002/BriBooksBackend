import cluster from 'node:cluster';
import type { Application } from 'express';
import type { Server } from 'node:http';

/** Register before the catch-all route. Readiness reflects HTTP availability only. */
export function installLifecycle(app: Application, propagationMs = 5000, drainMs = 30000) {
    let draining = false;
    app.get('/ready', (_req, res) => {
        res.set('Cache-Control', 'no-store').status(draining ? 503 : 200)
            .json({ status: draining ? 'draining' : 'ready' });
    });

    return (port: string | number, onListening?: () => void): Server => {
        const server = app.listen(port, onListening);
        let stopAccepting: NodeJS.Timeout | undefined;
        const shutdown = () => {
            if (draining) return;
            draining = true;

            // Keep serving traffic while the load balancer removes this replica.
            stopAccepting = setTimeout(() => {
                server.close();
                server.closeIdleConnections?.(); // Node 18 can leave keep-alive sockets open.
                // A stalled request or background handle must not block termination forever.
                setTimeout(() => {
                    console.error('Shutdown deadline exceeded');
                    process.exit(1);
                }, drainMs).unref();
            }, propagationMs);
        };

        process.on('SIGTERM', shutdown);
        process.on('SIGINT', shutdown);
        server.once('close', () => {
            clearTimeout(stopAccepting);
            if (draining) cluster.worker?.disconnect();
            process.off('SIGTERM', shutdown);
            process.off('SIGINT', shutdown);
        });
        return server;
    };
}
