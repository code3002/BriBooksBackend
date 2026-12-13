import express, { Router } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { errorHandler } from './middleware/errorHandler';
import { installLifecycle } from './utils/lifecycle';
import { createServiceLogger } from './utils/logger';

const ports = {
    'user-service': 3001,
    'book-authoring-service': 3002,
    'ai-orchestrator-service': 3003,
    'safety-service': 3004,
    'publishing-service': 3005,
    'payment-service': 3006,
    'notification-service': 3007,
    'admin-service': 3008,
};

export function servicePort(name: keyof typeof ports) {
    const key = name.toUpperCase().replaceAll('-', '_') + '_PORT';
    return process.env[key] || ports[name];
}

export function startService(name: keyof typeof ports, routes: Record<string, Router>) {
    dotenv.config({ path: resolve(__dirname, '../../../.env') });
    const app = express();
    const port = servicePort(name);
    const logger = createServiceLogger(name);
    const limit = name === 'ai-orchestrator-service' ? '10mb' : '100kb';
    app.use(helmet());
    app.use(cors());
    app.use(express.json({ limit }));
    app.use(express.urlencoded({ limit, extended: true }));
    const listen = installLifecycle(app);
    app.get('/health', (_req, res) => {
        res.json({ status: 'healthy', service: name });
    });
    for (const [path, router] of Object.entries(routes)) app.use(path, router);
    app.use(errorHandler);
    listen(port, () => logger.info(`${name} running on port ${port}`));
    return app;
}
