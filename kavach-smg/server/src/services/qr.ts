// Stub for Stage 0 — Member 4 implements rotating HMAC QR in Stage 1
export function makeQr(checkpost_id: string): { qr_token: string; expires_at: string } {
  return {
    qr_token: `${checkpost_id}.stub`,
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  };
}

export function readQr(_token: string): string | null {
  return null;
}
