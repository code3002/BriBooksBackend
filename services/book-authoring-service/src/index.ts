import { startService } from '@bribooks/shared';
import routes from './routes';

export default startService('book-authoring-service', {
    '/api': routes,
});
