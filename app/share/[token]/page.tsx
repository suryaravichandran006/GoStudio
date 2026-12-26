import { SharedReviewView } from "@/components/workspace/SharedReviewView";

export default async function SharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <SharedReviewView token={token} />;
}
