import { StudioWorkspace } from "@/components/workspace/StudioWorkspace";

export default async function ChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StudioWorkspace initialConversationId={id} />;
}
