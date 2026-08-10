const admin = require("firebase-admin");

admin.initializeApp({
  projectId: "mh-todo-app"
});

async function listUsers() {
  const result = await admin.auth().listUsers();
  console.log("Found users in Firebase Auth:");
  result.users.forEach((u) => {
    console.log(`- UID: ${u.uid}, Email: ${u.email || "N/A"}, DisplayName: ${u.displayName || "N/A"}, CustomClaims:`, u.customClaims);
  });
}

listUsers().catch(console.error);
