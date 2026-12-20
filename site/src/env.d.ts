/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    user: import("./lib/auth").SessionUser | null;
    cacheable: boolean;
    lang: import("./lib/lang").Lang;
    path: string;
  }
}
