import { getApps, initializeApp, type App } from "firebase-admin/app";

// One Admin SDK app per process, shared by Firestore and Auth. On App Hosting
// credentials and project come from the environment; locally the emulators
// (FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST) need a project id.

export function adminApp(): App {
  const emulated = process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST;
  return getApps()[0] ?? initializeApp(
    emulated ? { projectId: process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT || "demo-showup" } : undefined,
  );
}
