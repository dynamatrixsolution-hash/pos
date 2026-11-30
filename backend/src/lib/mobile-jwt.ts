import crypto from "crypto";
import { authConfig } from "@/auth.config";

const ACCESS_TTL_SECONDS = 15 * 60; // 15 minutes
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

export interface MobileJwtPayload {
  sub: string;
  businessId: string;
  type: "access" | "refresh";
  iat: number;
  exp: number;
}

function getSigningSecret(): string {
  const secret = authConfig.secret || process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET is not configured");
  }
  return secret;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function signSegment(data: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(data).digest("base64url");
}

function signJwt(payload: MobileJwtPayload): string {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64UrlEncode(JSON.stringify(payload));
  const signature = signSegment(`${header}.${body}`, getSigningSecret());
  return `${header}.${body}.${signature}`;
}

export function signMobileTokens(userId: string, businessId: string): {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
} {
  const nowSec = Math.floor(Date.now() / 1000);
  const accessToken = signJwt({
    sub: userId,
    businessId,
    type: "access",
    iat: nowSec,
    exp: nowSec + ACCESS_TTL_SECONDS,
  });
  const refreshToken = signJwt({
    sub: userId,
    businessId,
    type: "refresh",
    iat: nowSec,
    exp: nowSec + REFRESH_TTL_SECONDS,
  });
  return { accessToken, refreshToken, expiresIn: ACCESS_TTL_SECONDS };
}

export function verifyMobileToken(
  token: string,
  expectedType: "access" | "refresh"
): MobileJwtPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expectedSig = signSegment(`${header}.${body}`, getSigningSecret());
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as MobileJwtPayload;
    if (
      !payload.sub ||
      !payload.businessId ||
      payload.type !== expectedType ||
      typeof payload.exp !== "number" ||
      payload.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
