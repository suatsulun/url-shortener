import rateLimit from "express-rate-limit";

export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 100,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many requests, slow down." },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { error: "Too many attempts, please try again later." },
  skipSuccessfulRequests: true,
});

// Counts created accounts only; failed attempts are authLimiter's job.
export const registerLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: 5,
  message: { error: "Too many new accounts today, please try again tomorrow." },
  skipFailedRequests: true,
});

// Per account, so it must run after `authenticate`.
export const shortenLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  keyGenerator: (req) => String(req.userId),
  message: { error: "Too many new links, please try again in an hour." },
  skipFailedRequests: true,
});
