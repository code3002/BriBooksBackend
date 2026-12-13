import { startService } from '@bribooks/shared';
import publishingRoutes from './routes/publishingRoutes';

export default startService('publishing-service', {
    '/api/publishing': publishingRoutes,
});
