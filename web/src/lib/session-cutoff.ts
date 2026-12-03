/** Force logout (supervisor portal part 5). Pure, so it can be tested without Auth.js. */

/** Whether a force logout (at `validAfter`) ended a session that signed in at `signedInAt` (ms; 0 = before part 5). */
export function sessionEnded(validAfter: Date | null, signedInAt: number): boolean {
  return !!validAfter && signedInAt < validAfter.getTime();
}
