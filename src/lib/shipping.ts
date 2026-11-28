/**
 * Flat-rate shipping by destination zone.
 *
 * Rates are content: edited in Keystatic (Shop -> Shipping rates) and frozen to
 * src/generated/shipping.json before each build, because the checkout Worker
 * cannot read content files at runtime.
 *
 * The rates currently in the repo are WORKING DEFAULTS flagged `provisional` —
 * not Samantha's real figures. Customers are charged whatever is here.
 */
import zonesData from '../generated/shipping.json' with { type: 'json' };

export interface Zone {
  label: string;
  /** ISO 3166-1 alpha-2 codes. */
  countries: string[];
  /** CAD cents */
  rate: number;
  minDays: number;
  maxDays: number;
}

export interface ShippingConfig {
  /** False once the real rates have been entered. */
  provisional: boolean;
  zones: Zone[];
}

export const SHIPPING: ShippingConfig = zonesData as ShippingConfig;
