const { beforeUserSignedIn } = require("firebase-functions/v2/identity");
const logger = require("firebase-functions/logger");
const admin = require("firebase-admin");

admin.initializeApp();

/**
 * Utility function to decode Base64Url JWT payload
 */
function parseJwtPayload(token) {
  if (!token || typeof token !== "string") return null;
  try {
    const base64Url = token.split(".")[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = Buffer.from(base64, "base64").toString("utf8");
    return JSON.parse(jsonPayload);
  } catch (err) {
    logger.error("Failed to parse JWT payload:", err);
    return null;
  }
}

/**
 * Extract roles from Keycloak Access Token or ID Token payload
 */
function extractRolesFromPayload(payload) {
  if (!payload) return [];
  const roles = [];

  if (payload.resource_access && typeof payload.resource_access === "object") {
    Object.keys(payload.resource_access).forEach((clientKey) => {
      const clientObj = payload.resource_access[clientKey];
      if (clientObj && Array.isArray(clientObj.roles)) {
        roles.push(...clientObj.roles);
      }
    });
  }

  if (payload.realm_access?.roles && Array.isArray(payload.realm_access.roles)) {
    roles.push(...payload.realm_access.roles);
  }

  if (Array.isArray(payload.roles)) {
    roles.push(...payload.roles);
  } else if (typeof payload.role === "string") {
    roles.push(payload.role);
  }

  return roles.map((r) => String(r).toLowerCase());
}

/**
 * Firebase Auth Blocking Function (v2): beforeSignedIn
 * Extends Firebase Auth using firebase-functions/v2/identity documentation.
 * Automatically runs during user sign-in and embeds custom claims (role and preferred_username)
 * directly into the minted Firebase ID Token BEFORE returning to the web client.
 */
exports.beforeSignedIn = beforeUserSignedIn(
  {
    region: "europe-west1"
  },
  (event) => {
    const user = event.data;
    const credential = event.credential;

    logger.info(`[beforeUserSignedIn v2] Processing sign-in for UID: ${user?.uid}, Email: ${user?.email}`);

    // Inspect OIDC ID Token / Access Token claims provided by Keycloak in event.credential
    const idTokenClaims = credential?.claims || {};
    const rawIdToken = credential?.idToken;
    const rawAccessToken = credential?.accessToken;

    const accessTokenPayload = parseJwtPayload(rawAccessToken);
    const parsedIdTokenPayload = parseJwtPayload(rawIdToken);

    // Combine claims from credential, parsed ID token, and access token
    const preferredUsername =
      idTokenClaims.preferred_username ||
      parsedIdTokenPayload?.preferred_username ||
      accessTokenPayload?.preferred_username ||
      (user?.email ? user.email.split("@")[0] : user?.uid ? user.uid.substring(0, 8) : "user");

    const keycloakRoles = Array.from(
      new Set([
        ...extractRolesFromPayload(idTokenClaims),
        ...extractRolesFromPayload(parsedIdTokenPayload),
        ...extractRolesFromPayload(accessTokenPayload)
      ])
    );

    const hasAdminRole =
      keycloakRoles.includes("admin") ||
      idTokenClaims.role === "admin" ||
      (user?.email && user.email.startsWith("admin"));

    const role = hasAdminRole ? "admin" : "user";

    logger.info(`[beforeUserSignedIn v2] Granting custom claims for ${user?.uid}:`, {
      role,
      preferred_username: preferredUsername
    });

    // Return customClaims object which Firebase Auth automatically embeds in request.auth.token
    return {
      customClaims: {
        role: role,
        preferred_username: preferredUsername
      }
    };
  }
);
