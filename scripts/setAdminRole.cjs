/**
 * Helper script to assign Firebase Custom Claims (e.g., role: 'admin' or role: 'user')
 * to a target user UID or Email using Firebase Admin SDK.
 * 
 * Usage:
 *   node scripts/setAdminRole.cjs <uid-or-email> <admin|user>
 * 
 * Example:
 *   node scripts/setAdminRole.cjs admin1@example.com admin
 *   node scripts/setAdminRole.cjs user1@example.com user
 */

const admin = require("firebase-admin");

// Initialize Firebase Admin with Application Default Credentials or Project ID
if (!admin.apps.length) {
  admin.initializeApp({
    projectId: "mh-todo-app"
  });
}

async function setRole(identifier, role) {
  if (!identifier || !role) {
    console.error("Usage: node scripts/setAdminRole.cjs <uid-or-email> <admin|user>");
    process.exit(1);
  }

  let uid = identifier;

  // If email is passed, resolve UID
  if (identifier.includes("@")) {
    try {
      const user = await admin.auth().getUserByEmail(identifier);
      uid = user.uid;
      console.log(`Found user ${identifier} with UID: ${uid}`);
    } catch (err) {
      console.error(`User with email ${identifier} not found in Firebase Auth.`);
      process.exit(1);
    }
  }

  try {
    await admin.auth().setCustomUserClaims(uid, { role });
    console.log(`✅ Successfully assigned claim { role: '${role}' } to user UID: ${uid}`);
    console.log(`Note: Ask the user to click 'Refresh Claims' in the app or sign out and back in for the new claim token to take effect.`);
  } catch (err) {
    console.error("Error setting custom claims:", err);
    process.exit(1);
  }
}

const args = process.argv.slice(2);
setRole(args[0], args[1] || "admin");
