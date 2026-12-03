import type { DefaultSession } from "next-auth";
import type { Role } from "@/models/enums";

declare module "next-auth" {
  interface User {
    role?: Role;
    districtId?: string | null;
    stateId?: string | null;
    mustChangePassword?: boolean;
  }
  interface Session {
    user: {
      id: string;
      role: Role;
      districtId: string | null;
      stateId: string | null;
      mustChangePassword: boolean;
      /** ms; 0 for sessions from before supervisor portal part 5 */
      signedInAt: number;
    } & DefaultSession["user"];
  }
}
