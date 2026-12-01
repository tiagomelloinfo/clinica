import { redirect } from "next/navigation";
import { getAccount, getCurrentUser } from "@/lib/auth";

export default async function Home() {
  redirect((await getCurrentUser()) ? "/dashboard" : (await getAccount()) ? "/clinicas" : "/login");
}
