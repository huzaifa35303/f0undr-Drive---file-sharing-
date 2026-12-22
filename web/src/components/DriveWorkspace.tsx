"use client";

import {useLibrary} from "./Library";
import {DescriptionButton,DescriptionDialog,DescriptionItem} from "./Description";
import { QuickActions } from "./QuickActions";
import {Notifications,Notice,LabelDot,FileOptions} from "./WorkspaceExtras";
import { DriveTools } from "./DriveTools";
import { useTransfers } from "./Transfers";
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CircleCheck,
  CircleAlert,
  Activity,
  ChevronRight,
  Clock,
  Download,
  Eye,
  File as FileIcon,
  FileAudio,
  FileCode,
  FileImage,
  FileText,
  FileVideo,
  Folder,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  LogOut,
  Menu,
  Pencil,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  Settings,
  Share2,
  Shield,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  ActivityItem,
  DriveFile,
  DriveFolder,
  DriveUser,
  formatBytes,
  formatRelativeDate,
  StorageUsage,
  SystemLogItem,
} from "@/lib/format";
import { FilePreviewModal, type PreviewFile } from "./FilePreviewModal";
import { ShareModal } from "./ShareModal";
import { AccountModal } from "./AccountModal";
import { LegalFooter } from "./LegalFooter";
import { DriveWorkspaceSkeleton, InlineSpinner, SkeletonRows } from "./LoadingUI";

type Section = "my-drive" | "shared" | "recent" | "starred" | "activity" | "logs" | "trash";

interface DriveWorkspaceProps {
  user: DriveUser;
  initialUsage: StorageUsage;
  initialListing?: Promise<Response|null>;
  onLogout: () => void;
  onUserDeleted: () => void;
}

interface DroppedEntryFile {
  file: File;
  relativePath: string;
}

async function readDataTransferFiles(dataTransfer: DataTransfer): Promise<DroppedEntryFile[]> {
  const items = Array.from(dataTransfer.items ?? []);
  const entries = items
    .map((item) => (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => Boolean(entry));

  if (entries.length === 0) {
    return Array.from(dataTransfer.files ?? []).map((file) => ({
      file,
      relativePath: file.name,
    }));
  }

  const collected: DroppedEntryFile[] = [];

  async function traverse(entry: FileSystemEntry, prefix: string): Promise<void> {
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) => {
        (entry as FileSystemFileEntry).file(resolve, reject);
      });
      collected.push({
        file,
        relativePath: prefix ? `${prefix}/${file.name}` : file.name,
      });
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      const readBatch = (): Promise<FileSystemEntry[]> =>
        new Promise((resolve, reject) => reader.readEntries(resolve, reject));

      let batch = await readBatch();
      while (batch.length > 0) {
        for (const child of batch) {
          await traverse(child, nextPrefix);
        }
        batch = await readBatch();
      }
    }
  }

  for (const entry of entries) {
    await traverse(entry, "");
  }
  return collected;
}

function FileTypeIcon({ mime, name }: { mime: string; name: string }) {
  if (mime.startsWith("image/")) return <FileImage className="w-5 h-5 text-[#0f766e]" aria-hidden="true" />;
  if (mime.startsWith("video/")) return <FileVideo className="w-5 h-5 text-[#b45309]" aria-hidden="true" />;
  if (mime.startsWith("audio/")) return <FileAudio className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />;
  if (mime === "application/pdf" || mime.startsWith("text/markdown")) {
    return <FileText className="w-5 h-5 text-[#b91c1c]" aria-hidden="true" />;
  }
  if (/\.(json|ts|tsx|js|jsx|css|html|py|sql)$/i.test(name) || mime === "application/json") {
    return <FileCode className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />;
  }
  return <FileIcon className="w-5 h-5 text-[var(--ink-muted)]" aria-hidden="true" />;
}

