/**
 * The shipping options as they stand in content/settings/shipping.yaml, frozen
 * to JSON before each build because the checkout Worker cannot read content
 * files at runtime. The rules themselves are in shipping-rules.ts.
 */
import data from '../generated/shipping.json' with { type: 'json' };
import type { ShippingConfig } from './shipping-rules.ts';

export * from './shipping-rules.ts';
export const SHIPPING: ShippingConfig = data as ShippingConfig;
