import { startService } from '@bribooks/shared';
import notificationRoutes from './routes/notificationRoutes';

export default startService('notification-service', {
    '/api/notifications': notificationRoutes,
});
