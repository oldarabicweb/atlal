import type { APIRoute } from "astro";
import { endSession } from "../lib/auth";

export const GET: APIRoute = ({ cookies, redirect }) => {
  endSession(cookies);
  return redirect("/");
};
