import type { Metadata } from "next";
import { KdsContainer } from "@/features/restaurant/presentation/KdsContainer";

export const metadata: Metadata = {
  title: "Kitchen Display | RestroInn",
  robots: { index: false, follow: false },
};

export default async function StandaloneKdsPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <KdsContainer displayToken={token} />;
}
