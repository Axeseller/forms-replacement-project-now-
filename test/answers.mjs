import { randomUUID } from 'node:crypto';

// Invented answers, for tests only.
export const adult = { email: 'test@example.com', age: 20, consent: 'yes', N1: 5, N2: 2.5, X1: 'no' };
export const minor = { ...adult, age: 16, parent_consent: 'yes' };
export const submission = (change = {}) => ({ id: randomUUID(), form: 'before', phase: 'Baseline', language: 'en', answers: adult, ...change });
