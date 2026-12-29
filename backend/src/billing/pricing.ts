/**
 * All money values are integer units of the configured currency (e.g. toman).
 * Each started minute is billed as a full minute.
 */
export interface UsageQuote {
  durationSeconds: number;
  billableMinutes: number;
  usageAmount: number;
}

export function calculateUsageCharge(hourlyRate: number, elapsedSeconds: number): UsageQuote {
  if (!Number.isSafeInteger(hourlyRate) || hourlyRate < 0) {
    throw new RangeError('hourlyRate must be a non-negative safe integer');
  }
  if (!Number.isSafeInteger(elapsedSeconds) || elapsedSeconds < 0) {
    throw new RangeError('elapsedSeconds must be a non-negative safe integer');
  }

  const billableMinutes = Math.ceil(elapsedSeconds / 60);
  const numerator = BigInt(billableMinutes) * BigInt(hourlyRate);
  // Round the per-minute amount upward to the smallest stored currency unit.
  const amount = (numerator + 59n) / 60n;

  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('calculated usage amount exceeds the safe integer range');
  }

  return {
    durationSeconds: elapsedSeconds,
    billableMinutes,
    usageAmount: Number(amount),
  };
}
