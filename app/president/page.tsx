import type { Metadata } from "next";
import PresidentApp from "./PresidentApp";
import "./president.css";

export const metadata: Metadata = {
  title: "مكتب رئيس الاتحاد · GSM",
  description: "مكتب رئيس الاتحاد: ترتيب الدوري، أموال الأندية، والأحكام.",
};

export default function PresidentPage() {
  return <PresidentApp />;
}
