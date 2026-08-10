import { Timestamp, DocumentData } from "firebase/firestore";

export interface Task {
  id: string;
  text: string;
  createdAt: Timestamp | null;
}

export type UserRole = "admin" | "user" | null;

export interface UserProfileDoc {
  userId: string; // Document key derived from preferred_username or UID
  name: string; // Keycloak ID token name claim
  createdAt: Timestamp | null;
  lastConnected: Timestamp | null;
  firebaseAuthUserId: string; // Firebase Auth UID
}

/**
 * Converts raw Firestore document data to simple Task
 */
export const mapDocToTask = (id: string, data: DocumentData): Task => {
  let createdAtTs: Timestamp | null = null;
  if (data.createdAt && typeof data.createdAt.toDate === "function") {
    createdAtTs = data.createdAt;
  } else if (data.createdAt instanceof Timestamp) {
    createdAtTs = data.createdAt;
  }

  return {
    id,
    text: typeof data.text === "string" ? data.text : "",
    createdAt: createdAtTs,
  };
};

/**
 * Formats a task timestamp safely for UI display
 */
export const formatTaskTime = (createdAt: Timestamp | null | undefined): string => {
  if (!createdAt || typeof createdAt.toDate !== "function") {
    return "Just now";
  }
  try {
    return createdAt.toDate().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "Just now";
  }
};
