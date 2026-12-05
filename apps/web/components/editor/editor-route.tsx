"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Editor } from "./editor";

export function EditorRoute() {
  const id = useSearchParams().get("id");
  if (!id)
    return (
      <p style={{ padding: 48, textAlign: "center" }}>
        No score selected. <Link href="/">Choose one</Link>.
      </p>
    );
  return <Editor key={id} id={id} />;
}
