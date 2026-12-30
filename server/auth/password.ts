import crypto from 'node:crypto';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;

// Precomputed dummy hash used when an email is unknown so login response timing stays consistent.
const DUMMY_PASSWORD_HASH =
  '00112233445566778899aabbccddeeff:' + '00'.repeat(KEY_LENGTH);

function deriveScryptKey(password: string, saltHex: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      saltHex,
      KEY_LENGTH,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      },
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const saltHex = crypto.randomBytes(SALT_BYTES).toString('hex');
  const derived = await deriveScryptKey(password, saltHex);
  return `${saltHex}:${derived.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | undefined,
): Promise<boolean> {
  const candidate = storedHash ?? DUMMY_PASSWORD_HASH;
  const parts = candidate.split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    await deriveScryptKey(password, '00112233445566778899aabbccddeeff');
    return false;
  }

  const [saltHex, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (expectedBuf.length !== KEY_LENGTH) {
    await deriveScryptKey(password, saltHex);
    return false;
  }

  const derived = await deriveScryptKey(password, saltHex);
  const matches = crypto.timingSafeEqual(derived, expectedBuf);
  return Boolean(storedHash) && matches;
}
