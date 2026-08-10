# TaskFlow - Enterprise Task Management Application 🚀

**TaskFlow** is a modern, responsive web application built with **React**, **TypeScript**, **Tailwind CSS**, and **Firebase (v10)**, featuring enterprise **Keycloak OIDC Single Sign-On (SSO)**, **Role-Based Access Control (RBAC)**, and **Firebase Auth v2 Blocking Functions**.

🌐 **Live Application**: [https://mh-todo-app.web.app](https://mh-todo-app.web.app)

---

## ✨ Features

- 🔐 **Enterprise Authentication**:
  - **Keycloak OIDC SSO Integration** via custom provider (`oidc.keycloack`).
  - Standard **Email / Password Authentication** fallback.
  - Keycloak RP-Initiated Single Sign-Out (SLO).
- 🛡️ **Role-Based Access Control (RBAC)**:
  - Supports **`admin`** and **`user`** roles embedded in Firebase ID Tokens.
  - **Regular Users**: Access and manage their own task subcollections (`/users/{userId}/tasks`).
  - **Admins**: View, filter, and manage tasks across all users via Firestore Collection Group queries.
- ⚡ **Firebase Auth v2 Blocking Functions**:
  - Automatically executes server-side during sign-in using `firebase-functions/v2/identity` (`beforeUserSignedIn`) in region `europe-west1`.
  - Extracts Keycloak identity claims (`preferred_username` and `role`) and embeds custom claims directly into `request.auth.token`.
- 🗄️ **Dedicated Named Firestore Database**:
  - Configured explicitly to target the named database **`todo-list`**.
  - Strict security rules ensuring data isolation and fine-grained permissions.
- 🎨 **Modern Sleek UI**:
  - Glassmorphism design, dark mode palette, smooth micro-animations, and responsive layout powered by Tailwind CSS and Lucide React icons.

---

## 📐 Architecture Overview

```
+-----------------------------------------------------------------------+
|                            Client Web App                             |
|               (React 18 + TypeScript + Vite + Tailwind CSS)           |
+-----------------------------------+-----------------------------------+
                                    |
                    Sign-In via Keycloak OIDC Provider
                                    |
                                    v
+-----------------------------------------------------------------------+
|                    Google Identity Platform / Auth                    |
|                                                                       |
|  --> Triggers Auth v2 Blocking Function: beforeUserSignedIn           |
|      (Region: europe-west1, Gen 2 Node.js 20)                        |
|      Extracts Keycloak claims -> Embeds customClaims:                 |
|      { role: "admin" | "user", preferred_username: "user1" }          |
+-----------------------------------+-----------------------------------+
                                    |
                    Minted Firebase ID Token with Claims
                                    |
                                    v
+-----------------------------------------------------------------------+
|                       Firestore Database: todo-list                   |
|                                                                       |
|  - /users/{userId}                                                    |
|  - /users/{userId}/tasks/{taskId}                                     |
|                                                                       |
|  Security Rules: Evaluates request.auth.token.role & preferred_username|
+-----------------------------------------------------------------------+
```

---

## 📁 Project Structure

```
taskListApp/
├── functions/                  # Firebase Auth v2 Blocking Functions (Node.js 20)
│   ├── index.js                # beforeUserSignedIn trigger in europe-west1
│   └── package.json            # Functions dependencies (firebase-functions v6, firebase-admin)
├── scripts/                    # Firebase Admin SDK CLI utility scripts
│   ├── setUserClaims.cjs       # Set custom claims on user accounts
│   └── listUsers.cjs           # Inspect user custom claims
├── src/
│   ├── components/             # Reusable UI components (Header, TaskList, Modals)
│   ├── context/
│   │   ├── AuthContext.tsx     # OIDC login, token parsing, role state, SLO
│   │   └── TaskContext.tsx     # Real-time Firestore task CRUD operations
│   ├── pages/
│   │   ├── LoginPage.tsx       # Sign-In UI with Keycloak SSO & Email login
│   │   └── DashboardPage.tsx   # Primary task management dashboard
│   ├── types/
│   │   └── task.ts             # TypeScript interfaces (Task, UserRole, UserProfile)
│   ├── firebaseConfig.ts       # Firebase app, auth, named db (todo-list), functions setup
│   ├── App.tsx                 # Routing & global providers
│   └── main.tsx                # React app entrypoint
├── firebase.json               # Firebase Hosting & named Firestore rules target
├── firestore.rules             # Role-based Firestore security rules
└── package.json                # React application dependencies & scripts
```

---

## 🛠️ Getting Started

### Prerequisites
- **Node.js**: v20 or higher
- **npm**: v10 or higher
- **Firebase CLI**: `npx firebase-tools`

### Installation

1. **Clone the repository**:
   ```bash
   git clone <repository-url>
   cd taskListApp
   ```

2. **Install web application dependencies**:
   ```bash
   npm install
   ```

3. **Install Cloud Functions dependencies**:
   ```bash
   cd functions
   npm install
   cd ..
   ```

---

## 🚀 Running Locally

Start the Vite development server:
```bash
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) in your browser.

---

## 📦 Building for Production

To compile TypeScript and create an optimized production bundle:

```bash
npm run build
```

To preview the production build locally:
```bash
npm run preview
```

---

## 🔒 Firestore Security Rules Overview

Rules target the named database **`todo-list`** ([`firestore.rules`](file:///Users/manuelhurtado/Documents/Demos/Firebase/firebaseAuth/taskListApp/firestore.rules)):

```rules
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {

    function isAuthenticated() {
      return request.auth != null;
    }

    function isOwner(userId) {
      return isAuthenticated() && (
        request.auth.uid == userId ||
        request.auth.token.preferred_username == userId
      );
    }

    function isAdmin() {
      return isAuthenticated() && request.auth.token.role == 'admin';
    }

    // Root users collection & tasks subcollection
    match /users/{userId} {
      allow read, write: if isOwner(userId) || isAdmin();

      match /tasks/{taskId} {
        allow read, write: if isOwner(userId) || isAdmin();
      }
    }

    // CollectionGroup rule for tasks across all users
    match /{path=**}/tasks/{taskId} {
      allow read, write: if isAdmin();
    }
  }
}
```

---

## ⚡ Deployment

Deploy to Firebase Hosting, Cloud Functions, and Security Rules:

```bash
# Deploy all resources
npx firebase deploy --project mh-todo-app

# Deploy Hosting only
npx firebase deploy --only hosting --project mh-todo-app

# Deploy Functions only
npx firebase deploy --only functions --project mh-todo-app
```

---

## 📄 License
Licensed under the [Apache License, Version 2.0](LICENSE).
