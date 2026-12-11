// GET /api/messages/:messageId/image  the screenshot attached to a chat message.

import { getMessageImage } from "@/lib/db";

export async function GET(request, { params }) {
  const { messageId } = await params;
  const dataUrl = await getMessageImage(messageId);
  const match = /^data:(.+?);base64,(.+)$/.exec(dataUrl || "");
  if (!match) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(match[2], "base64"), {
    headers: { "Content-Type": match[1], "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
