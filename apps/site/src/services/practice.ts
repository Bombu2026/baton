/** The all-zero key, which test shifts used when no employee ID is on file. It is a point of order 4. */
export const TEST_MODE_PLAYER = '11111111111111111111111111111111';

/**
 * The key a test shift runs under in place of `TEST_MODE_PLAYER`, which the engine refuses. It is
 * the first valid key among base58(SHA-256("baton/practice-player/v1/<i>")): a public label, so
 * nobody holds its secret key. Daily shifts never swap: they refuse any key the engine refuses.
 */
export const PRACTICE_PLAYER = '7U1kGGUGYg7CDspFKyZUEnmyFKkqeXzfaHFTkN5bF5YL';
