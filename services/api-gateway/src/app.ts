import { Agent } from 'node:http';
import express, { Application, Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createProxyMiddleware } from 'http-proxy-middleware';
import dotenv from 'dotenv';
import { createServiceLogger, installLifecycle, servicePort } from '@bribooks/shared';

// Load environment variables
dotenv.config({ path: require('path').resolve(__dirname, '../../../.env') });

const app: Application = express();
const logger = createServiceLogger('api-gateway');

// Middleware
app.use(helmet());
app.use(cors());
export const listen = installLifecycle(app);

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Limit each IP to 100 requests per windowMs
    message: 'Too many requests from this IP, please try again later.',
});

app.use('/api/', limiter);

// Health check
app.get('/health', (_req: Request, res: Response) => {
    res.json({
        status: 'healthy',
        service: 'api-gateway',
        timestamp: new Date().toISOString(),
    });
});

// Keep request streams untouched. The proxy forwards originalUrl including the mount path.
const services = [
    ['user-service', ['auth', 'users']],
    ['book-authoring-service', ['books', 'chapters']],
    ['ai-orchestrator-service', ['ai']],
    ['safety-service', ['safety']],
    ['publishing-service', ['publishing']],
    ['payment-service', ['payments']],
    ['notification-service', ['notifications']],
    ['admin-service', ['admin']],
] as const;

// Node pools by host and port. Limit idle sockets without timing out slow requests.
const upstreamAgent = new Agent({ keepAlive: true, maxFreeSockets: 8 });

for (const [name, routes] of services) {
    const target = `http://localhost:${servicePort(name)}`;
    app.use(routes.map(route => `/api/${route}`), createProxyMiddleware({
        target,
        agent: upstreamAgent,
        changeOrigin: true,
        logLevel: 'silent',
        onError(error, _req, res) {
            logger.error(`${name} proxy error`, error);
            if (res.headersSent) {
                res.destroy();
                return;
            }
            res.status(503).json({
                success: false,
                error: {
                    code: 'SERVICE_UNAVAILABLE',
                    message: name === 'user-service' ? 'User service is currently unavailable' : 'Service is currently unavailable',
                },
            });
        },
    }));
}

// 404 handler
app.use((_req: Request, res: Response) => {
    res.status(404).json({
        success: false,
        error: {
            code: 'NOT_FOUND',
            message: 'Endpoint not found',
        },
    });
});

export default app;
