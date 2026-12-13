import { startService } from '@bribooks/shared';
import paymentRoutes from './routes/paymentRoutes';

export default startService('payment-service', {
    '/api/payments': paymentRoutes,
});
