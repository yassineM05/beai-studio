import { Readable } from "node:stream";
import { requestMeta } from "@/server/audit";
import { openFileDownload } from "@/server/files-access";
import { requireApiUser, route, type IdContext } from "@/server/http";

// Streams a decrypted file. Requires the session AND a fresh signed link bound
// to the same user. Responses are never cached and cannot run scripts.
export const GET = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request);
  const url = new URL(request.url);
  const { file, stream } = await openFileDownload(
    actor,
    (await params).id,
    url.searchParams.get("exp"),
    url.searchParams.get("sig"),
    requestMeta(request.headers),
  );
  const inline =
    /^(image|audio|video)\//.test(file.mimeType) || file.mimeType === "application/pdf";
  const disposition = `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`;
  return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(file.sizeBytes),
      "Content-Disposition": disposition,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; media-src 'self'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
});
