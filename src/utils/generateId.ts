import crypto from "crypto";

export const generateId = (length = 32) => {
  return crypto.randomBytes(length).toString("hex");
};