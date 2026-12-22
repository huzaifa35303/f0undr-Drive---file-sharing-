export interface DriveUser {
  id: string;
  email: string;
  name: string;
  role: "admin" | "user";
  storageChosen?: boolean;
  storageQuotaBytes: number;
  marketingOptIn?: boolean;
  createdAt: string;
}

export interface SystemLogItem {
  id: string;
  level: "info" | "warn" | "error";
  event: string;
  message: string;
  created_at: string;
}

export interface StorageUsage {
  usedBytes: number;
  quotaBytes: number;
  fileCount: number;
}

export interface DriveFolder {
  icon?: string|null;
  id: string;
  owner_id: string;
  color?: string|null;
  tags?:string; cover?:string;
  description?: string;
  parent_id: string | null;
  name: string;
  is_starred: number;
  trashed_at: string | null;
  created_at: string;
  updated_at: string;
  access_role?: string;
  shared_by_name?: string;
  shared_by_email?: string;
}

export interface DriveFile {
  id: string;
  owner_id: string;
  color?: string|null;
  tags?:string; cover?:string;
  description?: string;
  folder_id: string | null;
  name: string;
  mime_type: string;
  size_bytes: number;
  storage_key: string;
  sha256: string;
  is_starred: number;
  trashed_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  access_role?: string;
  shared_by_name?: string;
  shared_by_email?: string;
}

export interface ActivityItem {
  id: string;
  action: string;
  resource_type: string;
  resource_id: string;
  resource_name: string;
  details: string | null;
  created_at: string;
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function isTextMime(mime: string, name: string): boolean {
  if (mime.startsWith("text/")) return true;
  if (mime === "application/json" || mime === "application/xml" || mime === "application/javascript") return true;
  return /\.(md|txt|json|csv|ts|tsx|js|jsx|css|html|yml|yaml|env|sql|py)$/i.test(name);
}
