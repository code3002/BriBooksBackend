import { startService } from '@bribooks/shared';
import safetyRoutes from './routes/safetyRoutes';

export default startService('safety-service', {
    '/api/safety': safetyRoutes,
});
