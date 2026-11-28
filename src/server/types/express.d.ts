declare global {
  namespace Express {
    interface Request {
      /** optionalAuth middleware'i geçerli bir oturum bulursa doldurur */
      userId?: string;
    }
  }
}

export {};
