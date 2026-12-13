import { startService } from '@bribooks/shared';
import authRoutes from './routes/authRoutes';
import userRoutes from './routes/userRoutes';

export default startService('user-service', {
    '/api/auth': authRoutes,
    '/api/users': userRoutes,
});