export function DriveWorkspace({ user, initialUsage, initialListing, onLogout, onUserDeleted }: DriveWorkspaceProps) {
  const [section, setSection] = useState<Section>("my-drive");
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [editingNote,setEditingNote]=useState<{item:DescriptionItem;type:"file"|"folder"}|null>(null);
  function noteButton(item:DescriptionItem,type:"file"|"folder"){
    if(section==="trash"||item.owner_id!==user.id)return null;
    return <DescriptionButton item={item} onOpen={()=>setEditingNote({item,type})}/>;
  }
  const [rawFolders, setFolders] = useState<DriveFolder[]>([]);
  const [rawFiles, setFiles] = useState<DriveFile[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<Array<{ id: string; name: string }>>([]);
  const [usage, setUsage] = useState<StorageUsage>(initialUsage);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [systemLogs, setSystemLogs] = useState<SystemLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [dragActive, setDragActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const viewPreference = "drive-view-" + user.id;
  useEffect(() => {
    try { setViewMode(localStorage.getItem(viewPreference)==="list"?"list":"grid") } catch {}
  }, [viewPreference]);
  function rememberView(mode: "grid" | "list") {
    setViewMode(mode);
    try { localStorage.setItem(viewPreference,mode) } catch {}
  }
  const [collapsed,setCollapsed]=useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newMenuOpen, setNewMenuOpen] = useState(false);

  const [previewFile, setPreviewFile] = useState<PreviewFile | null>(null);
  const previewId = previewFile?.id;
  useEffect(()=>{
    if (!previewId) return;
    const timer=setTimeout(()=>void fetch("/api/tools",{method:"POST",body:JSON.stringify({action:"opened",id:previewId})}).catch(()=>null),600);
    return ()=>clearTimeout(timer);
  },[previewId]);
  const [shareTarget, setShareTarget] = useState<{ type: "file" | "folder"; id: string; name: string; expiry?:string } | null>(null);
  const [events,setEvents]=useState<Notice[]>([]);
  const [accountOpen, setAccountOpen] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renameTarget, setRenameTarget] = useState<{ type: "file" | "folder"; id: string; name: string } | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [toast, setToast] = useState<{message:string;error:boolean} | null>(null);
  const latestRequest = useRef(0);
  const deleting = useRef(new Set<string>());
  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), toast.error ? 6000 : 3600);
    return () => clearTimeout(timeout);
  }, [toast]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  function showToast(message: string, error = false) {
    setToast({message,error});
  }

  useEffect(() => {
    let stopped = false;
    let last: string | undefined;
    async function checkLinks() {
      try {
        const response = await fetch("/api/activity?links=1", {cache:"no-store"});
        if(response.status===401&&!stopped){location.reload();return;}
        if (!response.ok || stopped) return;
        const {logs,events} = await response.json();
        if (stopped) return;
        setEvents(events??[]);
        const event = logs?.[0];
        if (last !== undefined && event && event.id !== last) {
          showToast(event.action === "link_opened" ? "A public link was opened. See Activity." : "Download requested for " + event.resource_name);
          if (section === "activity") {
            const latest = await fetch("/api/activity");
            if (latest.ok && !stopped) setActivities((await latest.json()).logs);
          }
        }
        last = event?.id ?? "";
      } catch {}
    }
    const initial = setTimeout(checkLinks, 1200);
    const timer = setInterval(checkLinks, 12000);
    return () => { stopped = true; clearTimeout(initial); clearInterval(timer); };
  }, [user.id, section]);

  const firstListing = useRef(initialListing);
  const currentLoad = useRef<AbortController | null>(null);
  const viewKey = JSON.stringify([section,currentFolderId,searchQuery.trim()]);
  const [loadedView, setLoadedView] = useState("");
  const [failedView, setFailedView] = useState("");
  const cache=useRef(new Map<string,{files:DriveFile[];folders:DriveFolder[];time:number}>());
  const fetchItems = useCallback(async () => {
    const request = ++latestRequest.current;
    currentLoad.current?.abort();
    const controller = new AbortController();
    currentLoad.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]);
    const cached=cache.current.get(viewKey);
    if(cached&&Date.now()-cached.time<30000&&section==="my-drive"&&!searchQuery){
      setFiles(cached.files);setFolders(cached.folders);setLoadedView(viewKey);
    }
    setLoading(true);
    setFailedView("");
    try {
      const query=searchQuery.trim();
      const logs=!query&&(section==="activity"||section==="logs");
      const params = new URLSearchParams({section});
      if(currentFolderId&&(section==="my-drive"||section==="shared"))params.set("folderId",currentFolderId);
      if(query)params.set("q",query);
      const url=logs?"/api/"+section:"/api/items?"+params.toString();
      const prefetched = firstListing.current;
      firstListing.current=undefined;
      const early=url==="/api/items?section=my-drive" ? await prefetched : null;
      if(controller.signal.aborted)return;
      const res=prefetched&&url==="/api/items?section=my-drive"?early:await fetch(url,{signal,cache:"no-store"});
      if(!res?.ok)throw Error("Refresh failed");
      const data=await res.json();
      if(request!==latestRequest.current)return;
      if(logs){
        if(section==="activity")setActivities(data.logs??[]);
        else setSystemLogs(data.logs??[]);
      }else{
        if(section==="my-drive"&&!searchQuery){
          if(cache.current.size>=10)cache.current.clear();
          cache.current.set(viewKey,{files:data.files??[],folders:data.folders??[],time:Date.now()});
        }
        setFolders(data.folders??[]);
        setFiles(data.files??[]);
        setBreadcrumbs(data.breadcrumbs??[]);
        if(data.usage)setUsage(data.usage);
      }
      setLoadedView(viewKey);
    }catch{
      if(request===latestRequest.current&&!controller.signal.aborted){
        setFailedView(viewKey);
        showToast("Could not refresh Drive. Please retry.",true);
      }
    }finally{
      if(request===latestRequest.current)setLoading(false);
    }
  }, [section,currentFolderId,searchQuery,viewKey]);

  useEffect(()=>{
    const timer=setTimeout(()=>void fetchItems(),searchQuery.trim()?150:0);
    return ()=>{clearTimeout(timer);currentLoad.current?.abort();latestRequest.current++};
  },[fetchItems,searchQuery]);
  const currentRefresh = useRef(fetchItems);
  currentRefresh.current = fetchItems;

  const enabled=!["trash","activity","logs"].includes(section);
  const lib=useLibrary(user.id,rawFiles,rawFolders,viewKey,fetchItems,id=>{setSection("my-drive");setSearchQuery("");setCurrentFolderId(id)},showToast,enabled,section==="my-drive"&&!currentFolderId&&!searchQuery);
  const {files,folders}=lib;
  useEffect(()=>{fetch("/api/tools",{method:"POST",body:JSON.stringify({action:"maintenance"})}).catch(()=>null)},[]);
  const {enqueue, uploading, panel} = useTransfers(fetchItems);
  function uploadEntries(entries: DroppedEntryFile[]) {
    setNewMenuOpen(false);
    enqueue(entries, section === "my-drive" || section === "shared" ? currentFolderId : null, section==="shared");
  }

  function handleInputFiles(fileList: FileList | File[]) {
    const entries = Array.from(fileList).map((file) => ({
      file,
      relativePath: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
    }));
    uploadEntries(entries);
  }

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const res = await fetch("/api/items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newFolderName.trim(),
        parentId: section === "my-drive" || section === "shared" ? currentFolderId : null,
      }),
    });
    if (res.ok) {
      setNewFolderName("");
      setNewFolderOpen(false);
      showToast("Folder created.");
      fetchItems();
    } else {
      const data = await res.json();
      showToast(data.error ?? "Could not create folder.", true);
    }
  }

  async function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    const res = await fetch(`/api/items/${renameTarget.type}/${renameTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: renameValue.trim() }),
    });
    if (res.ok) {
      setRenameTarget(null);
      showToast("Renamed successfully.");
      fetchItems();
    }
  }

  async function handleToggleStar(type: "file" | "folder", id: string, current: number) {
    await fetch(`/api/items/${type}/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isStarred: current === 0 }),
    });
    fetchItems();
  }

  async function handleTrash(type: "file" | "folder", id: string, trashed: boolean) {
    const res = await fetch(`/api/items/${type}/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trashed }),
    });
    if (res.ok) {
      showToast(trashed ? "Moved to trash." : "Restored from trash.");
      fetchItems();
    } else {
      const data = await res.json();
      showToast(data.error ?? "Action denied.", true);
    }
  }

  async function handlePermanentDelete(type: "file" | "folder", id: string) {
    if (deleting.current.has(id)) return;
    const item = (type === "folder" ? folders : files).find(row => row.id === id);
    if (!item || !window.confirm("Permanently delete “" + item.name + "”" +
      (type === "folder" ? " and all its contents" : "") + "? This cannot be undone.")) return;
    deleting.current.add(id);
    try {
      const res = await fetch(`/api/items/${type}/${encodeURIComponent(id)}`, {method:"DELETE"});
      const data = await res.json().catch(() => null);
      const removed = data?.removed;
      if (!res.ok || data?.ok !== true || !removed?.[type === "folder" ? "folders" : "files"]?.includes(id)) {
        showToast(data?.error || "Deletion could not be confirmed. Check Trash and retry.", true);
        return;
      }
      latestRequest.current++;
      setFolders(prev => prev.filter(row => !removed.folders.includes(row.id)));
      setFiles(prev => prev.filter(row => !removed.files.includes(row.id)));
      showToast("“" + item.name + "” permanently deleted.");
    } catch {
      showToast("Connection interrupted. Check Trash before retrying.", true);
    } finally {
      deleting.current.delete(id);
      void currentRefresh.current();
    }
  }

  async function handleDeleteLog(id?: string) {
    const url = id ? `/api/logs?id=${encodeURIComponent(id)}` : "/api/logs?all=1";
    const res = await fetch(url, { method: "DELETE" });
    if (res.ok) {
      showToast(id ? "Log entry deleted." : "All logs cleared.");
      fetchItems();
    }
  }

  function switchSection(next: Section) {
    setSection(next);
    setCurrentFolderId(null);
    setSearchQuery("");
    setMobileMenuOpen(false);
  }

  const quotaPct = Math.min(100, Math.round((usage.usedBytes / Math.max(usage.quotaBytes, 1)) * 100));

  const navItems: Array<{ id: Section; label: string; icon: React.ReactNode }> = [
    { id: "my-drive", label: "My Drive", icon: <HardDrive className="w-4 h-4" aria-hidden="true" /> },
    { id: "shared", label: "Shared with me", icon: <Users className="w-4 h-4" aria-hidden="true" /> },
    { id: "recent", label: "Recent", icon: <Clock className="w-4 h-4" aria-hidden="true" /> },
    { id: "starred", label: "Starred", icon: <Star className="w-4 h-4" aria-hidden="true" /> },
    { id: "activity", label: "Activity", icon: <Activity className="w-4 h-4" aria-hidden="true" /> },
    { id: "logs", label: "Logs", icon: <ScrollText className="w-4 h-4" aria-hidden="true" /> },
    { id: "trash", label: "Trash", icon: <Trash2 className="w-4 h-4" aria-hidden="true" /> },
  ];

  const sectionTitle = searchQuery.trim()
    ? `Search results for "${searchQuery.trim()}"`
    : navItems.find((n) => n.id === section)?.label ?? "My Drive";

  return (
    <div
      className="min-h-screen flex bg-[var(--bg)] text-[var(--ink)] relative"
      onDragOver={(e) => {
        e.preventDefault();
        if(e.dataTransfer.types.includes("application/x-drive"))return;
        if (!dragActive) setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={async (e) => {
        e.preventDefault();
        setDragActive(false);
        const dropped = await readDataTransferFiles(e.dataTransfer);
        if (dropped.length > 0) uploadEntries(dropped);
      }}
    >
      {dragActive && (
        <div className="fixed inset-0 z-50 bg-[var(--accent)]/15 border-4 border-dashed border-[var(--accent)] flex items-center justify-center pointer-events-none">
          <div className="bg-[var(--surface)] px-8 py-6 rounded-2xl shadow-xl text-center">
            <Upload className="w-8 h-8 text-[var(--accent)] mx-auto mb-2" aria-hidden="true" />
            <div className="text-base font-semibold">Drop files or folders to upload to f0undr Drive</div>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleInputFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: "", directory: "" } as React.InputHTMLAttributes<HTMLInputElement>)}
        className="hidden"
        onChange={(e) => {
          if (e.target.files) handleInputFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside style={{"--drive-width":lib.width+"px"} as React.CSSProperties}
        aria-label="Primary Drive Navigation"
        className={`${collapsed?"lg:hidden":""} fixed lg:static lg:w-[var(--drive-width)] shrink-0 inset-y-0 left-0 z-40 w-64 bg-[var(--surface)] border-r border-[var(--line)] flex flex-col justify-between p-4 transition-transform duration-200 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div>
          <div className="flex items-center justify-between px-2 py-1.5 mb-5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[var(--accent)] text-white flex items-center justify-center">
                <HardDrive className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <span className="font-semibold text-base tracking-tight block leading-none">f0undr Drive</span>
                <span className="text-xs text-[var(--ink-muted)]">by f0undr Team</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-[var(--surface-muted)]"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative mb-5">
            <button
              type="button"
              onClick={() => setNewMenuOpen((v) => !v)}
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium flex items-center justify-center gap-2 shadow-xs transition-colors"
            >
              {uploading ? <InlineSpinner /> : <Plus className="w-4 h-4" aria-hidden="true" />}
              <span>{uploading ? "Uploading..." : "New"}</span>
            </button>

            {newMenuOpen && (
              <div className="absolute left-0 right-0 mt-2 bg-[var(--surface)] border border-[var(--line)] rounded-xl shadow-lg py-1.5 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full px-3.5 py-2 text-left text-sm hover:bg-[var(--surface-muted)] flex items-center gap-2.5"
                >
                  <Upload className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>Upload files (ZIP, PDF, Sheets...)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    folderInputRef.current?.click();
                  }}
                  className="w-full px-3.5 py-2 text-left text-sm hover:bg-[var(--surface-muted)] flex items-center gap-2.5"
                >
                  <Folder className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>Upload folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    setNewFolderOpen(true);
                  }}
                  className="w-full px-3.5 py-2 text-left text-sm hover:bg-[var(--surface-muted)] flex items-center gap-2.5"
                >
                  <FolderPlus className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>New folder</span>
                </button>
              </div>
            )}
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = section === item.id && !searchQuery.trim();
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchSection(item.id)}
                  className={`w-full px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors ${
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                      : "text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}



            {user.role === "admin" && (
              <Link
                href="/admin"
                className="w-full px-3 py-2 rounded-lg text-sm font-medium flex items-center gap-3 text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)] transition-colors"
              >
                <Shield className="w-4 h-4 text-[var(--accent)]" aria-hidden="true" />
                <span>Admin Panel</span>
              </Link>
            )}
          </nav>
        </div>

        <div className="pt-4 border-t border-[var(--line)] space-y-3">
          <div className="px-2">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--ink)] mb-1.5">
              <button onClick={()=>setAccountOpen(true)} className="text-[var(--accent)] hover:underline">Manage storage</button>
              <span className="tabular-nums">{quotaPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[var(--surface-muted)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent)] rounded-full"
                style={{ width: `${Math.max(quotaPct, usage.usedBytes > 0 ? 3 : 0)}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
              {formatBytes(usage.usedBytes)} of {formatBytes(usage.quotaBytes)} used ({usage.fileCount} files)
            </p>
          </div>

          <div className="p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--ink)] truncate">{user.name}</div>
              <div className="text-xs text-[var(--ink-muted)] truncate">{user.email}</div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setAccountOpen(true)}
                title="Account and privacy settings"
                aria-label="Account and privacy settings"
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                aria-label="Sign out"
                className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--ink)]"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-[var(--surface)] border-b border-[var(--line)] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-[var(--surface-muted)]"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button type="button" className="hidden lg:block p-2" aria-label={collapsed?"Show sidebar":"Hide sidebar"} aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}><Menu size={18}/></button>
            <div className="relative flex-1 max-w-xl">
              <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-2.5" aria-hidden="true" />
              <label htmlFor="drive-search" className="sr-only">
                Search in Drive
              </label>
              <input
                id="drive-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search names and descriptions"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[var(--bg)] border border-[var(--line)] focus:bg-[var(--surface)]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <QuickActions search={value=>{switchSection("my-drive");setSearchQuery(value)}} actions={[
              ...navItems.map(item=>({label:item.label,run:()=>switchSection(item.id)})),
              {label:"Account settings",run:()=>setAccountOpen(true)},
              {label:"Switch to "+(viewMode==="grid"?"list":"grid")+" view",run:()=>rememberView(viewMode==="grid"?"list":"grid")},
              ...(section==="my-drive"&&!searchQuery?[{label:"New folder",run:()=>setNewFolderOpen(true)},{label:"Upload files",run:()=>fileInputRef.current?.click()}]:[]),
              ...(loadedView===viewKey&&section!=="trash"?[
                ...folders.map(f=>({label:f.name,detail:"Folder",run:()=>{switchSection(section==="shared"?"shared":"my-drive");setCurrentFolderId(f.id)}})),
                ...files.map(f=>({label:f.name,detail:formatBytes(f.size_bytes),run:()=>setPreviewFile(f)}))
              ]:[])
            ]}/>
            <Notifications events={events} userId={user.id}/>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs font-medium"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload</span>
            </button>
            <div className="flex rounded-lg border border-[var(--line)] p-0.5 bg-[var(--bg)]">
              <button
                type="button"
                onClick={() => rememberView("grid")}
                aria-label="Grid view"
                className={`p-1.5 rounded-md ${
                  viewMode === "grid" ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs" : "text-[var(--ink-muted)]"
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => rememberView("list")}
                aria-label="List view"
                className={`p-1.5 rounded-md ${
                  viewMode === "list" ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs" : "text-[var(--ink-muted)]"
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {loadedView===viewKey&&enabled&&lib.toolbar}
          {loadedView===viewKey && section==="my-drive" && !searchQuery && <><FileOptions files={files} folders={folders} refresh={fetchItems} restore={file=>enqueue([{file,relativePath:file.name}],currentFolderId)}/><DriveTools key={currentFolderId||"root"} files={files} folderId={currentFolderId} preview={setPreviewFile} refresh={fetchItems}/></> }
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center flex-wrap gap-1.5 text-sm">
              <button
                type="button"
                onClick={() => setCurrentFolderId(null)}
                className={`font-semibold text-base ${
                  breadcrumbs.length > 0 ? "text-[var(--ink-muted)] hover:text-[var(--ink)]" : "text-[var(--ink)]"
                }`}
              >
                {sectionTitle}
              </button>
              {breadcrumbs.map((crumb) => (
                <React.Fragment key={crumb.id}>
                  <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => setCurrentFolderId(crumb.id)}
                    className="font-medium text-base text-[var(--ink)] hover:underline"
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              ))}
            </div>

            {section === "my-drive" && !searchQuery && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs font-medium"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upload folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewFolderOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-xs font-medium"
                >
                  <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New folder</span>
                </button>
              </div>
            )}

            {section === "logs" && systemLogs.length > 0 && !searchQuery && (
              <button
                type="button"
                onClick={() => handleDeleteLog()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)]/50 hover:bg-[var(--danger-soft)] text-[var(--danger)] text-xs font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear all logs</span>
              </button>
            )}
          </div>

          {loading&&<div role="status" aria-label="Updating Drive" className="fd-loading-line"/>}
          {failedView===viewKey&&<button className="mb-4 rounded-lg border p-3 text-sm" onClick={()=>fetchItems()}>Could not refresh. Try again</button>}
          {loadedView!==viewKey ? failedView===viewKey ? null : (
            section === "activity" || section === "logs" ? (
              <SkeletonRows rows={5} />
            ) : (
              <DriveWorkspaceSkeleton viewMode={viewMode} />
            )
          ) : section === "activity" && !searchQuery.trim() ? (
            <div className="space-y-3">
              <p className="text-xs text-[var(--ink-muted)]">
                Immutable workspace audit trail. Activity records cannot be deleted.
              </p>
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl divide-y divide-[var(--line)]">
                {activities.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[var(--ink-muted)]">No activity recorded yet.</div>
                ) : (
                  activities.map((act) => (
                    <div key={act.id} className="px-4 py-3 flex items-center justify-between gap-4 text-sm">
                      <div className="min-w-0">
                        <span className="font-medium text-[var(--ink)] capitalize">
                          {act.action.replace(/_/g, " ")}
                        </span>{" "}
                        <span className="text-[var(--ink-muted)]">{act.resource_type}</span>{" "}
                        <span className="font-medium text-[var(--ink)]">{act.resource_name}</span>
                        {act.details && <span className="text-xs text-[var(--ink-muted)] ml-2">({act.details})</span>}
                      </div>
                      <span className="text-xs text-[var(--ink-muted)] shrink-0">
                        {formatRelativeDate(act.created_at)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : section === "logs" && !searchQuery.trim() ? (
            <div className="space-y-3">
              <p className="text-xs text-[var(--ink-muted)]">
                Operational event logs (sessions, uploads, storage changes). You can delete individual entries or clear all logs.
              </p>
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl divide-y divide-[var(--line)]">
                {systemLogs.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[var(--ink-muted)]">No logs recorded yet.</div>
                ) : (
                  systemLogs.map((log) => (
                    <div key={log.id} className="px-4 py-3 flex items-center justify-between gap-4 text-sm">
                      <div className="min-w-0">
                        <span className="text-xs font-mono px-2 py-0.5 rounded bg-[var(--surface-muted)] text-[var(--ink)] mr-2">
                          {log.event}
                        </span>
                        <span className="text-[var(--ink)]">{log.message}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-[var(--ink-muted)]">
                          {formatRelativeDate(log.created_at)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteLog(log.id)}
                          aria-label="Delete log entry"
                          title="Delete log entry"
                          className="p-1.5 rounded-md hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : folders.length === 0 && files.length === 0 ? (
            <div className="bg-[var(--surface)] border border-dashed border-[var(--line)] rounded-2xl p-12 text-center">
              <Upload className="w-8 h-8 text-[var(--ink-muted)] mx-auto mb-3" aria-hidden="true" />
              <h2 className="text-base font-medium text-[var(--ink)]">
                {section === "trash" ? "Trash is empty" : "Nothing here yet"}
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                {section === "trash"
                  ? "Restore items or delete them permanently. Optional 30-day cleanup is in Dashboard."
                  : "Drag and drop files or folders here, or upload ZIP archives, PDFs, spreadsheets, and documents."}
              </p>
              {section !== "trash" && (
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium"
                  >
                    Upload files
                  </button>
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="px-4 py-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-sm font-medium"
                  >
                    Upload folder
                  </button>
                </div>
              )}
            </div>
          ) : viewMode === "grid" ? (
            <div className="space-y-6">
              {folders.length > 0 && (
                <section>
                  <h2 className="text-xs font-medium text-[var(--ink-muted)] mb-2.5">Folders</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {folders.map((folder) => (
                      <div
                        key={folder.id} {...lib.attrs(folder)}
                        className="group bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--accent)]/50 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 min-w-0 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (section !== "trash") {
                              if (section !== "shared") setSection("my-drive");
                              setCurrentFolderId(folder.id);
                            }
                          }}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left"
                        >
                          <Folder className="w-5 h-5 text-[var(--accent)] shrink-0 fill-[var(--accent-soft)]" aria-hidden="true" />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-[var(--ink)] truncate"><LabelDot color={folder.color}/>{folder.name}</div>
                            {folder.shared_by_name && (
                              <div className="text-xs text-[var(--ink-muted)] truncate">
                                From {folder.shared_by_name}
                              </div>
                            )}
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          {section === "trash" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleTrash("folder", folder.id, false)}
                                aria-label={`Restore ${folder.name}`}
                                title="Restore"
                                className="p-1.5 rounded-md hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePermanentDelete("folder", folder.id)}
                                aria-label={`Delete ${folder.name} forever`}
                                title="Delete forever"
                                className="p-1.5 rounded-md hover:bg-[var(--danger-soft)] text-[var(--danger)]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleStar("folder", folder.id, folder.is_starred)}
                                aria-label={`Star ${folder.name}`}
                                title="Star"
                                className="p-1.5 rounded-md hover:bg-[var(--surface-muted)]"
                              >
                                <Star
                                  className={`w-3.5 h-3.5 ${
                                    folder.is_starred ? "fill-amber-400 text-amber-500" : "text-[var(--ink-muted)]"
                                  }`}
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setShareTarget({ type: "folder", id: folder.id, name: folder.name })
                                }
                                aria-label={`Share ${folder.name}`}
                                title="Share"
                                className="p-1.5 rounded-md hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRenameTarget({ type: "folder", id: folder.id, name: folder.name });
                                  setRenameValue(folder.name);
                                }}
                                aria-label={`Rename ${folder.name}`}
                                title="Rename"
                                className="p-1.5 rounded-md hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {folder.access_role === "owner" && (
                                <button
                                  type="button"
                                  onClick={() => handleTrash("folder", folder.id, true)}
                                  aria-label={`Move ${folder.name} to trash`}
                                  title="Move to trash"
                                  className="p-1.5 rounded-md hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                        {lib.select(folder)}{noteButton(folder,"folder")}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {files.length > 0 && (
                <section>
                  <h2 className="text-xs font-medium text-[var(--ink-muted)] mb-2.5">Files</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {files.map((file) => (
                      <div
                        key={file.id} {...lib.attrs(file)}
                        className="bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--accent)]/50 rounded-xl p-3.5 flex flex-col min-w-0 gap-2 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewFile(file)}
                          className="text-left group min-w-0"
                        >
                          <div className="h-24 rounded-lg bg-[var(--bg)] border border-[var(--line)] flex items-center justify-center overflow-hidden mb-3">
                            {file.mime_type.startsWith("image/") ? (
                              <img
                                src={`/api/files/${file.id}/content`}
                                alt={`Preview thumbnail of ${file.name}`}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <FileTypeIcon mime={file.mime_type} name={file.name} />
                            )}
                          </div>
                          <div className="text-sm font-medium text-[var(--ink)] truncate group-hover:text-[var(--accent)]">
                            <LabelDot color={file.color}/>{file.name}
                          </div>
                          <div className="mt-0.5 text-xs text-[var(--ink-muted)] flex items-center justify-between">
                            <span>{formatBytes(file.size_bytes)}</span>
                            <span>{formatRelativeDate(file.updated_at)}</span>
                          </div>
                        </button>

                        {lib.select(file)}{noteButton(file,"file")}
                        <div className="mt-auto pt-2 border-t border-[var(--line)] flex flex-wrap gap-1 items-center justify-between">
                          {section === "trash" ? (
                            <div className="flex items-center gap-2 w-full justify-end">
                              <button
                                type="button"
                                onClick={() => handleTrash("file", file.id, false)}
                                className="px-2.5 py-1 rounded text-xs font-medium hover:bg-[var(--surface-muted)] flex items-center gap-1"
                              >
                                <RotateCcw className="w-3.5 h-3.5" /> Restore
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePermanentDelete("file", file.id)}
                                className="px-2.5 py-1 rounded text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)] flex items-center gap-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Delete
                              </button>
                            </div>
                          ) : (
                            <>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setPreviewFile(file)}
                                  aria-label={`Preview ${file.name}`}
                                  title="Preview"
                                  className="p-1.5 rounded-md hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                <a
                                  href={`/api/files/${file.id}/content?download=1`}
                                  aria-label={`Download ${file.name}`}
                                  title="Download"
                                  className="p-1.5 rounded-md hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShareTarget({ type: "file", id: file.id, name: file.name })
                                  }
                                  aria-label={`Share ${file.name}`}
                                  title="Share"
                                  className="p-1.5 rounded-md hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                                >
                                  <Share2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleToggleStar("file", file.id, file.is_starred)}
                                  aria-label={`Star ${file.name}`}
                                  title="Star"
                                  className="p-1.5 rounded-md hover:bg-[var(--surface-muted)]"
                                >
                                  <Star
                                    className={`w-3.5 h-3.5 ${
                                      file.is_starred ? "fill-amber-400 text-amber-500" : "text-[var(--ink-muted)]"
                                    }`}
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenameTarget({ type: "file", id: file.id, name: file.name });
                                    setRenameValue(file.name);
                                  }}
                                  aria-label={`Rename ${file.name}`}
                                  title="Rename"
                                  className="p-1.5 rounded-md hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                {file.access_role === "owner" && (
                                  <button
                                    type="button"
                                    onClick={() => handleTrash("file", file.id, true)}
                                    aria-label={`Move ${file.name} to trash`}
                                    title="Move to trash"
                                    className="p-1.5 rounded-md hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)]"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-xl overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-[var(--bg)] border-b border-[var(--line)] text-xs text-[var(--ink-muted)]">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Name</th>
                    <th className="py-2.5 px-4 font-medium hidden sm:table-cell">Size</th>
                    <th className="py-2.5 px-4 font-medium hidden md:table-cell">Updated</th>
                    <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {folders.map((folder) => (
                    <tr key={folder.id} {...lib.attrs(folder)} className="hover:bg-[var(--bg)]">
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => {
                            if (section !== "trash") {
                              if (section !== "shared") setSection("my-drive");
                              setCurrentFolderId(folder.id);
                            }
                          }}
                          className="flex items-center gap-2.5 font-medium text-[var(--ink)] hover:text-[var(--accent)]"
                        >
                          <Folder className="w-4 h-4 text-[var(--accent)] fill-[var(--accent-soft)]" aria-hidden="true" />
                          <span><LabelDot color={folder.color}/>{folder.name}</span>
                        </button>
                        <div className="max-w-xs sm:max-w-md">{lib.select(folder)}{noteButton(folder,"folder")}</div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[var(--ink-muted)] hidden sm:table-cell">Folder</td>
                      <td className="py-2.5 px-4 text-xs text-[var(--ink-muted)] hidden md:table-cell">
                        {formatRelativeDate(folder.updated_at)}
                      </td>
                      <td className="py-2.5 px-4 text-right space-x-1">
                        {section === "trash" ? (
                          <>
                            <button
                              type="button"
                              aria-label={`Restore ${folder.name}`}
                              onClick={() => handleTrash("folder", folder.id, false)}
                              className="p-1.5 rounded hover:bg-[var(--surface-muted)]"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${folder.name} permanently`}
                              onClick={() => handlePermanentDelete("folder", folder.id)}
                              className="p-1.5 rounded hover:bg-[var(--danger-soft)] text-[var(--danger)]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              aria-label={`Share ${folder.name}`}
                              onClick={() => setShareTarget({ type: "folder", id: folder.id, name: folder.name })}
                              className="p-1.5 rounded hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                            >
                              <Share2 className="w-4 h-4" />
                            </button>
                            {folder.access_role === "owner" && (
                              <button
                                type="button"
                                aria-label={`Trash ${folder.name}`}
                                onClick={() => handleTrash("folder", folder.id, true)}
                                className="p-1.5 rounded hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)]"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                  {files.map((file) => (
                    <tr key={file.id} {...lib.attrs(file)} className="hover:bg-[var(--bg)]">
                      <td className="py-2.5 px-4">
                        <button
                          type="button"
                          onClick={() => setPreviewFile(file)}
                          className="flex items-center gap-2.5 font-medium text-[var(--ink)] hover:text-[var(--accent)]"
                        >
                          <FileTypeIcon mime={file.mime_type} name={file.name} />
                          <span className="truncate max-w-xs sm:max-w-md"><LabelDot color={file.color}/>{file.name}</span>
                        </button>
                        <div className="max-w-xs sm:max-w-md">{lib.select(file)}{noteButton(file,"file")}</div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[var(--ink-muted)] hidden sm:table-cell">
                        {formatBytes(file.size_bytes)}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-[var(--ink-muted)] hidden md:table-cell">
                        {formatRelativeDate(file.updated_at)}
                      </td>
                      <td className="py-2.5 px-4 text-right space-x-1">
                        {section === "trash" ? (
                          <>
                            <button
                              type="button"
                              aria-label={`Restore ${file.name}`}
                              onClick={() => handleTrash("file", file.id, false)}
                              className="p-1.5 rounded hover:bg-[var(--surface-muted)]"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${file.name} permanently`}
                              onClick={() => handlePermanentDelete("file", file.id)}
                              className="p-1.5 rounded hover:bg-[var(--danger-soft)] text-[var(--danger)]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        ) : (
                          <>
                            <a
                              href={`/api/files/${file.id}/content?download=1`}
                              aria-label={`Download ${file.name}`}
                              className="inline-block p-1.5 rounded hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                            >
                              <Download className="w-4 h-4" />
                            </a>
                            <button
                              type="button"
                              aria-label={`Share ${file.name}`}
                              onClick={() => setShareTarget({ type: "file", id: file.id, name: file.name })}
                              className="p-1.5 rounded hover:bg-[var(--surface-muted)] text-[var(--ink-muted)]"
                            >
                              <Share2 className="w-4 h-4" />
                            </button>
                            {file.access_role === "owner" && (
                              <button
                                type="button"
                                aria-label={`Trash ${file.name}`}
                                onClick={() => handleTrash("file", file.id, true)}
                                className="p-1.5 rounded hover:bg-[var(--danger-soft)] text-[var(--ink-muted)] hover:text-[var(--danger)]"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </main>

        <LegalFooter />
      </div>

      {newFolderOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setNewFolderOpen(false)}
        >
          <form
            onSubmit={handleCreateFolder}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 shadow-xl"
          >
            <h3 className="text-base font-semibold mb-3">Create new folder</h3>
            <input
              type="text"
              autoFocus
              required
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Folder name"
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--line)] mb-4"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewFolderOpen(false)}
                className="px-4 py-2 text-sm rounded-lg border border-[var(--line)] hover:bg-[var(--surface-muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-medium"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {editingNote&&<DescriptionDialog {...editingNote} close={()=>setEditingNote(null)} saved={()=>{
        setEditingNote(null);
        showToast("Description updated.");
        void fetchItems();
      }}/>}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setRenameTarget(null)}
        >
          <form
            onSubmit={handleRenameSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 shadow-xl"
          >
            <h3 className="text-base font-semibold mb-3">Rename {renameTarget.type}</h3>
            <input
              type="text"
              autoFocus
              required
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--line)] mb-4"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-4 py-2 text-sm rounded-lg border border-[var(--line)] hover:bg-[var(--surface-muted)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-medium"
              >
                Save
              </button>
            </div>
          </form>
        </div>
      )}

      <FilePreviewModal key={previewFile?.id??"closed"}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
        onShare={(f) => setShareTarget({ type: "file", id: f.id, name: f.name })}
      />

      <ShareModal key={shareTarget?.id??"closed"} target={shareTarget} onClose={() => setShareTarget(null)} />



      <AccountModal usage={usage} onUsage={setUsage}
        open={accountOpen}
        user={user}
        onClose={() => setAccountOpen(false)}
        onDeleted={onUserDeleted}
      />

      {panel}
      {toast && (
        <div role={toast.error ? "alert" : "status"} className="drive-toast">
          {toast.error ? <CircleAlert size={20} className="shrink-0 text-red-300"/> : <CircleCheck size={20} className="shrink-0 text-emerald-300"/>}
          <span className="min-w-0 break-words">{toast.message}</span>
          <button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)}
            className="ml-auto rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"><X size={16}/></button>
        </div>
      )}
    </div>
  );
}
