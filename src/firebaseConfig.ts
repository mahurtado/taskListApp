import { initializeApp } from "firebase/app";
import { getAuth, OAuthProvider } from "firebase/auth";
import { getFirestore, Firestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";

export const firebaseConfig = {
  apiKey: "AIzaSyC1tEJer2dFtubn4fbXQE-ulBmaupSMZlw",
  authDomain: "mh-todo-app.firebaseapp.com",
  projectId: "mh-todo-app",
  storageBucket: "mh-todo-app.firebasestorage.app",
  messagingSenderId: "1018966805266",
  appId: "1:1018966805266:web:c7652779a4cfaec4ffc1cb"
};

// Initialize Firebase App
export const app = initializeApp(firebaseConfig);

// Initialize Auth
export const auth = getAuth(app);

// Initialize Functions in region europe-west1
export const functions = getFunctions(app, "europe-west1");

// Initialize Keycloak Custom OIDC Provider
export const oidcProvider = new OAuthProvider("oidc.keycloack");

// Cloud Firestore targeting specific named database instance "todo-list"
export const db: Firestore = getFirestore(app, "todo-list");
