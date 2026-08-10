import React, { createContext, useContext, useEffect, useState } from "react";
import {
  User,
  onIdTokenChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  OAuthProvider
} from "firebase/auth";
import { doc, setDoc, serverTimestamp, Firestore } from "firebase/firestore";
import { auth, db, oidcProvider } from "../firebaseConfig";
import { UserRole } from "../types/task";

// Utility function to safely decode JWT payload without external libraries
const parseJwtPayload = (token: string): Record<string, any> | null => {
  try {
    const base64Url = token.split(".")[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(jsonPayload);
  } catch (e) {
    return null;
  }
};

// Utility function to extract roles from Keycloak Access Token & ID Token payload
const extractRolesFromPayload = (payload: any): string[] => {
  if (!payload) return [];
  const roles: string[] = [];

  // 1. Inspect resource_access: e.g. resource_access["tasks-lists-client"].roles
  if (payload.resource_access && typeof payload.resource_access === "object") {
    Object.keys(payload.resource_access).forEach((clientKey) => {
      const clientObj = payload.resource_access[clientKey];
      if (clientObj && Array.isArray(clientObj.roles)) {
        roles.push(...clientObj.roles);
      }
    });
  }

  // 2. Inspect realm_access: e.g. realm_access.roles
  if (payload.realm_access?.roles && Array.isArray(payload.realm_access.roles)) {
    roles.push(...payload.realm_access.roles);
  }

  // 3. Inspect top-level roles/role claim
  if (Array.isArray(payload.roles)) {
    roles.push(...payload.roles);
  } else if (typeof payload.role === "string") {
    roles.push(payload.role);
  }

  return roles.map((r) => String(r).toLowerCase());
};

interface AuthContextType {
  currentUser: User | null;
  appUserId: string | null; // Document key derived from preferred_username or UID
  displayName: string | null; // Keycloak name
  activeDb: Firestore; // Primary working Firestore instance
  role: UserRole;
  loading: boolean;
  docSyncStatus: string;
  loginWithOIDC: () => Promise<void>;
  loginWithEmail: (userIdOrEmail: string, pass: string) => Promise<void>;
  signUpWithEmail: (userIdOrEmail: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshRole: () => Promise<UserRole>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [appUserId, setAppUserId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [role, setRole] = useState<UserRole>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [lastTypedInput, setLastTypedInput] = useState<string | null>(null);
  const [docSyncStatus, setDocSyncStatus] = useState<string>("Initializing...");

  // Sync /users/{userId} document on login
  const syncUserDocOnLogin = async (user: User, userIdKey: string, nameValue: string) => {
    if (!userIdKey) return;
    setDocSyncStatus(`Saving /users/${userIdKey}...`);

    const userDocData = {
      name: nameValue,
      lastConnected: serverTimestamp(),
      firebaseAuthUserId: user.uid,
      createdAt: serverTimestamp()
    };

    try {
      const userRef = doc(db, "users", userIdKey);
      await setDoc(userRef, userDocData, { merge: true });
      setDocSyncStatus(`Saved /users/${userIdKey}`);
      console.log(`[Firestore Success] Saved /users/${userIdKey} with name="${nameValue}" to primary database`);
    } catch (err: any) {
      console.error(`[Firestore Sync Error] /users/${userIdKey}:`, err);
      setDocSyncStatus(`Sync error: ${err.message}`);
    }
  };

  const processUserAndToken = async (user: User, typedUsernameHint?: string, explicitRole?: UserRole) => {
    try {
      let idTokenResult;
      try {
        idTokenResult = await user.getIdTokenResult(true);
      } catch {
        idTokenResult = await user.getIdTokenResult();
      }

      // Read saved role and preferred_username from session
      const savedRole = (sessionStorage.getItem("keycloak_assigned_role") || localStorage.getItem("keycloak_assigned_role")) as UserRole;
      const savedPreferredUsername = sessionStorage.getItem("keycloak_preferred_username") || localStorage.getItem("keycloak_preferred_username");

      const userRole = (idTokenResult.claims.role as UserRole) || explicitRole || savedRole || "user";
      setRole(userRole);

      // Detailed Auth User Token Console Log on Login
      console.log("================ [Auth User Token Detail on Login] ================");
      console.log("[Firebase User]:", {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        emailVerified: user.emailVerified,
        phoneNumber: user.phoneNumber,
        isAnonymous: user.isAnonymous,
      });
      console.log("[Firestore Security Rules Evaluated Claim (Firebase Auth v2 Blocking Function Custom Claims)]:", {
        "request.auth.token.role": idTokenResult.claims.role ?? undefined,
        "request.auth.token.preferred_username": idTokenResult.claims.preferred_username ?? undefined,
        "request.auth.token.email": idTokenResult.claims.email ?? undefined,
        "request.auth.uid": user.uid,
      });
      console.log("[Firebase IdTokenResult Claims]:", idTokenResult.claims);
      console.log("===================================================================");

      // 1. Extract preferred_username claim from Firebase Auth ID Token or session storage
      let extractedUserId = (idTokenResult.claims.preferred_username as string | undefined) || savedPreferredUsername;

      // 2. Fallback to typed username hint or email prefix
      if (!extractedUserId) {
        if (typedUsernameHint) {
          extractedUserId = typedUsernameHint;
        } else if (lastTypedInput) {
          extractedUserId = lastTypedInput;
        } else if (user.email) {
          extractedUserId = user.email.includes("@") ? user.email.split("@")[0] : user.email;
        } else if (user.displayName) {
          extractedUserId = user.displayName.toLowerCase().replace(/\s+/g, "");
        } else {
          extractedUserId = user.uid.substring(0, 8);
        }
      }

      // 3. Extract "name" claim coming from Keycloak ID Token
      const nameFromClaim = (idTokenResult.claims.name as string | undefined) || user.displayName || extractedUserId;

      setAppUserId(extractedUserId);
      setDisplayName(nameFromClaim);

      // Execute atomic user document creation & lastConnected update using "name" attribute
      await syncUserDocOnLogin(user, extractedUserId, nameFromClaim);
    } catch (err) {
      console.error("Error processing user token/profile:", err);
      const fallbackId = typedUsernameHint || lastTypedInput || (user.email ? user.email.split("@")[0] : user.uid.substring(0, 8));
      const fallbackName = user.displayName || fallbackId;
      const savedRole = (sessionStorage.getItem("keycloak_assigned_role") || localStorage.getItem("keycloak_assigned_role")) as UserRole;
      setAppUserId(fallbackId);
      setDisplayName(fallbackName);
      setRole(explicitRole || savedRole || "user");
      await syncUserDocOnLogin(user, fallbackId, fallbackName);
    }
  };

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      try {
        setCurrentUser(user);
        if (user) {
          await processUserAndToken(user);
        } else {
          setAppUserId(null);
          setDisplayName(null);
          setRole(null);
          setDocSyncStatus("Logged out");
        }
      } catch (err) {
        console.error("Error in onIdTokenChanged:", err);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const refreshRole = async (): Promise<UserRole> => {
    if (!auth.currentUser) return null;
    try {
      const idTokenResult = await auth.currentUser.getIdTokenResult(true);
      const savedRole = (sessionStorage.getItem("keycloak_assigned_role") || localStorage.getItem("keycloak_assigned_role")) as UserRole;
      const userRole = (idTokenResult.claims.role as UserRole) || savedRole || "user";
      setRole(userRole);
      return userRole;
    } catch {
      return role;
    }
  };

  const loginWithOIDC = async () => {
    const cred = await signInWithPopup(auth, oidcProvider);
    if (cred.user) {
      const oauthCred = OAuthProvider.credentialFromResult(cred);
      const rawAccessToken = oauthCred?.accessToken;
      const rawIdToken = oauthCred?.idToken;

      const accessTokenPayload = rawAccessToken ? parseJwtPayload(rawAccessToken) : null;
      const idTokenPayload = rawIdToken ? parseJwtPayload(rawIdToken) : null;

      // Extract preferred_username
      const preferredUsernameFromIdToken = idTokenPayload?.preferred_username || idTokenPayload?.upn;
      
      const idTokenRoles = extractRolesFromPayload(idTokenPayload);
      const accessTokenRoles = extractRolesFromPayload(accessTokenPayload);
      const keycloakRoles = Array.from(new Set([...idTokenRoles, ...accessTokenRoles]));

      const roleFromIdToken = idTokenPayload?.role || (keycloakRoles.includes("admin") ? "admin" : keycloakRoles.includes("user") ? "user" : null);

      console.log("================ [Obtained Claims from Keycloak OIDC] ================");
      console.log("preferred_username:", preferredUsernameFromIdToken);
      console.log("role:", roleFromIdToken);
      console.log("Discovered Keycloak Roles:", keycloakRoles);
      console.log("=======================================================================");

      if (preferredUsernameFromIdToken) {
        sessionStorage.setItem("keycloak_preferred_username", preferredUsernameFromIdToken);
        localStorage.setItem("keycloak_preferred_username", preferredUsernameFromIdToken);
      }

      const hasAdminRole = keycloakRoles.includes("admin") || roleFromIdToken === "admin";
      const hasUserRole = keycloakRoles.includes("user") || roleFromIdToken === "user";

      // Check required roles
      if (!hasAdminRole && !hasUserRole) {
        console.error("[Access Denied] Keycloak account missing required 'user' or 'admin' role:", keycloakRoles);
        await signOut(auth);
        throw new Error("Access denied: Your Keycloak account does not have the required 'user' or 'admin' role in Keycloak.");
      }

      const assignedRole: UserRole = hasAdminRole ? "admin" : "user";
      setRole(assignedRole);

      // Persist assigned role
      sessionStorage.setItem("keycloak_assigned_role", assignedRole);
      localStorage.setItem("keycloak_assigned_role", assignedRole);

      if (rawIdToken) {
        sessionStorage.setItem("keycloak_raw_id_token", rawIdToken);
        localStorage.setItem("keycloak_raw_id_token", rawIdToken);

        if (idTokenPayload?.iss && !idTokenPayload.iss.includes("securetoken.google.com")) {
          sessionStorage.setItem("keycloak_issuer", idTokenPayload.iss);
          localStorage.setItem("keycloak_issuer", idTokenPayload.iss);
        }
        if (idTokenPayload?.aud) {
          const cid = Array.isArray(idTokenPayload.aud) ? idTokenPayload.aud[0] : idTokenPayload.aud;
          sessionStorage.setItem("keycloak_client_id", cid);
          localStorage.setItem("keycloak_client_id", cid);
        }
      }

      console.log("[Firebase Auth v2 Blocking Function]: customClaims automatically processed by beforeUserSignedIn trigger.");

      await processUserAndToken(cred.user, preferredUsernameFromIdToken, assignedRole);
    }
  };

  const loginWithEmail = async (userIdOrEmail: string, pass: string) => {
    const exactInput = userIdOrEmail.trim();
    setLastTypedInput(exactInput);
    const cred = await signInWithEmailAndPassword(auth, exactInput, pass);
    if (cred.user) {
      await processUserAndToken(cred.user, exactInput);
    }
  };

  const signUpWithEmail = async (userIdOrEmail: string, pass: string) => {
    const exactInput = userIdOrEmail.trim();
    setLastTypedInput(exactInput);
    const cred = await createUserWithEmailAndPassword(auth, exactInput, pass);
    if (cred.user) {
      await processUserAndToken(cred.user, exactInput);
    }
  };

  const logout = async () => {
    const rawIdToken = sessionStorage.getItem("keycloak_raw_id_token") || localStorage.getItem("keycloak_raw_id_token");
    let issuer = sessionStorage.getItem("keycloak_issuer") || localStorage.getItem("keycloak_issuer");
    let clientId = sessionStorage.getItem("keycloak_client_id") || localStorage.getItem("keycloak_client_id");

    if (issuer && issuer.includes("securetoken.google.com")) {
      issuer = null;
    }

    try {
      await signOut(auth);
    } catch (e) {
      console.error("signOut error:", e);
    } finally {
      setCurrentUser(null);
      setAppUserId(null);
      setDisplayName(null);
      setRole(null);
      setLastTypedInput(null);
      setDocSyncStatus("Logged out");

      try {
        localStorage.clear();
        sessionStorage.clear();
      } catch {}

      const postLogoutRedirectUri = "https://mh-todo-app.web.app/login";

      if (issuer && !issuer.includes("securetoken.google.com")) {
        let logoutUrl = `${issuer}/protocol/openid-connect/logout?post_logout_redirect_uri=${postLogoutRedirectUri}`;
        if (rawIdToken) {
          logoutUrl += `&id_token_hint=${encodeURIComponent(rawIdToken)}`;
        }
        if (clientId) {
          logoutUrl += `&client_id=${encodeURIComponent(clientId)}`;
        }
        console.log(`[Keycloak RP-Initiated Logout] Redirecting to Keycloak: ${logoutUrl}`);
        window.location.href = logoutUrl;
      } else {
        console.log("[Logout] Standard application redirect to login");
        window.location.href = postLogoutRedirectUri;
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-200">
        <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-sm font-semibold text-slate-400">Loading TaskFlow...</p>
      </div>
    );
  }

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        appUserId,
        displayName,
        activeDb: db,
        role,
        loading,
        docSyncStatus,
        loginWithOIDC,
        loginWithEmail,
        signUpWithEmail,
        logout,
        refreshRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
