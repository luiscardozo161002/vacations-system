import { VacationsSdk } from '@vacations/sdk';
import { config } from '../config';

export const sessionEvents = new EventTarget();

export const sdk = new VacationsSdk({
  baseUrl: config.apiBaseUrl,
  onSessionExpired: () => sessionEvents.dispatchEvent(new Event('expired')),
});
