import { createServiceLogger } from '@bribooks/shared';
import app, { listen } from './app';

const port = process.env.API_GATEWAY_PORT || 3000;
listen(port, () => createServiceLogger('api-gateway').info(`API Gateway running on port ${port}`));

export default app;
