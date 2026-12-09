import { createHash, randomBytes } from "node:crypto";

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("hex");
/** Only hashes of tokens are ever stored. */
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
