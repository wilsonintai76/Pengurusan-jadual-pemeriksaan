import { describe, expect, it } from 'vitest';
import { perluSesi } from './laluanAwam';

describe('perluSesi', () => {
  it('membenarkan pemulihan kata laluan tanpa sesi', () => {
    expect(perluSesi('POST', '/api/auth/forgot-password')).toBe(false);
    expect(perluSesi('POST', '/api/auth/reset-password')).toBe(false);
    expect(perluSesi('POST', '/api/auth/login')).toBe(false);
  });

  it('menolak tulisan lain tanpa sesi', () => {
    expect(perluSesi('POST', '/api/officers')).toBe(true);
    expect(perluSesi('DELETE', '/api/locations/L001')).toBe(true);
  });

  it('melindungi bacaan direktori tetapi membenarkan rujukan awam', () => {
    expect(perluSesi('GET', '/api/officers')).toBe(true);
    expect(perluSesi('GET', '/api/locations/L001')).toBe(true);
    expect(perluSesi('GET', '/api/departments')).toBe(false);
    expect(perluSesi('GET', '/api/public/stats')).toBe(false);
  });

  it('melepaskan preflight CORS tanpa sesi', () => {
    expect(perluSesi('OPTIONS', '/api/officers')).toBe(false);
  });
});
