import { notFound } from "next/navigation";
import { Workspace } from "../studio/workspace";
export default function Preview() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <Workspace
      demo
      user={{
        id: "demo",
        displayName: "Maya Lin",
        email: "maya@example.com",
        role: "admin",
        zone: "Asia/Kolkata",
        emailReminders: false,
      }}
      sessionError=""
    />
  );
}
