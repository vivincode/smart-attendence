import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'smart-attendance-offline-classroom-secret-key-2026';
const JWT_EXPIRES_IN = '24h';

export interface TokenPayload {
  userId: string;
  username: string;
  role: 'STUDENT' | 'TEACHER' | 'TUTOR' | 'ADMIN';
  name: string;
  studentId?: string;
  teacherId?: string;
  tutorId?: string;
  adminId?: string;
  classId?: string;
}

export function generateToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as TokenPayload;
  } catch (error) {
    return null;
  }
}
