import { Suspense } from "react";
import { EditorRoute } from "@/components/editor/editor-route";

export const metadata = { title: "musica editor" };

export default function EditPage() {
  return (
    <Suspense fallback={<p style={{ padding: 48, textAlign: "center" }}>Loading…</p>}>
      <EditorRoute />
    </Suspense>
  );
}
