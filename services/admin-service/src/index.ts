import { startService } from '@bribooks/shared';
import adminRoutes from './routes/adminRoutes';

export default startService('admin-service', {
    '/api/admin': adminRoutes,
});
