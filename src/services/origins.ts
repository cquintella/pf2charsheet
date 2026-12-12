import { OriginService } from '../application/OriginService';
import { HttpOriginRepository } from '../infrastructure/HttpOriginRepository';
export const origins: OriginService = new OriginService(new HttpOriginRepository());
