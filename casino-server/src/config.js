// All settings come from environment variables, so the same image runs anywhere.
// In Kubernetes the three secrets come from the secret "casino-secrets".
const MIN_SECRET_LENGTH = 32;

export function loadConfig(env) {
  if (!env.MONGODB_URI) throw new Error('MONGODB_URI is missing');
  for (const key of ['JWT_SECRET', 'PIN_PEPPER']) {
    if (!env[key] || env[key].length < MIN_SECRET_LENGTH) throw new Error(`${key} must have at least ${MIN_SECRET_LENGTH} characters`);
  }
  return {
    port: Number(env.PORT) || 5000,
    mongoUri: env.MONGODB_URI,
    jwtSecret: env.JWT_SECRET,
    pinPepper: env.PIN_PEPPER,
    origins: [
      'https://waldhauser.sk',
      'https://www.waldhauser.sk',
      ...(env.NODE_ENV === 'production' ? [] : ['http://localhost:3000']),
    ],
  };
}
