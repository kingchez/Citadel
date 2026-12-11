import { redirect } from "next/navigation";

export default function LegacyTopicsRedirectPage() {
  redirect("/topics");
}
