import type { Metadata } from "next";
import { InvitationLanding } from "@/components/invitation-landing";

export const metadata: Metadata = {
  title: "Приглашение в SplitFlow",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function JoinPage() {
  return (
    <main className="mx-auto max-w-md space-y-5 px-6 py-12">
      <h1 className="text-3xl font-semibold">Приглашение в SplitFlow</h1>
      <InvitationLanding />
    </main>
  );
}
