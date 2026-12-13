/**
 * Who runs Amah, for the legal pages, emails and consent records. Change it here and everywhere
 * follows. Bump TERMS_VERSION whenever the Terms or Privacy Policy change in a way people should
 * agree to again; everyone is asked once on their next visit.
 */
export const OPERATOR = {
  name: "Stackcoding Technologies",
  registration: "Business Name Registration No. 9598602 (Corporate Affairs Commission, Nigeria)",
  address: "65 Adebiyi Street, Joyce B, Ring Road, Ibadan, Oyo State, Nigeria",
  email: "stacktechnologies0@gmail.com",
} as const;

export const TERMS_VERSION = "2026-11-30";
export const TERMS_UPDATED = "3 December 2026";
/** The Privacy Policy alone: 13 Dec 2026 said that counts can be per room (no new data, so no new consent). */
export const PRIVACY_UPDATED = "13 December 2026";
export const MIN_AGE = 18;
