import type { Metadata } from "next";
import Editor from "@/components/edit/Editor";
import "./edit.css";

export const metadata: Metadata = {
  title: "Image Editor — 456 Solutions",
  description: "A photo editor in the browser. Your photo never leaves your computer.",
};

export default function EditPage() {
  return <Editor />;
}
