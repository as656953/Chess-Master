/** Who sells Pro and how to reach them: one place for the Terms, Privacy, About and Pricing pages. */
export const LEGAL = {
  seller: 'Aditya Singh',
  supportEmail: 'as656953@gmail.com',
  /** full refund on request within this many days of the first Pro payment */
  refundDays: 14,
  /** shown at the top of the Terms; change it whenever the Terms change */
  termsUpdated: 'December 22, 2026',
} as const;

export const supportLink = (): string => `<a href="mailto:${LEGAL.supportEmail}">${LEGAL.supportEmail}</a>`;
