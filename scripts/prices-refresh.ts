import { refreshPrices } from '../src/lib/refresh';

const result = await refreshPrices();
console.log('[prices] resultado:', JSON.stringify(result, null, 2));
