import { tokenSource } from "@/auth/supabase";
import { config } from "@/lib/config";

import { createApi } from "./client";

export const api = createApi(config.apiUrl, tokenSource);
export { ApiError } from "./client";
export type * from "./types";
