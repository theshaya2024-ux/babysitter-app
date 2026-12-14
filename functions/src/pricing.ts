/**
 * Pricing rules. This file is the single source of truth: the server always
 * recomputes prices here, so a changed app can never lower the fee.
 *
 * - A transaction fee of APP_FEE_PER_HOUR is charged for every booked hour (card processing and payouts).
 * - FREE_BOOKINGS: how many first bookings have no fee. Now 0: the fee applies from the first booking.
 * - The family picks who carries the fee:
 *     "on_top"   → the babysitter gets the full rate, the family pays rate + fee
 *     "included" → the family pays the rate, the babysitter gets rate − fee
 * All amounts are whole cents to avoid rounding errors.
 */

export const APP_FEE_PER_HOUR_CENTS = 300;
export const FREE_BOOKINGS = 0;
export const MIN_RATE_CENTS = 1000; // $10/hour
export const MAX_RATE_CENTS = 5000; // $50/hour
export const MIN_HOURS = 1;
export const MAX_HOURS = 12;

export type FeeMode = "on_top" | "included";

export interface PriceInput {
  /** The hourly rate the family typed, in cents. */
  rateCents: number;
  /** Booked hours; halves allowed (e.g. 3.5). */
  hours: number;
  feeMode: FeeMode;
  /** How many free bookings this family has already used. */
  freeBookingsUsed: number;
}

export interface PriceQuote {
  isFreeBooking: boolean;
  feePerHourCents: number;
  sitterPerHourCents: number;
  familyPerHourCents: number;
  sitterTotalCents: number;
  feeTotalCents: number;
  familyTotalCents: number;
}

export class PriceError extends Error {}

export function quote(input: PriceInput): PriceQuote {
  const { rateCents, hours, feeMode, freeBookingsUsed } = input;
  if (!Number.isInteger(rateCents) || rateCents < MIN_RATE_CENTS || rateCents > MAX_RATE_CENTS) {
    throw new PriceError(`Rate must be between $${MIN_RATE_CENTS / 100} and $${MAX_RATE_CENTS / 100} per hour.`);
  }
  if (!(hours >= MIN_HOURS && hours <= MAX_HOURS) || Math.round(hours * 2) !== hours * 2) {
    throw new PriceError(`Hours must be between ${MIN_HOURS} and ${MAX_HOURS}, in half hours.`);
  }
  if (feeMode !== "on_top" && feeMode !== "included") throw new PriceError("Unknown fee option.");

  const isFreeBooking = freeBookingsUsed < FREE_BOOKINGS;
  const feePerHourCents = isFreeBooking ? 0 : APP_FEE_PER_HOUR_CENTS;
  const sitterPerHourCents = feeMode === "on_top" ? rateCents : rateCents - feePerHourCents;
  const familyPerHourCents = feeMode === "on_top" ? rateCents + feePerHourCents : rateCents;

  const sitterTotalCents = Math.round(sitterPerHourCents * hours);
  const feeTotalCents = Math.round(feePerHourCents * hours);
  return {
    isFreeBooking,
    feePerHourCents,
    sitterPerHourCents,
    familyPerHourCents,
    sitterTotalCents,
    feeTotalCents,
    familyTotalCents: sitterTotalCents + feeTotalCents,
  };
}

export function dollars(cents: number): string {
  const d = cents / 100;
  return Number.isInteger(d) ? `$${d}` : `$${d.toFixed(2)}`;
}
