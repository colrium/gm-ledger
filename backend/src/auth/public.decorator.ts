import { SetMetadata } from '@nestjs/common';

/** Marks a route as not requiring `AuthGuard` (health, login, reference data). */
export const IS_PUBLIC_KEY = 'gml:isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
