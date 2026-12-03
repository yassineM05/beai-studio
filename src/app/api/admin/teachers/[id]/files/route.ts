import { requestMeta } from "@/server/audit";
import { ADMIN_ROLES } from "@/server/auth/permissions";
import { json, requireApiUser, route, type IdContext } from "@/server/http";
import { fileDto } from "@/server/teachers/dto";
import { ingestTeacherUpload } from "@/server/teachers/files";

// Raw-body upload: PUT /api/admin/teachers/:id/files?kind=VOICE_SAMPLE&name=voix.webm
// The body is streamed to disk with a size cap; nothing is buffered in memory.
export const PUT = route<IdContext>(async (request, { params }) => {
  const actor = await requireApiUser(request, ADMIN_ROLES);
  const url = new URL(request.url);
  const length = Number(request.headers.get("content-length"));
  const { file, warnings } = await ingestTeacherUpload({
    actor,
    teacherId: (await params).id,
    kind: url.searchParams.get("kind"),
    originalName: url.searchParams.get("name") ?? "fichier",
    body: request.body,
    contentLength: Number.isFinite(length) && length > 0 ? length : null,
    request: requestMeta(request.headers),
  });
  return json({ file: fileDto(file), warnings }, 201);
});
