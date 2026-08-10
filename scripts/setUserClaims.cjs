/**
 * Firebase Admin SDK Helper Script to set custom claims (role and preferred_username) for users
 *
 * Usage:
 *   node scripts/setUserClaims.cjs <uid-or-email> <role> <preferred_username>
 * Example:
 *   node scripts/setUserClaims.cjs lucas@example.com admin lucas
 */

const admin = require("firebase-admin");

// Initialize with Application Default Credentials or Service Account
admin.initializeApp({
  projectId: "mh-todo-app"
});

async function setClaims() {
  const args = process.argv.slice(2);
  if (args.length < 3) {
    console.log("Usage: node scripts/setUserClaims.cjs <uid-or-email> <role> <preferred_username>");
    process.exit(1);
  }

  const [identifier, role, preferredUsername] = args;

  try {
    let user;
    if (identifier.includes("@")) {
      user = await admin.auth().getUserByEmail(identifier);
    } else {
      user = await admin.auth().getUser(identifier);
    }

    const claims = {
      role: role.toLowerCase(),
      preferred_username: preferredUsername
    };

    await admin.auth().setCustomUserClaims(user.uid, claims);
    console.log(`Successfully set custom claims for user ${user.uid} (${user.email || identifier}):`, claims);
  } catch (err) {
    console.error("Error setting custom claims:", err);
    process.exit(1);
  }
}

setClaims();
