import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';

export interface DecodedUser {
  uid: string;
  email?: string;
  name?: string;
  [key: string]: any;
}

export interface AuthRequest extends Request {
  user?: DecodedUser;
  dbUser?: {
    id: number;
    uid: string;
    email: string;
    name?: string | null;
    baseCurrency: 'USD' | 'JPY';
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    
    // Synchronize to Postgres
    const email = decodedToken.email || `${decodedToken.uid}@student.budget.ai`;
    const name = (decodedToken.name as string) || decodedToken.email?.split('@')[0] || 'Student';
    
    const dbUser = await getOrCreateUser(decodedToken.uid, email, name);
    
    req.user = decodedToken;
    req.dbUser = dbUser;
    
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token in Express middleware:', error);
    return res.status(401).json({ error: 'Unauthorized: Invalid token' });
  }
};
