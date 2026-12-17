import { ApiError } from '../utils/errors.js';
import { hashPassword, signJwt, verifyPassword } from '../utils/crypto.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createAuthService(db) {
  return {
    async register({ name, email, password }) {
      const cleanName = typeof name === 'string' ? name.trim() : '';
      const cleanEmail = typeof email === 'string' ? email.trim() : '';
      const rawPassword = typeof password === 'string' ? password : '';

      const fields = {};
      if (cleanName.length < 2) fields.name = 'Name must be at least 2 characters.';
      if (!EMAIL_REGEX.test(cleanEmail)) fields.email = 'Enter a valid email address.';
      if (rawPassword.length < 6) fields.password = 'Password must be at least 6 characters.';
      if (Object.keys(fields).length) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid registration details.', { fields });
      }

      const passwordHash = hashPassword(rawPassword);
      const user = await db.createUser({
        name: cleanName,
        email: cleanEmail,
        passwordHash,
        role: 'customer',
      });

      const token = signJwt({
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      });

      return { token, user };
    },

    async login({ email, password }) {
      const cleanEmail = typeof email === 'string' ? email.trim() : '';
      const rawPassword = typeof password === 'string' ? password : '';
      if (!cleanEmail || !rawPassword) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Email and password are required.');
      }

      const userRow = await db.findUserByEmail(cleanEmail);
      if (!userRow || !verifyPassword(rawPassword, userRow.passwordHash)) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      const user = {
        id: userRow.id,
        name: userRow.name,
        email: userRow.email,
        role: userRow.role,
        createdAt: userRow.createdAt,
      };
      const token = signJwt({
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      });

      return { token, user };
    },

    async getProfile(userId) {
      const user = await db.getUserById(userId);
      if (!user) {
        throw new ApiError(404, 'USER_NOT_FOUND', 'User account not found.');
      }
      return user;
    },
  };
}
