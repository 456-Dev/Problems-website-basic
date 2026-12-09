import type { Metadata } from "next";
import Splice from "@/components/edit/Splice";
import "../edit/edit.css";
import "./splice.css";

export const metadata: Metadata = {
  title: "Splice — 456 Image Editor",
  description: "Mix two photos: keep one photo's structure, take the other's appearance. Runs on your GPU.",
};

export default function SplicePage() {
  return <Splice />;
}
