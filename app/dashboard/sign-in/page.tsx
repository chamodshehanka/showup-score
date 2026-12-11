import { redirect } from "next/navigation";
import SignIn from "@/components/dashboard/SignIn";
import { currentAdmin } from "../session";

export default async function SignInPage() {
  const admin = await currentAdmin();
  if (admin) redirect(`/dashboard/${admin.communities[0]}`);
  return (
    <main className="wrap dash-signin">
      <span className="kicker">Organizer dashboard</span>
      <h1>Sign in</h1>
      <p className="intro">Sign in with the Google account your maintainer added for your chapter.</p>
      <SignIn
        config={{
          apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
          authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
          projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
        }}
        emulatorUrl={process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL}
      />
    </main>
  );
}
