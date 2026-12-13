import { startService } from '@bribooks/shared';
import aiRoutes from './routes/aiRoutes';

export default startService('ai-orchestrator-service', {
    '/api/ai': aiRoutes,
});
