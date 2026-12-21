import { OAuth2Client } from "google-auth-library";
import type { VerifyGoogle } from "./accounts";
import { HttpError } from "./errors";

/** Verifies a Google Identity Services ID token against Google's keys. */
export function googleVerifier(clientId: string): VerifyGoogle {
  const client = new OAuth2Client();
  return async (credential) => {
    let payload;
    try {
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      payload = ticket.getPayload();
    } catch {
      throw new HttpError(401, "invalid_token");
    }
    if (!payload?.sub) throw new HttpError(401, "invalid_token");
    return {
      sub: payload.sub,
      hostedDomain: payload.hd,
      emailVerified: payload.email_verified === true,
    };
  };
}

/**
 * Development only: accepts a credential of the form `dev:<anything>` and
 * treats it as a verified account in the allowed domain. Refused in
 * production by config validation.
 */
export function fakeVerifier(domain: string): VerifyGoogle {
  return async (credential) => {
    if (!/^dev:[\w.-]{1,40}$/.test(credential)) throw new HttpError(401, "invalid_token");
    return { sub: credential, hostedDomain: domain, emailVerified: true };
  };
}

export const unavailableVerifier: VerifyGoogle = async () => {
  throw new HttpError(503, "signin_unavailable");
};
